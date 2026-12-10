import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { AppSettings, TexStatus } from "../../shared/api";
import { runProcess } from "../compile/run-process";
import {
  locateTexInstall,
  texInstallFromBinDir,
  texSearchPath,
  type LocateEnvironment,
  type TexInstall,
} from "./locate";
import { findManagedInstall, installTinyTex, tinyTexAsset } from "./tinytex";

const CHECK_DOCUMENT = "\\documentclass{article}\\begin{document}ok\\end{document}\n";

export async function describeInstall(install: TexInstall): Promise<string> {
  const result = await runProcess({
    command: join(install.binDir, process.platform === "win32" ? "pdflatex.exe" : "pdflatex"),
    args: ["--version"],
    cwd: install.binDir,
    extraPath: install.binDir,
    timeoutMs: 15_000,
  }).catch(() => null);
  const firstLine = result?.output.split("\n")[0]?.trim() ?? "";
  const distribution = /\(([^)]*(?:TeX Live|MiKTeX)[^)]*)\)/.exec(firstLine)?.[1];
  return distribution ?? (firstLine || "Unknown TeX distribution");
}

export async function checkInstall(install: TexInstall): Promise<boolean> {
  if (install.perl === null && process.platform !== "win32") {
    return false;
  }
  const dir = await mkdtemp(join(tmpdir(), "latex-editor-check-"));
  try {
    await writeFile(join(dir, "check.tex"), CHECK_DOCUMENT);
    const result = await runProcess({
      command: install.perl ?? install.latexmk,
      args: [
        ...(install.perl === null ? [] : [install.latexmk]),
        "-norc",
        "-pdf",
        "-interaction=nonstopmode",
        "check.tex",
      ],
      cwd: dir,
      extraPath: texSearchPath(install),
      timeoutMs: 120_000,
    });
    return result.exitCode === 0;
  } catch {
    return false;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export interface TexManagerOptions {
  readonly installRoot: string;
  readonly environment: LocateEnvironment;
  readonly arch: string;
  readonly settings: () => AppSettings;
  readonly onStatus: (status: TexStatus) => void;
}

export class TexManager {
  #install: TexInstall | null = null;
  #status: TexStatus;
  #resolving: Promise<void> | null = null;
  #abort: AbortController | null = null;
  readonly #checked = new Map<string, boolean>();

  constructor(private readonly options: TexManagerOptions) {
    this.#status = {
      state: "checking",
      source: null,
      description: null,
      progress: null,
      error: null,
      managedInstallSupported: tinyTexAsset(options.environment.platform, options.arch) !== null,
    };
  }

  get install(): TexInstall | null {
    return this.#install;
  }

  async current(): Promise<TexInstall | null> {
    await this.#resolving;
    return this.#install;
  }

  get status(): TexStatus {
    return this.#status;
  }

  resolve(): Promise<void> {
    this.#resolving ??= this.#resolve().finally(() => {
      this.#resolving = null;
    });
    return this.#resolving;
  }

  async installManaged(): Promise<void> {
    if (this.#status.state === "installing") {
      return;
    }
    this.#abort = new AbortController();
    this.#publish({ state: "installing", error: null, progress: null });
    try {
      const install = await installTinyTex({
        installRoot: this.options.installRoot,
        environment: this.options.environment,
        arch: this.options.arch,
        signal: this.#abort.signal,
        onProgress: (progress) => {
          this.#publish({ progress });
        },
      });
      this.#install = install;
      this.#publish({
        state: "ready",
        source: "managed",
        description: await describeInstall(install),
        progress: null,
      });
    } catch (error) {
      this.#publish({
        state: this.#install === null ? "missing" : "ready",
        error: error instanceof Error ? error.message : String(error),
        progress: null,
      });
    } finally {
      this.#abort = null;
    }
  }

  cancel(): void {
    this.#abort?.abort();
  }

  async #passesCheck(install: TexInstall): Promise<boolean> {
    const cached = this.#checked.get(install.latexmk);
    if (cached !== undefined) {
      return cached;
    }
    const passed = await checkInstall(install);
    this.#checked.set(install.latexmk, passed);
    return passed;
  }

  async #resolve(): Promise<void> {
    if (this.#status.state === "installing") {
      return;
    }
    this.#publish({ state: "checking", error: null });
    const settings = this.options.settings();
    const { environment, installRoot } = this.options;
    let install: TexInstall | null = null;
    let source: TexStatus["source"] = null;
    let error: string | null = null;

    if (settings.texSource === "custom" && settings.customTexPath !== null) {
      const binDir = settings.customTexPath.endsWith("latexmk")
        ? dirname(settings.customTexPath)
        : settings.customTexPath;
      install = await texInstallFromBinDir(binDir, environment, false);
      if (install === null) {
        error = `No latexmk found in ${binDir}.`;
      } else {
        source = "custom";
      }
    }
    if (install === null && settings.texSource === "auto") {
      const system = await locateTexInstall(environment);
      if (system !== null && (await this.#passesCheck(system))) {
        install = system;
        source = "system";
      }
    }
    if (install === null && settings.texSource !== "custom") {
      install = await findManagedInstall(installRoot, environment);
      source = install === null ? null : "managed";
    }

    this.#install = install;
    this.#publish({
      state: install === null ? "missing" : "ready",
      source,
      description: install === null ? null : await describeInstall(install),
      error,
    });
  }

  #publish(patch: Partial<TexStatus>): void {
    this.#status = { ...this.#status, ...patch };
    this.options.onStatus(this.#status);
  }
}
