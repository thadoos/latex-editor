import { lstat, mkdir, readdir, readFile, rm } from "node:fs/promises";
import { basename, join, posix } from "node:path";
import { BUILD_DIR_NAME } from "../project/ignore";
import type { Problem } from "../../shared/api";
import type { ProjectSettings } from "../project/settings";
import { readTexVariable } from "../tex/installed-packages";
import { texSearchPath, type TexInstall } from "../tex/locate";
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
  readonly log: string;
  readonly problems: readonly Problem[];
}

export interface CompilerSources {
  readonly root: string;
  readonly tex: TexInstall | null;
  readonly settings: () => ProjectSettings;
  readonly activeFile: () => string | null;
  readonly texFiles: () => readonly string[];
  readonly directories: () => readonly string[];
  readonly readText: (relativePath: string) => Promise<string | null>;
  readonly timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 5 * 60_000;
export const TEX_ENVIRONMENT: Readonly<Record<string, string>> = {
  max_print_line: "100000",
  error_line: "254",
  half_error_line: "238",
  openout_any: "p",
};

const FULL_SHELL_ESCAPE = new Set(["t", "y", "1"]);

export async function texEnvironmentFor(install: TexInstall): Promise<Record<string, string>> {
  const shellEscape = (await readTexVariable(install, "shell_escape"))?.toLowerCase() ?? "";
  return FULL_SHELL_ESCAPE.has(shellEscape)
    ? { ...TEX_ENVIRONMENT, shell_escape: "p" }
    : { ...TEX_ENVIRONMENT };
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

async function removeAuxFiles(dir: string): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  await Promise.all(
    entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".aux"))
      .map((entry) => rm(join(entry.parentPath, entry.name), { force: true })),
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

export class Compiler {
  #lastRunSucceeded = false;
  #environment: Promise<Record<string, string>> | null = null;

  constructor(private readonly sources: CompilerSources) {}

  get buildDir(): string {
    return join(this.sources.root, BUILD_DIR_NAME);
  }

  async compile(options: { readonly force: boolean } = { force: false }): Promise<CompileOutcome> {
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

    const { tex } = this.sources;
    if (tex === null) {
      return failed(
        "latexmk was not found. Install TeX Live or MacTeX and reopen the project.",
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
    const args = [
      ...(options.force ? ["-g"] : []),
      ...buildLatexmkArgs(rootFile, engine, BUILD_DIR_NAME),
    ];
    this.#environment ??= texEnvironmentFor(tex);
    const env = await this.#environment;
    const run = () =>
      runProcess({
        command: tex.perl ?? tex.latexmk,
        args: tex.perl === null ? args : [tex.latexmk, ...args],
        cwd: this.sources.root,
        extraPath: texSearchPath(tex),
        env,
        timeoutMs: this.sources.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      });

    let result = await run();
    if (result.exitCode !== 0 && !result.timedOut && this.#lastRunSucceeded) {
      await removeAuxFiles(this.buildDir);
      result = await run();
    }
    return this.#outcome(rootFile, result, started);
  }

  async #prepareBuildDir(): Promise<void> {
    await ensureRealDirectory(this.buildDir);
    for (const dir of [...this.sources.directories()].sort()) {
      let current = this.buildDir;
      for (const segment of dir.split("/")) {
        current = join(current, segment);
        await ensureRealDirectory(current);
      }
    }
  }

  async #outcome(
    rootFile: string,
    result: ProcessResult,
    started: number,
  ): Promise<CompileOutcome> {
    const jobName = basename(rootFile, posix.extname(rootFile));
    const logBytes = await readOptional(join(this.buildDir, `${jobName}.log`));
    const log = logBytes?.toString("utf8") ?? result.output;
    const pdf =
      result.exitCode === 0 ? await readOptional(join(this.buildDir, `${jobName}.pdf`)) : null;
    const durationMs = performance.now() - started;

    const problems = [...parseLog(log, this.sources.root), ...parseToolOutput(result.output)];

    if (pdf === null) {
      this.#lastRunSucceeded = false;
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
    this.#lastRunSucceeded = true;
    return {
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
