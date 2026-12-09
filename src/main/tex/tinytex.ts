import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { TexInstallProgress } from "../../shared/api";
import { runProcess } from "../compile/run-process";
import { texInstallFromBinDir, type LocateEnvironment, type TexInstall } from "./locate";

export const TINYTEX_VERSION = "v2026.12.04";
export const REQUIRED_PACKAGES = ["latexmk", "biber", "biblatex", "synctex"] as const;

export interface TinyTexAsset {
  readonly name: string;
  readonly sha256: string;
  readonly size: number;
}

const ASSETS: Readonly<Record<string, TinyTexAsset>> = {
  "darwin-arm64": {
    name: `TinyTeX-1-darwin-${TINYTEX_VERSION}.tar.xz`,
    sha256: "e2e921e6f5af4a49ff326c7082f82657228dda3fe6294187ee0177b88824b268",
    size: 67_276_728,
  },
  "darwin-x64": {
    name: `TinyTeX-1-darwin-${TINYTEX_VERSION}.tar.xz`,
    sha256: "e2e921e6f5af4a49ff326c7082f82657228dda3fe6294187ee0177b88824b268",
    size: 67_276_728,
  },
  "linux-x64": {
    name: `TinyTeX-1-linux-x86_64-${TINYTEX_VERSION}.tar.xz`,
    sha256: "13d4d59352f1a16c93bc982ac5c6d23f4b6b8f3c9b3f6399d7a75f28c0ead03f",
    size: 54_004_140,
  },
  "win32-x64": {
    name: `TinyTeX-1-windows-${TINYTEX_VERSION}.exe`,
    sha256: "2b2293bfbdf03557b5a680f32a6aaee7f35ec9653a776c4e215522b83155e8c0",
    size: 73_775_585,
  },
  "win32-arm64": {
    name: `TinyTeX-1-windows-${TINYTEX_VERSION}.exe`,
    sha256: "2b2293bfbdf03557b5a680f32a6aaee7f35ec9653a776c4e215522b83155e8c0",
    size: 73_775_585,
  },
  "linux-arm64": {
    name: `TinyTeX-1-linux-arm64-${TINYTEX_VERSION}.tar.xz`,
    sha256: "ab5174fd70b58286c20861129026f9de0943fdc04705b6db9d18018e4e7e313a",
    size: 52_873_548,
  },
};

export function tinyTexAsset(platform: NodeJS.Platform, arch: string): TinyTexAsset | null {
  return ASSETS[`${platform}-${arch}`] ?? null;
}

export function assetUrl(asset: TinyTexAsset): string {
  return `https://github.com/rstudio/tinytex-releases/releases/download/${TINYTEX_VERSION}/${asset.name}`;
}

export function extractCommand(
  platform: NodeJS.Platform,
  archive: string,
  destination: string,
): { readonly command: string; readonly args: readonly string[] } {
  return platform === "win32"
    ? { command: archive, args: ["-y", `-o${destination}`] }
    : { command: "tar", args: ["-xf", archive, "-C", destination] };
}

export class InstallError extends Error {
  override readonly name = "InstallError";
}

async function download(
  url: string,
  destination: string,
  expected: TinyTexAsset,
  onProgress: (progress: TexInstallProgress) => void,
  signal: AbortSignal,
): Promise<void> {
  const response = await fetch(url, { signal, redirect: "follow" });
  if (!response.ok || response.body === null) {
    throw new InstallError(`Download failed with HTTP ${String(response.status)}`);
  }
  const total = Number(response.headers.get("content-length")) || expected.size || 1;
  const hash = createHash("sha256");
  let received = 0;
  let lastReport = 0;
  const body = Readable.fromWeb(
    response.body as import("node:stream/web").ReadableStream<Uint8Array>,
  );
  body.on("data", (chunk: Buffer) => {
    hash.update(chunk);
    received += chunk.length;
    const now = Date.now();
    if (now - lastReport > 150) {
      lastReport = now;
      onProgress({
        phase: "downloading",
        message: "Downloading TinyTeX",
        fraction: received / total,
      });
    }
  });
  await pipeline(body, createWriteStream(destination), { signal });
  const digest = hash.digest("hex");
  if (digest !== expected.sha256) {
    throw new InstallError(`Checksum mismatch for ${expected.name}: got ${digest}`);
  }
}

