import { lstat, mkdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, posix, relative, resolve } from "node:path";
import { BUILD_DIR_NAME } from "../project/ignore";
import type { Problem } from "../../shared/api";
import type { ProjectSettings } from "../project/settings";
import { readTexVariable } from "../tex/installed-packages";
import { texSearchPath, type TexInstall } from "../tex/locate";
import { findMissingFile } from "../tex/tlmgr";
import { buildLatexmkArgs, chooseEngine } from "./latexmk-args";
import { parseLog, parseToolOutput } from "./log-parser";
import { parseMagicComments } from "./magic-comments";
import { resolveRootFile } from "./root-file";
import { runProcess, type ProcessResult } from "./run-process";

export type CompileResultStatus = "success" | "warnings" | "failed";

export interface CompileOutcome {
  readonly status: CompileResultStatus;
  readonly rootFile: string | null;
  readonly durationMs: number;
  readonly message: string | null;
  readonly pdf: Uint8Array | null;
  readonly synctexPdfPath?: string;
  readonly synctex?: Uint8Array;
  readonly log: string;
  readonly problems: readonly Problem[];
}

export interface CompilerSources {
  readonly root: string;
  readonly tex: () => Promise<TexInstall | null>;
  readonly settings: () => ProjectSettings;
  readonly activeFile: () => string | null;
  readonly texFiles: () => readonly string[];
  readonly directories: () => readonly string[];
  readonly readText: (relativePath: string) => Promise<string | null>;
  readonly timeoutMs?: number;
  readonly packages?: PackageResolver;
}

const DEFAULT_TIMEOUT_MS = 5 * 60_000;
const MAX_PACKAGE_INSTALLS = 50;
export const TEX_ENVIRONMENT: Readonly<Record<string, string>> = {
  max_print_line: "10000",
  error_line: "254",
  half_error_line: "238",
  openout_any: "p",
};

export function shellEscapeSetting(systemValue: string | null): "f" | "p" {
  return systemValue !== null && /^[fn0]/i.test(systemValue.trim()) ? "f" : "p";
}

export async function texEnvironmentFor(
  install: TexInstall,
): Promise<{ readonly env: Record<string, string>; readonly cacheable: boolean }> {
  const systemValue = await readTexVariable(install, "shell_escape");
  return {
    env: { ...TEX_ENVIRONMENT, shell_escape: shellEscapeSetting(systemValue) },
    cacheable: systemValue !== null,
  };
}
const WARNING_PATTERN = /(?:LaTeX|Package \S+) Warning:|Overfull \\[hv]box/;
const FILE_LINE_ERROR = /^(?:\.\/)?[^\s:][^:\n]*:\d+: .+$/m;
const TEX_ERROR = /^! .+$/m;
const LATEXMK_SUMMARY = /Collected error summary[^\n]*\n\s+(.+)/;

export function firstErrorMessage(log: string): string | null {
  return FILE_LINE_ERROR.exec(log)?.[0] ?? TEX_ERROR.exec(log)?.[0] ?? null;
}

export function latexmkSummary(output: string): string | null {
  return LATEXMK_SUMMARY.exec(output)?.[1]?.trim() ?? null;
}

export function hasWarnings(log: string): boolean {
  return WARNING_PATTERN.test(log);
}

async function readOptional(path: string): Promise<Buffer | null> {
  try {
    return await readFile(path);
  } catch {
    return null;
  }
}

async function modifiedAt(path: string): Promise<bigint | null> {
  try {
    return (await stat(path, { bigint: true })).mtimeNs;
  } catch {
    return null;
  }
}

function jobNameOf(rootFile: string): string {
  return basename(rootFile, posix.extname(rootFile));
}

function isInside(dir: string, path: string): boolean {
  const fromDir = relative(dir, path);
  return !fromDir.startsWith("..") && !isAbsolute(fromDir);
}

async function removeRootBuildState(
  root: string,
  buildDir: string,
  jobName: string,
): Promise<void> {
  const recorded = await readOptional(join(buildDir, `${jobName}.fls`));
  const lines = recorded?.toString("utf8").split(/\r?\n/) ?? [];
  const pwd = lines.find((line) => line.startsWith("PWD "))?.slice("PWD ".length);
  const stale = new Set(
    ["aux", "fdb_latexmk", "fls", "log"].map((extension) =>
      join(buildDir, `${jobName}.${extension}`),
    ),
  );
  for (const line of lines) {
    const path = /^(?:INPUT|OUTPUT) (.+\.aux)$/.exec(line)?.[1];
    if (path === undefined) {
      continue;
    }
    const underPwd = pwd !== undefined && isAbsolute(path) && isInside(pwd, path);
    const resolved = resolve(root, underPwd ? relative(pwd, path) : path);
    if (isInside(buildDir, resolved)) {
      stale.add(resolved);
    }
  }
  const realBuildDir = await realpath(buildDir);
  await Promise.all(
    [...stale].map(async (path) => {
      const parent = await realpath(dirname(path)).catch(() => null);
      if (parent !== null && isInside(realBuildDir, parent)) {
        await rm(path, { force: true });
      }
    }),
  );
}

