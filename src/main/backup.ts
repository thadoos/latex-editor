import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { resolveProjectPath } from "./project/paths";

export interface BackupEntry {
  readonly path: string;
  readonly area: "files" | "staged";
  readonly data: Uint8Array;
}

export async function createBackup(
  backupRoot: string,
  label: string,
  entries: readonly BackupEntry[],
): Promise<string> {
  if (basename(label) !== label) {
    throw new Error(`Invalid backup label: ${JSON.stringify(label)}`);
  }
  await mkdir(backupRoot, { recursive: true });
  const time = new Date().toISOString().replace(/[:.]/g, "-");
  const folder = await mkdtemp(join(backupRoot, `${time}-${label}-`));
  for (const { path, area, data } of entries) {
    const target = resolveProjectPath(join(folder, area), path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data, { flag: "wx" });
  }
  return folder;
}
