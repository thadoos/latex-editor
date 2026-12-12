import { isEditable } from "../../../../shared/file-types";
import type {
  GitChange,
  GitChangeKind,
  GitCommitFile,
  GitConflictCode,
} from "../../../../shared/git";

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

export interface KindCount {
  readonly kind: GitChangeKind;
  readonly count: number;
}

const KIND_ORDER: readonly GitChangeKind[] = [
  "added",
  "modified",
  "deleted",
  "renamed",
  "typechange",
  "conflicted",
  "untracked",
];

export function countKinds(files: readonly Pick<GitCommitFile, "kind">[]): readonly KindCount[] {
  return KIND_ORDER.map((kind) => ({
    kind,
    count: files.filter((file) => file.kind === kind).length,
  })).filter((entry) => entry.count > 0);
}

export function opensInEditor(change: GitChange, merging: boolean): boolean {
  return (
    merging &&
    change.kind === "conflicted" &&
    change.conflict?.code !== "DD" &&
    isEditable(change.path)
  );
}

export function conflictSummary(code: GitConflictCode): string {
  if (code === "UU" || code === "AA") return "Changed on both machines";
  if (code === "UD" || code === "DU") return "Deleted on one machine";
  return "Renamed on one machine or both";
}
