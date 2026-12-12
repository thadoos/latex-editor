export type GitChangeKind =
  "modified" | "added" | "deleted" | "renamed" | "untracked" | "conflicted" | "typechange";

export type GitConflictCode = "DD" | "AU" | "UD" | "UA" | "DU" | "AA" | "UU";

export type GitConflictResolution = "markers" | "choose" | "terminal";

export interface GitConflict {
  readonly code: GitConflictCode;
  readonly resolution: GitConflictResolution;
  readonly markerSize: number;
}

export interface GitChange {
  readonly path: string;
  readonly originalPath: string | null;
  readonly kind: GitChangeKind;
  readonly conflict?: GitConflict;
}

export interface GitRepoStatus {
  readonly branch: string | null;
  readonly hasCommits: boolean;
  readonly upstream: string | null;
  readonly ahead: number;
  readonly behind: number;
  readonly merging: boolean;
  readonly unresolved: number;
  readonly staged: readonly GitChange[];
  readonly unstaged: readonly GitChange[];
}

export interface GitBranches {
  readonly current: string | null;
  readonly local: readonly string[];
  readonly remote: readonly string[];
}

export interface GitRemote {
  readonly name: string;
  readonly url: string;
}

export type GitLineChangeKind = "added" | "modified" | "deleted";

export interface GitLineChange {
  readonly kind: GitLineChangeKind;
  readonly startLine: number;
  readonly endLine: number;
}

export type GitState =
  | { readonly kind: "git-missing" }
  | { readonly kind: "no-repo" }
  | { readonly kind: "untrusted" }
  | { readonly kind: "repo"; readonly status: GitRepoStatus };

export interface GitCommit {
  readonly hash: string;
  readonly shortHash: string;
  readonly parents: readonly string[];
  readonly authorName: string;
  readonly date: number;
  readonly subject: string;
  readonly refs: readonly string[];
}

export interface GitCommitFile {
  readonly path: string;
  readonly originalPath: string | null;
  readonly kind: GitChangeKind;
}

export type GitDiffTarget =
  | {
      readonly kind: "working";
      readonly path: string;
      readonly originalPath: string | null;
      readonly staged: boolean;
    }
  | {
      readonly kind: "commit";
      readonly hash: string;
      readonly path: string;
      readonly originalPath: string | null;
    };

export interface GitDiffSides {
  readonly original: string;
  readonly modified: string;
  readonly binary: boolean;
  readonly tooLarge: boolean;
}

export interface GitLogRequest {
  readonly skip: number;
  readonly limit: number;
  readonly path: string | null;
}

export type GitConflictChoice = "ours" | "theirs" | "delete";

export type GitMergeResult =
  | { readonly kind: "done" }
  | { readonly kind: "merging"; readonly message: string | null }
  | { readonly kind: "failed"; readonly message: string };

export interface GitAbortResult {
  readonly ok: boolean;
  readonly message: string | null;
  readonly backedUp: boolean;
}

export type GitActionResult =
  { readonly ok: true } | { readonly ok: false; readonly message: string };

const DIFF_KEY_PREFIX = "git-diff:";

export function encodeDiffKey(target: GitDiffTarget): string {
  return DIFF_KEY_PREFIX + encodeURIComponent(JSON.stringify(target));
}

export function isDiffKey(key: string): boolean {
  return key.startsWith(DIFF_KEY_PREFIX);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringOrNull(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

export function parseDiffTarget(value: unknown): GitDiffTarget | null {
  if (!isRecord(value)) return null;
  const { kind, path, originalPath } = value;
  if (typeof path !== "string" || !isStringOrNull(originalPath)) return null;
  if (kind === "working") {
    if (typeof value.staged !== "boolean") return null;
    return { kind, path, originalPath, staged: value.staged };
  }
  if (kind === "commit") {
    if (typeof value.hash !== "string") return null;
    return { kind, hash: value.hash, path, originalPath };
  }
  return null;
}

export function decodeDiffKey(key: string): GitDiffTarget | null {
  if (!isDiffKey(key)) return null;
  try {
    return parseDiffTarget(JSON.parse(decodeURIComponent(key.slice(DIFF_KEY_PREFIX.length))));
  } catch {
    return null;
  }
}
