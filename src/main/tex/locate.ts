import { execFile } from "node:child_process";
import { access, constants, readdir } from "node:fs/promises";
import { delimiter, dirname, join } from "node:path";

export interface TexInstall {
  readonly latexmk: string;
  readonly binDir: string;
  readonly perl: string | null;
  readonly managed: boolean;
}

export interface LocateEnvironment {
  readonly platform: NodeJS.Platform;
  readonly pathVariable: string | undefined;
  readonly home: string;
  readonly systemRoot?: string;
}

async function listChildren(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch {
    return [];
  }
}

async function texLiveBinDirs(texLiveRoot: string): Promise<string[]> {
  const years = (await listChildren(texLiveRoot))
    .filter((name) => /^\d{4}$/.test(name))
    .sort()
    .reverse();
  const dirs: string[] = [];
  for (const year of years) {
    const binRoot = join(texLiveRoot, year, "bin");
    for (const arch of await listChildren(binRoot)) {
      dirs.push(join(binRoot, arch));
    }
  }
  return dirs;
}

async function tinyTexBinDirs(tinyTexRoot: string): Promise<string[]> {
  const binRoot = join(tinyTexRoot, "bin");
  return (await listChildren(binRoot)).map((arch) => join(binRoot, arch));
}

export async function candidateBinDirs(environment: LocateEnvironment): Promise<string[]> {
  const fromPath = (environment.pathVariable ?? "").split(delimiter).filter((dir) => dir !== "");
  const system = (...parts: string[]) => join(environment.systemRoot ?? "/", ...parts);
  const wellKnown: string[] = [];
  if (environment.platform === "darwin") {
    wellKnown.push(
      system("Library", "TeX", "texbin"),
      ...(await texLiveBinDirs(system("usr", "local", "texlive"))),
      ...(await tinyTexBinDirs(join(environment.home, "Library", "TinyTeX"))),
      system("opt", "homebrew", "bin"),
      system("usr", "local", "bin"),
    );
  } else if (environment.platform === "linux") {
    wellKnown.push(
      ...(await texLiveBinDirs(system("usr", "local", "texlive"))),
      ...(await tinyTexBinDirs(join(environment.home, ".TinyTeX"))),
      system("usr", "local", "bin"),
      system("usr", "bin"),
    );
  }
  return [...new Set([...fromPath, ...wellKnown])];
}

async function isExecutable(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export type ProgramProbe = (path: string) => Promise<boolean>;

export const probePerl: ProgramProbe = (path) =>
  new Promise((resolve) => {
    try {
      execFile(path, ["-e", "print 1"], { timeout: 5000 }, (error, stdout) => {
        resolve(error === null && stdout === "1");
      });
    } catch {
      resolve(false);
    }
  });

async function findWorkingPerl(
  binDirs: readonly string[],
  environment: LocateEnvironment,
  probe: ProgramProbe,
): Promise<string | null> {
  const executable = environment.platform === "win32" ? "perl.exe" : "perl";
  const fallbacks =
    environment.platform === "win32" ? [] : [join(environment.systemRoot ?? "/", "usr", "bin")];
  for (const dir of new Set([...binDirs, ...fallbacks])) {
    const perl = join(dir, executable);
    if ((await isExecutable(perl)) && (await probe(perl))) {
      return perl;
    }
  }
  return null;
}

export async function locateTexInstall(
  environment: LocateEnvironment,
  probe: ProgramProbe = probePerl,
): Promise<TexInstall | null> {
  const executable = environment.platform === "win32" ? "latexmk.exe" : "latexmk";
  const binDirs = await candidateBinDirs(environment);
  for (const binDir of binDirs) {
    const latexmk = join(binDir, executable);
    if (await isExecutable(latexmk)) {
      const perl =
        environment.platform === "win32"
          ? null
          : await findWorkingPerl(binDirs, environment, probe);
      return { latexmk, binDir, perl, managed: false };
    }
  }
  return null;
}

export async function texInstallFromBinDir(
  binDir: string,
  environment: LocateEnvironment,
  managed: boolean,
  probe: ProgramProbe = probePerl,
): Promise<TexInstall | null> {
  const latexmk = join(binDir, environment.platform === "win32" ? "latexmk.exe" : "latexmk");
  if (!(await isExecutable(latexmk))) {
    return null;
  }
  const perl =
    environment.platform === "win32"
      ? null
      : await findWorkingPerl(
          [binDir, ...(await candidateBinDirs(environment))],
          environment,
          probe,
        );
  return { latexmk, binDir, perl, managed };
}

export function texSearchPath(install: TexInstall): string {
  return install.perl === null
    ? install.binDir
    : [install.binDir, dirname(install.perl)].join(delimiter);
}
