import type { GitChangeKind } from "../../../../shared/git";

export interface SplitPath {
  readonly name: string;
  readonly dir: string;
}

const LETTERS: Readonly<Record<GitChangeKind, string>> = {
  modified: "M",
  added: "A",
  deleted: "D",
  renamed: "R",
  untracked: "U",
  conflicted: "C",
  typechange: "T",
};

const LABELS: Readonly<Record<GitChangeKind, string>> = {
  modified: "Modified",
  added: "Added",
  deleted: "Deleted",
  renamed: "Renamed",
  untracked: "Untracked",
  conflicted: "Conflicted",
  typechange: "Type changed",
};

export function splitPath(path: string): SplitPath {
  const index = path.lastIndexOf("/");
  return index < 0
    ? { name: path, dir: "" }
    : { name: path.slice(index + 1), dir: path.slice(0, index) };
}

export function statusLetter(kind: GitChangeKind): string {
  return LETTERS[kind];
}

export function statusLabel(kind: GitChangeKind): string {
  return LABELS[kind];
}

export function canCommit({
  stagedCount,
  message,
}: {
  readonly stagedCount: number;
  readonly message: string;
}): boolean {
  return stagedCount > 0 && message.trim() !== "";
}
