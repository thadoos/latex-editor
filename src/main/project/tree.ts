import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { FileNode } from "../../shared/api";
import { isIgnoredName } from "./ignore";

function compareNodes(a: FileNode, b: FileNode): number {
  if (a.kind !== b.kind) {
    return a.kind === "directory" ? -1 : 1;
  }
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
}

async function readLevel(root: string, relativeDir: string): Promise<FileNode[]> {
  const entries = await readdir(join(root, relativeDir), { withFileTypes: true });
  const nodes = await Promise.all(
    entries
      .filter((entry) => !isIgnoredName(entry.name) && !entry.isSymbolicLink())
      .map(async (entry): Promise<FileNode | null> => {
        const path = relativeDir === "" ? entry.name : `${relativeDir}/${entry.name}`;
        if (entry.isDirectory()) {
          return {
            name: entry.name,
            path,
            kind: "directory",
            children: await readLevel(root, path),
          };
        }
        if (entry.isFile()) {
          return { name: entry.name, path, kind: "file" };
        }
        return null;
      }),
  );
  return nodes.filter((node): node is FileNode => node !== null).sort(compareNodes);
}

export function readProjectTree(root: string): Promise<FileNode[]> {
  return readLevel(root, "");
}

export function filterHiddenEntries(tree: readonly FileNode[]): FileNode[] {
  return tree
    .filter((node) => !node.name.startsWith("."))
    .map((node) =>
      node.children === undefined
        ? node
        : { ...node, children: filterHiddenEntries(node.children) },
    );
}

export function listFiles(tree: readonly FileNode[]): string[] {
  return tree.flatMap((node) =>
    node.kind === "file" ? [node.path] : listFiles(node.children ?? []),
  );
}

export function listDirectories(tree: readonly FileNode[]): string[] {
  return tree.flatMap((node) =>
    node.kind === "directory" ? [node.path, ...listDirectories(node.children ?? [])] : [],
  );
}
