import type { GitDiffTarget } from "../../../../shared/git";

export interface DiffHeader {
  readonly path: string;
  readonly label: string;
}

const SHORT_HASH_LENGTH = 7;

export function diffHeader(target: GitDiffTarget): DiffHeader {
  if (target.kind === "commit") {
    return { path: target.path, label: target.hash.slice(0, SHORT_HASH_LENGTH) };
  }
  return { path: target.path, label: target.staged ? "Staged" : "Working tree" };
}
