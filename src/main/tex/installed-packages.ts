import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { TexInstall } from "./locate";

export function readTexVariable(install: TexInstall, name: string): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      execFile(
        join(install.binDir, process.platform === "win32" ? "kpsewhich.exe" : "kpsewhich"),
        ["-var-value", name],
        { timeout: 10_000 },
        (error, stdout) => {
          resolve(error === null && stdout.trim() !== "" ? stdout.trim() : null);
        },
      );
    } catch {
      resolve(null);
    }
  });
}

export async function listInstalledPackages(install: TexInstall): Promise<string[]> {
  const dist = await readTexVariable(install, "TEXMFDIST");
  if (dist === null) {
    return [];
  }
  try {
    const entries = await readdir(join(dist, "tex", "latex"), { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}