async function ensureRealDirectory(path: string): Promise<void> {
  try {
    const stats = await lstat(path);
    if (stats.isDirectory()) {
      return;
    }
    await rm(path, { force: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
  await mkdir(path);
}

export const SYNCTEX_SNAPSHOT_DIR = ".synctex";

export interface CompileOptions {
  readonly force: boolean;
  readonly onProgress?: (message: string) => void;
}

export interface PackageResolver {
  readonly find: (tex: TexInstall, file: string) => Promise<string | null>;
  readonly install: (tex: TexInstall, name: string) => Promise<boolean>;
}

export class Compiler {
  readonly #succeededRoots = new Set<string>();
  #environment: { readonly latexmk: string; readonly env: Record<string, string> } | null = null;

  constructor(private readonly sources: CompilerSources) {}

  get buildDir(): string {
    return join(this.sources.root, BUILD_DIR_NAME);
  }

  async compile(options: CompileOptions = { force: false }): Promise<CompileOutcome> {
    const started = performance.now();
    const failed = (message: string, rootFile: string | null, log = ""): CompileOutcome => ({
      status: "failed",
      rootFile,
      durationMs: performance.now() - started,
      message,
      pdf: null,
      log,
      problems: [{ severity: "error", file: null, line: null, message }],
    });

    const tex = await this.sources.tex();
    if (tex === null) {
      return failed(
        "No TeX installation is available. Install TinyTeX or choose a TeX folder.",
        null,
      );
    }
    const settings = this.sources.settings();
    const rootFile = await resolveRootFile({
      settingsRootFile: settings.rootFile,
      activeFile: this.sources.activeFile(),
      texFiles: this.sources.texFiles(),
      readText: this.sources.readText,
    });
    if (rootFile === null) {
      return failed("No main file found. Add a .tex file containing \\documentclass.", null);
    }
    const rootSource = await this.sources.readText(rootFile);
    if (rootSource === null) {
      return failed(`Main file ${rootFile} could not be read.`, rootFile);
    }

    await this.#prepareBuildDir();
    const engine = chooseEngine(parseMagicComments(rootSource).program, settings.engine);
    const baseArgs = buildLatexmkArgs(rootFile, engine, BUILD_DIR_NAME);
    let env = this.#environment?.latexmk === tex.latexmk ? this.#environment.env : null;
    if (env === null) {
      const resolved = await texEnvironmentFor(tex);
      env = resolved.env;
      if (resolved.cacheable) {
        this.#environment = { latexmk: tex.latexmk, env };
      }
    }
    const runWith = (force: boolean) => {
      const args = force ? ["-g", ...baseArgs] : baseArgs;
      return runProcess({
        command: tex.perl ?? tex.latexmk,
        args: tex.perl === null ? args : [tex.latexmk, ...args],
        cwd: this.sources.root,
        extraPath: texSearchPath(tex),
        env,
        timeoutMs: this.sources.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      });
    };

    const logPath = join(this.buildDir, `${jobNameOf(rootFile)}.log`);
    const logModifiedBefore = await modifiedAt(logPath);
    let result = await runWith(options.force);
    if (
      result.exitCode !== 0 &&
      !result.timedOut &&
      (this.#succeededRoots.has(rootFile) || (await modifiedAt(logPath)) === logModifiedBefore)
    ) {
      await removeRootBuildState(this.sources.root, this.buildDir, jobNameOf(rootFile));
      result = await runWith(options.force);
    }
    const outcome = await this.#outcome(rootFile, result, started);
    return this.#resolveMissingPackages(outcome, tex, options, async () =>
      this.#outcome(rootFile, await runWith(true), started),
    );
  }

  async #resolveMissingPackages(
    firstOutcome: CompileOutcome,
    tex: TexInstall,
    options: CompileOptions,
    rerun: () => Promise<CompileOutcome>,
  ): Promise<CompileOutcome> {
    const packages = this.sources.packages;
    if (packages === undefined) {
      return firstOutcome;
    }
    const attempted = new Set<string>();
    let outcome = firstOutcome;
    const addProblem = (message: string): CompileOutcome => ({
      ...outcome,
      message,
      problems: [{ severity: "error", file: null, line: null, message }, ...outcome.problems],
    });
    for (;;) {
      const missingFile = outcome.status === "failed" ? findMissingFile(outcome.log) : null;
      if (missingFile === null) {
        return outcome;
      }
      if (attempted.has(missingFile)) {
        return addProblem(`${missingFile} is still missing after installing its package.`);
      }
      if (attempted.size === MAX_PACKAGE_INSTALLS) {
        return addProblem(`${missingFile} is missing. Compile again to install more packages.`);
      }
      attempted.add(missingFile);
      options.onProgress?.(`Looking up the package that provides ${missingFile}`);
      const packageName = await packages.find(tex, missingFile);
      if (packageName === null) {
        return addProblem(
          tex.managed
            ? `${missingFile} is missing and no package providing it was found. Check the network connection.`
            : `${missingFile} is missing. Install the package that provides it with your TeX distribution.`,
        );
      }
      if (!tex.managed) {
        return addProblem(
          `${missingFile} is missing. Install it with: tlmgr install ${packageName} (may need administrator rights).`,
        );
      }
      options.onProgress?.(`Installing ${packageName}`);
      if (!(await packages.install(tex, packageName))) {
        return addProblem(
          `Package ${packageName} (provides ${missingFile}) could not be installed. Check the network connection.`,
        );
      }
      options.onProgress?.(`Installed ${packageName}, compiling again`);
      outcome = await rerun();
    }
  }

  async #prepareBuildDir(): Promise<void> {
    const existed = await lstat(this.buildDir).then(
      () => true,
      () => false,
    );
    await ensureRealDirectory(this.buildDir);
    if (!existed && process.platform === "win32") {
      await runProcess({
        command: "attrib",
        args: ["+h", this.buildDir],
        cwd: this.sources.root,
        extraPath: "",
        timeoutMs: 10_000,
      }).catch(() => undefined);
    }
    for (const dir of [...this.sources.directories()].sort()) {
      let current = this.buildDir;
      for (const segment of dir.split("/")) {
        current = join(current, segment);
        await ensureRealDirectory(current);
      }
    }
  }

  async #snapshotSynctex(
    jobName: string,
    pdf: Buffer,
  ): Promise<{ readonly synctexPdfPath: string; readonly synctex: Uint8Array } | null> {
    const snapshotDir = join(this.buildDir, SYNCTEX_SNAPSHOT_DIR);
    try {
      await ensureRealDirectory(snapshotDir);
      const synctex = await readOptional(join(this.buildDir, `${jobName}.synctex.gz`));
      if (synctex === null) {
        return null;
      }
      const pdfPath = join(snapshotDir, `${jobName}.pdf`);
      const synctexPath = join(snapshotDir, `${jobName}.synctex.gz`);
      for (const [path, bytes] of [
        [synctexPath, synctex],
        [pdfPath, pdf],
      ] as const) {
        await rm(path, { force: true });
        await writeFile(path, bytes, { flag: "wx" });
      }
      return { synctexPdfPath: pdfPath, synctex };
    } catch {
      return null;
    }
  }

  async #outcome(
    rootFile: string,
    result: ProcessResult,
    started: number,
  ): Promise<CompileOutcome> {
    const jobName = jobNameOf(rootFile);
    const logBytes = await readOptional(join(this.buildDir, `${jobName}.log`));
    const log = logBytes?.toString("utf8") ?? result.output;
    const pdf =
      result.exitCode === 0 ? await readOptional(join(this.buildDir, `${jobName}.pdf`)) : null;
    const durationMs = performance.now() - started;

    const problems = [...parseLog(log, this.sources.root), ...parseToolOutput(result.output)];

    if (pdf === null) {
      this.#succeededRoots.delete(rootFile);
      const message = result.timedOut
        ? "Compilation timed out and was stopped."
        : (firstErrorMessage(log) ??
          firstErrorMessage(result.output) ??
          latexmkSummary(result.output) ??
          "Compilation failed.");
      const withSummary = problems.some((problem) => problem.severity === "error")
        ? problems
        : [{ severity: "error" as const, file: null, line: null, message }, ...problems];
      return {
        status: "failed",
        rootFile,
        durationMs,
        message,
        pdf: null,
        log,
        problems: withSummary,
      };
    }
    this.#succeededRoots.add(rootFile);
    const snapshot = await this.#snapshotSynctex(jobName, pdf);
    return {
      ...snapshot,
      status: problems.length > 0 || hasWarnings(log) ? "warnings" : "success",
      rootFile,
      durationMs,
      message: null,
      pdf: new Uint8Array(pdf),
      log,
      problems,
    };
  }
}
