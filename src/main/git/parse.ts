import type {
  GitChange,
  GitChangeKind,
  GitCommit,
  GitCommitFile,
  GitConflictCode,
  GitLineChange,
  GitRemote,
} from "../../shared/git";

const CONFLICT_CODES: readonly GitConflictCode[] = ["DD", "AU", "UD", "UA", "DU", "AA", "UU"];
const STAGE_CODES = new Map<string, GitConflictCode>([
  ["1", "DD"],
  ["2", "AU"],
  ["12", "UD"],
  ["3", "UA"],
  ["13", "DU"],
  ["23", "AA"],
  ["123", "UU"],
]);
const MISSING_MODE = "000000";

export interface UnmergedRecord {
  readonly path: string;
  readonly code: GitConflictCode;
  readonly modes: readonly string[];
}

export interface ParsedStatus {
  readonly branch: string | null;
  readonly hasCommits: boolean;
  readonly upstream: string | null;
  readonly ahead: number;
  readonly behind: number;
  readonly staged: GitChange[];
  readonly unstaged: GitChange[];
  readonly unmerged: readonly UnmergedRecord[];
}

function kindFromLetter(letter: string): GitChangeKind | null {
  switch (letter) {
    case "M":
      return "modified";
    case "A":
    case "C":
      return "added";
    case "D":
      return "deleted";
    case "R":
      return "renamed";
    case "T":
      return "typechange";
    case "U":
      return "conflicted";
    default:
      return null;
  }
}

function stripPrefix(path: string, prefix: string): string | null {
  return path.startsWith(prefix) ? path.slice(prefix.length) : null;
}

function makeChange(
  path: string,
  originalPath: string | null,
  kind: GitChangeKind,
  prefix: string,
): GitChange | null {
  const relative = stripPrefix(path, prefix);
  if (relative === null || relative === "") return null;
  const relativeOriginal = originalPath === null ? null : stripPrefix(originalPath, prefix);
  return { path: relative, originalPath: relativeOriginal, kind };
}

function splitFields(record: string, count: number): string[] {
  const fields: string[] = [];
  let rest = record;
  for (let index = 0; index < count - 1; index++) {
    const space = rest.indexOf(" ");
    if (space === -1) return fields;
    fields.push(rest.slice(0, space));
    rest = rest.slice(space + 1);
  }
  fields.push(rest);
  return fields;
}

export function parseStatusV2(output: string, prefix: string): ParsedStatus {
  const records = output.split("\0");
  const staged: GitChange[] = [];
  const unstaged: GitChange[] = [];
  const unmerged: UnmergedRecord[] = [];
  let branch: string | null = null;
  let hasCommits = true;
  let upstream: string | null = null;
  let ahead = 0;
  let behind = 0;
  for (let index = 0; index < records.length; index++) {
    const record = records[index] ?? "";
    if (record === "") continue;
    if (record.startsWith("# branch.head ")) {
      const head = record.slice("# branch.head ".length);
      branch = head === "(detached)" ? null : head;
    } else if (record.startsWith("# branch.oid ")) {
      hasCommits = record.slice("# branch.oid ".length) !== "(initial)";
    } else if (record.startsWith("# branch.upstream ")) {
      upstream = record.slice("# branch.upstream ".length);
    } else if (record.startsWith("# branch.ab ")) {
      const match = /^\+(\d+) -(\d+)$/.exec(record.slice("# branch.ab ".length));
      ahead = Number(match?.[1] ?? 0);
      behind = Number(match?.[2] ?? 0);
    } else if (record.startsWith("1 ")) {
      const fields = splitFields(record, 9);
      collect(fields[1] ?? "", fields[8] ?? "", null, prefix, staged, unstaged);
    } else if (record.startsWith("2 ")) {
      const fields = splitFields(record, 10);
      const original = records[++index] ?? "";
      collect(fields[1] ?? "", fields[9] ?? "", original, prefix, staged, unstaged);
    } else if (record.startsWith("u ")) {
      const fields = splitFields(record, 11);
      const path = fields[10] ?? "";
      const code = CONFLICT_CODES.find((candidate) => candidate === fields[1]);
      if (code) unmerged.push({ path, code, modes: fields.slice(3, 6) });
      const change = makeChange(path, null, "conflicted", prefix);
      if (change) unstaged.push(change);
    } else if (record.startsWith("? ")) {
      const change = makeChange(record.slice(2), null, "untracked", prefix);
      if (change) unstaged.push(change);
    }
  }
  return { branch, hasCommits, upstream, ahead, behind, staged, unstaged, unmerged };
}

