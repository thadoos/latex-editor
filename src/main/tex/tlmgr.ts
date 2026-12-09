import type { TexInstall } from "./locate";
import { runTlmgr } from "./tinytex";

const MISSING_FILE =
  /File [`']([^'`\s]+\.(?:sty|cls|def|cfg|fd|bst|bbx|cbx|lbx|clo|tex))' not found/;

export function findMissingFile(log: string): string | null {
  return MISSING_FILE.exec(log)?.[1] ?? null;
}

export function parseSearchOutput(output: string, file: string): string | null {
  let currentPackage: string | null = null;
  for (const line of output.split(/\r?\n/)) {
    const header = /^([\w.-]+):\s*$/.exec(line);
    if (header?.[1] !== undefined) {
      currentPackage = header[1];
      continue;
    }
    if (currentPackage !== null && line.trim().endsWith(`/${file}`)) {
      return currentPackage.replace(/\.[\w-]+$/, (suffix) => (suffix.includes("-") ? "" : suffix));
    }
  }
  return null;
}

export async function findPackageForFile(
  install: TexInstall,
  file: string,
): Promise<string | null> {
  const result = await runTlmgr(
    install,
    ["search", "--global", "--file", `/${file}`],
    120_000,
  ).catch(() => null);
  return result?.exitCode === 0 ? parseSearchOutput(result.output, file) : null;
}

const PACKAGE_NAME = /^[\w][\w.+-]*$/;

export async function installPackage(install: TexInstall, name: string): Promise<boolean> {
  if (!PACKAGE_NAME.test(name)) {
    return false;
  }
  const result = await runTlmgr(install, ["install", name], 10 * 60_000).catch(() => null);
  return result?.exitCode === 0;
}
