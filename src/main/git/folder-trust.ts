import { access, readdir, realpath } from "node:fs/promises";
import { dirname, join } from "node:path";

const GIT_DIR_NAME = ".git";
const BARE_REPOSITORY_HEAD = "HEAD";
const BARE_REPOSITORY_PARTS = ["commondir", "objects", "refs"];
const IGNORED_IN_EMPTY_FOLDER = new Set([".DS_Store"]);
const ABSENT_CODES = new Set(["ENOENT", "ENOTDIR"]);

async function mayExist(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    return !(error instanceof Error && "code" in error && ABSENT_CODES.has(String(error.code)));
  }
}

async function marksRepository(directory: string): Promise<boolean> {
  if (await mayExist(join(directory, GIT_DIR_NAME))) return true;
  if (!(await mayExist(join(directory, BARE_REPOSITORY_HEAD)))) return false;
  for (const part of BARE_REPOSITORY_PARTS) {
    if (await mayExist(join(directory, part))) return true;
  }
  return false;
}

async function isInsideRepository(directory: string): Promise<boolean> {
  if (await marksRepository(directory)) return true;
  const parent = dirname(directory);
  return parent !== directory && isInsideRepository(parent);
}

async function holdsGitDirectory(directory: string): Promise<boolean> {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.toLowerCase() === GIT_DIR_NAME) return true;
    if (entry.isDirectory() && (await holdsGitDirectory(join(directory, entry.name)))) return true;
  }
  return false;
}

export async function hasGitData(root: string): Promise<boolean> {
  try {
    const folder = await realpath(root);
    return (await isInsideRepository(folder)) || (await holdsGitDirectory(folder));
  } catch {
    return true;
  }
}

export async function canTrustNewProject(root: string): Promise<boolean> {
  const entries = await readdir(root);
  return entries.every((name) => IGNORED_IN_EMPTY_FOLDER.has(name)) && !(await hasGitData(root));
}