export function parseIndexStages(output: string): UnmergedRecord[] {
  const entries = new Map<string, string[]>();
  for (const entry of output.split("\0")) {
    const tab = entry.indexOf("\t");
    if (tab === -1) continue;
    const [mode = "", , stage = ""] = entry.slice(0, tab).split(" ");
    const index = Number(stage) - 1;
    if (!Number.isInteger(index) || index < 0 || index > 2) continue;
    const path = entry.slice(tab + 1);
    const modes = entries.get(path) ?? [MISSING_MODE, MISSING_MODE, MISSING_MODE];
    modes[index] = mode;
    entries.set(path, modes);
  }
  const records: UnmergedRecord[] = [];
  for (const [path, modes] of entries) {
    const stages = modes.flatMap((mode, index) => (mode === MISSING_MODE ? [] : [index + 1]));
    const code = STAGE_CODES.get(stages.join(""));
    if (code) records.push({ path, code, modes });
  }
  return records;
}

function collect(
  xy: string,
  path: string,
  originalPath: string | null,
  prefix: string,
  staged: GitChange[],
  unstaged: GitChange[],
): void {
  const indexKind = kindFromLetter(xy.charAt(0));
  const worktreeKind = kindFromLetter(xy.charAt(1));
  if (indexKind) {
    const change = makeChange(path, originalPath, indexKind, prefix);
    if (change) staged.push(change);
  }
  if (worktreeKind) {
    const change = makeChange(path, originalPath, worktreeKind, prefix);
    if (change) unstaged.push(change);
  }
}

export function parseLog(output: string): GitCommit[] {
  const commits: GitCommit[] = [];
  for (const raw of output.split("\x1e")) {
    const record = raw.replace(/^\n+/, "");
    if (record === "") continue;
    const [hash = "", parents = "", authorName = "", date = "0", refs = "", subject = ""] =
      record.split("\x1f");
    commits.push({
      hash,
      shortHash: hash.slice(0, 7),
      parents: parents === "" ? [] : parents.split(" "),
      authorName,
      date: Number(date),
      subject,
      refs: refs === "" ? [] : refs.split(", "),
    });
  }
  return commits;
}

export function parseNameStatus(output: string, prefix: string): GitCommitFile[] {
  const tokens = output.split("\0");
  const files: GitCommitFile[] = [];
  for (let index = 0; index < tokens.length; index++) {
    const code = tokens[index] ?? "";
    if (code === "") continue;
    const letter = code.charAt(0);
    const kind = kindFromLetter(letter);
    if (letter === "R" || letter === "C") {
      const original = tokens[++index] ?? "";
      const path = tokens[++index] ?? "";
      const change = makeChange(
        path,
        letter === "R" ? original : null,
        letter === "R" ? "renamed" : "added",
        prefix,
      );
      if (change) files.push(change);
      continue;
    }
    const path = tokens[++index] ?? "";
    if (kind === null) continue;
    const change = makeChange(path, null, kind, prefix);
    if (change) files.push(change);
  }
  return files;
}

const HUNK_PATTERN = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

export function parseLineChanges(diff: string): GitLineChange[] {
  const changes: GitLineChange[] = [];
  for (const line of diff.split("\n")) {
    const match = HUNK_PATTERN.exec(line);
    if (match === null) continue;
    const removed = match[2] === undefined ? 1 : Number(match[2]);
    const start = Number(match[3]);
    const added = match[4] === undefined ? 1 : Number(match[4]);
    if (removed === 0) {
      changes.push({ kind: "added", startLine: start, endLine: start + added - 1 });
    } else if (added === 0) {
      const marker = Math.max(1, start + 1);
      changes.push({ kind: "deleted", startLine: marker, endLine: marker });
    } else {
      changes.push({ kind: "modified", startLine: start, endLine: start + added - 1 });
    }
  }
  return changes;
}

const REMOTE_LINE_PATTERN = /^(\S+)\t(.*) \(fetch\)$/;

export function parseRemotes(output: string): GitRemote[] {
  const remotes = new Map<string, string>();
  for (const line of output.split("\n")) {
    const match = REMOTE_LINE_PATTERN.exec(line);
    const name = match?.[1];
    const url = match?.[2];
    if (name !== undefined && url !== undefined && !remotes.has(name)) remotes.set(name, url);
  }
  return [...remotes].map(([name, url]) => ({ name, url }));
}