export interface InstallOptions {
  readonly installRoot: string;
  readonly environment: LocateEnvironment;
  readonly arch: string;
  readonly onProgress: (progress: TexInstallProgress) => void;
  readonly signal: AbortSignal;
  readonly fetchUrl?: (asset: TinyTexAsset) => string;
}

export function managedTexDir(installRoot: string): string {
  return join(installRoot, "TinyTeX");
}

export async function findManagedInstall(
  installRoot: string,
  environment: LocateEnvironment,
): Promise<TexInstall | null> {
  const binRoot = join(managedTexDir(installRoot), "bin");
  let arches: string[];
  try {
    arches = await readdir(binRoot);
  } catch {
    return null;
  }
  for (const arch of arches) {
    const install = await texInstallFromBinDir(join(binRoot, arch), environment, true);
    if (install !== null) {
      return install;
    }
  }
  return null;
}

export function tlmgrInvocation(
  install: TexInstall,
  platform: NodeJS.Platform,
): { readonly command: string; readonly args: readonly string[] } {
  if (platform === "win32") {
    const root = resolve(install.binDir, "..", "..");
    return {
      command: join(root, "tlpkg", "tlperl", "bin", "perl.exe"),
      args: [join(root, "texmf-dist", "scripts", "texlive", "tlmgr.pl")],
    };
  }
  const tlmgr = join(install.binDir, "tlmgr");
  return install.perl === null
    ? { command: tlmgr, args: [] }
    : { command: install.perl, args: [tlmgr] };
}

export async function runTlmgr(
  install: TexInstall,
  args: readonly string[],
  timeoutMs = 15 * 60_000,
) {
  const invocation = tlmgrInvocation(install, process.platform);
  return runProcess({
    command: invocation.command,
    args: [...invocation.args, ...args],
    cwd: install.binDir,
    extraPath: install.binDir,
    timeoutMs,
  });
}

export async function installTinyTex(options: InstallOptions): Promise<TexInstall> {
  const asset = tinyTexAsset(options.environment.platform, options.arch);
  if (asset === null) {
    throw new InstallError(
      `No managed TeX build for ${options.environment.platform} ${options.arch}. Install TeX Live and choose it in Settings.`,
    );
  }
  const { installRoot, onProgress, signal } = options;
  await mkdir(installRoot, { recursive: true });
  const archive = join(
    installRoot,
    options.environment.platform === "win32" ? `download-${asset.name}` : `${asset.name}.part`,
  );
  const staging = join(installRoot, "staging");
  await rm(staging, { recursive: true, force: true });
  try {
    onProgress({ phase: "downloading", message: "Downloading TinyTeX", fraction: 0 });
    await download((options.fetchUrl ?? assetUrl)(asset), archive, asset, onProgress, signal);

    onProgress({ phase: "extracting", message: "Extracting", fraction: null });
    await mkdir(staging);
    const extracted = await runProcess({
      ...extractCommand(options.environment.platform, archive, staging),
      cwd: installRoot,
      extraPath: "",
      timeoutMs: 10 * 60_000,
    });
    if (extracted.exitCode !== 0) {
      throw new InstallError(`Extracting failed: ${extracted.output.slice(-500)}`);
    }
    const target = managedTexDir(installRoot);
    await rm(target, { recursive: true, force: true });
    await rename(join(staging, "TinyTeX"), target);

    const install = await findManagedInstall(installRoot, options.environment);
    if (install === null) {
      throw new InstallError("The extracted TinyTeX has no latexmk.");
    }

    onProgress({
      phase: "packages",
      message: `Installing ${REQUIRED_PACKAGES.join(", ")}`,
      fraction: null,
    });
    const installed = await runTlmgr(install, ["install", ...REQUIRED_PACKAGES]);
    if (installed.exitCode !== 0) {
      throw new InstallError(`tlmgr could not install packages: ${installed.output.slice(-800)}`);
    }

    onProgress({ phase: "warming", message: "Preparing biber", fraction: null });
    await runProcess({
      command: join(
        install.binDir,
        options.environment.platform === "win32" ? "biber.exe" : "biber",
      ),
      args: ["--version"],
      cwd: install.binDir,
      extraPath: install.binDir,
      timeoutMs: 120_000,
    }).catch(() => undefined);

    onProgress({ phase: "done", message: "TinyTeX is ready", fraction: 1 });
    return install;
  } finally {
    await rm(archive, { force: true });
    await rm(staging, { recursive: true, force: true });
  }
}
