import { cp, lstat, mkdir, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { isIgnoredName } from "./ignore";
import { ProjectPathError, resolveRealProjectPath } from "./paths";

export type EntryKind = "file" | "directory";

const INVALID_NAME = /[\\/:\0]/;
const MAX_NAME_ATTEMPTS = 1000;

export function validateEntryName(name: string): string {
  const trimmed = name.trim();
  if (trimmed === "" || trimmed === "." || trimmed === ".." || INVALID_NAME.test(trimmed)) {
    throw new ProjectPathError(`"${name}" is not a valid name.`);
  }
  if (isIgnoredName(trimmed)) {
    throw new ProjectPathError(`"${trimmed}" is reserved and would be hidden.`);
  }
  return trimmed;
}

function joinRelative(parentDir: string, name: string): string {
  return parentDir === "" ? name : `${parentDir}/${name}`;
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

async function resolveDirectory(root: string, relativeDir: string): Promise<string> {
  const absolute = relativeDir === "" ? root : await resolveRealProjectPath(root, relativeDir);
  const stats = await lstat(absolute);
  if (!stats.isDirectory()) {
    throw new ProjectPathError(`${relativeDir} is not a folder.`);
  }
  return absolute;
}

export async function createEntry(
  root: string,
  parentDir: string,
  name: string,
  kind: EntryKind,
): Promise<string> {
  await resolveDirectory(root, parentDir);
  const relativePath = joinRelative(parentDir, validateEntryName(name));
  const absolute = await resolveRealProjectPath(root, relativePath);
  if (await exists(absolute)) {
    throw new ProjectPathError(`${relativePath} already exists.`);
  }
  if (kind === "directory") {
    await mkdir(absolute);
  } else {
    await writeFile(absolute, "", { flag: "wx" });
  }
  return relativePath;
}

async function freeName(directory: string, name: string): Promise<string> {
  if (!(await exists(join(directory, name)))) {
    return name;
  }
  const extension = extname(name);
  const stem = extension === "" ? name : name.slice(0, -extension.length);
  for (let index = 2; index < MAX_NAME_ATTEMPTS; index++) {
    const candidate = `${stem} ${String(index)}${extension}`;
    if (!(await exists(join(directory, candidate)))) {
      return candidate;
    }
  }
  throw new ProjectPathError(`Could not find a free name for ${name}.`);
}

export async function importEntries(
  root: string,
  sources: readonly string[],
  targetDir: string,
): Promise<string[]> {
  const directory = await resolveDirectory(root, targetDir);
  const imported: string[] = [];
  for (const source of sources) {
    const name = await freeName(directory, validateEntryName(basename(source)));
    const relativePath = joinRelative(targetDir, name);
    const destination = await resolveRealProjectPath(root, relativePath);
    await cp(source, destination, {
      recursive: true,
      errorOnExist: true,
      force: false,
      verbatimSymlinks: true,
    });
    imported.push(relativePath);
  }
  return imported;
}
