import { realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";

export class ProjectPathError extends Error {
  override readonly name = "ProjectPathError";
}

function isInside(root: string, target: string): boolean {
  const fromRoot = relative(root, target);
  return (
    fromRoot !== "" &&
    fromRoot !== ".." &&
    !fromRoot.startsWith(`..${sep}`) &&
    !isAbsolute(fromRoot)
  );
}

export function resolveProjectPath(root: string, relativePath: string): string {
  if (relativePath === "" || relativePath.includes("\0") || isAbsolute(relativePath)) {
    throw new ProjectPathError(`Invalid project path: ${JSON.stringify(relativePath)}`);
  }
  const target = resolve(root, relativePath);
  if (!isInside(root, target)) {
    throw new ProjectPathError(`Path escapes the project: ${relativePath}`);
  }
  return target;
}

async function realpathOfNearestExisting(target: string): Promise<string> {
  try {
    return await realpath(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
    const parent = resolve(target, "..");
    if (parent === target) {
      throw error;
    }
    const parentReal = await realpathOfNearestExisting(parent);
    return resolve(parentReal, relative(parent, target));
  }
}

export async function resolveRealProjectPath(root: string, relativePath: string): Promise<string> {
  const target = resolveProjectPath(root, relativePath);
  const [realRoot, realTarget] = await Promise.all([
    realpath(root),
    realpathOfNearestExisting(target),
  ]);
  if (!isInside(realRoot, realTarget)) {
    throw new ProjectPathError(`Path resolves outside the project: ${relativePath}`);
  }
  return target;
}

export function toProjectRelative(root: string, absolutePath: string): string {
  return relative(root, absolutePath).split(sep).join("/");
}
