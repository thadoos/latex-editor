import type { FileNode } from "../../../../shared/api";

export const DEFAULT_BIB_FILE = "references.bib";

export function collectBibFiles(tree: readonly FileNode[]): readonly string[] {
  return tree.flatMap((node) => {
    if (node.kind === "directory") return collectBibFiles(node.children ?? []);
    return node.path.toLowerCase().endsWith(".bib") ? [node.path] : [];
  });
}

export function chooseBibFile(files: readonly string[], chosen: string | null): string {
  if (chosen !== null && files.includes(chosen)) return chosen;
  return files[0] ?? DEFAULT_BIB_FILE;
}
