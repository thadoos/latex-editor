import { appendFile, lstat, mkdir, readFile, readlink, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep, win32 } from "node:path";
import { conflictChoices, DEFAULT_MARKER_SIZE, hasConflictMarkers } from "../../shared/conflicts";
import type {
  GitActionResult,
  GitBranches,
  GitChange,
  GitCommit,
  GitCommitFile,
  GitConflict,
  GitConflictChoice,
  GitConflictResolution,
  GitDiffSides,
  GitDiffTarget,
  GitLineChange,
  GitMergeResult,
  GitLogRequest,
  GitRemote,
  GitState,
} from "../../shared/git";
import { createBackup, type BackupEntry } from "../backup";
import { BUILD_DIR_NAME } from "../project/ignore";
import { decodeText } from "../project/text-files";
import {
  IDENTITY_MARKERS,
  IDENTITY_MESSAGE,
  mapGitError,
  mapMergeError,
  tailLines,
  type GitNetworkOperation,
} from "./error-messages";
import {
  parseIndexStages,
  parseLineChanges,
  parseLog,
  parseNameStatus,
  parseRemotes,
  parseStatusV2,
  type ParsedStatus,
  type UnmergedRecord,
} from "./parse";
import { validateRemoteName, validateRemoteUrl } from "./remote-validation";
import { runGit, type RunGitResult } from "./run-git";

export type { GitLogRequest };

type Blob = { readonly kind: "text"; readonly data: Buffer } | { readonly kind: "large" };

const MAX_DIFF_BYTES = 2 * 1024 * 1024;
const BINARY_PROBE_BYTES = 8000;
const MAX_MARKER_SIZE = 2147483647;
const DECIMAL_PATTERN = /^\d+$/;
const SUBMODULE_MODE = "160000";
const SYMLINK_MODE = "120000";
const MARKER_MERGE_VALUES = new Set(["unspecified", "set", "text", "union"]);
const LOG_FORMAT = "--format=%H%x1f%P%x1f%an%x1f%at%x1f%D%x1f%s%x1e";
const NO_REMOTE_MESSAGE = "No remote configured.";
const LOCAL_REF_PREFIX = "refs/heads/";
const REMOTE_REF_PREFIX = "refs/remotes/";
const COMMAND_KEY_PATTERN =
  /^(core\.sshcommand|core\.gitproxy|core\.askpass|gpg\.(.+\.)?program|remote\..+\.(uploadpack|receivepack))$/i;
const CREDENTIAL_HELPER_PATTERN = /^credential\.(.+\.)?helper$/i;
const ALLOWED_CREDENTIAL_HELPERS = new Set([
  "store",
  "cache",
  "osxkeychain",
  "manager",
  "manager-core",
  "libsecret",
  "wincred",
  "netrc",
]);
const CACHE_TIMEOUT_OPTION = /^--timeout=[0-9]+$/;
const CONFIG_UNVERIFIED_MESSAGE =
  "Could not verify the repository config (git too old or config unreadable). Network operations are blocked.";
const REPO_CONTROLLED_SCOPES = new Set(["local", "worktree", "command"]);
const SENSITIVE_KEY_REGEXP = "sshcommand|gitproxy|uploadpack|receivepack|askpass|helper|program";
const HASH_PATTERN = /^[0-9a-fA-F]{4,64}$/;
const MISSING_FILE_CODES = new Set(["ENOENT", "ENOTDIR"]);
const COMMIT_WHILE_MERGING_MESSAGE = "A merge is in progress. Use Finish merge.";
const NOT_MERGING_MESSAGE = "No merge is in progress.";
const UNRESOLVED_MESSAGE = "Resolve every conflicted file first.";
const BACKUP_FAILED_MESSAGE = "Couldn't save a backup, so nothing was changed.";
const BACKUP_SAVED_SUFFIX = " Your files are saved in the backup.";
const MERGING_MESSAGE = "A merge is in progress. Finish or abort it first.";
const ATTRIBUTES_UNREADABLE_MESSAGE =
  "Could not read git attributes to check for conflict markers.";
const MERGE_SETTING_REGEXP = "^(merge\\..*\\.driver|merge\\.default|branch\\..*\\.mergeoptions)$";
const ANY_SCOPE_MERGE_SETTING = /^branch\..*\.mergeoptions$/;
const MERGE_TIMEOUT_MESSAGE =
  "Git took too long and was stopped. Check Source Control before committing.";
const NO_UPSTREAM_MESSAGE = "This branch has no upstream branch.";
const MERGE_ARGS = [
  ...[
    "merge.conflictStyle=merge",
    "merge.renames=true",
    "merge.directoryRenames=conflict",
    "rerere.enabled=false",
  ].flatMap((setting) => ["-c", setting]),
  "merge",
  "--no-edit",
  "--ff",
  "--commit",
  "--no-squash",
  "--no-autostash",
  "--no-log",
  "--no-signoff",
  "--no-stat",
  "--strategy=ort",
  "@{upstream}",
];

function assertProjectPath(root: string, path: string): void {
  if (path === "") throw new Error("Path must not be empty");
  if (path.includes("\0")) throw new Error("Path must not contain NUL bytes");
  if (isAbsolute(path) || win32.isAbsolute(path)) {
    throw new Error(`Path must be relative to the project: ${path}`);
  }
  const location = relative(root, join(root, path));
  if (location === ".." || location.startsWith(`..${sep}`) || isAbsolute(location)) {
    throw new Error(`Path is outside the project: ${path}`);
  }
}

function assertHash(hash: string): void {
  if (!HASH_PATTERN.test(hash)) throw new Error("Invalid commit hash");
}

function isMissingGit(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && MISSING_FILE_CODES.has(String(error.code));
}

function isUnsafeCredentialHelper(key: string, value: string): boolean {
  if (!CREDENTIAL_HELPER_PATTERN.test(key)) return false;
  const trimmed = value.trim();
  if (trimmed === "") return false;
  const [name = "", ...options] = trimmed.split(/\s+/);
  if (!ALLOWED_CREDENTIAL_HELPERS.has(name)) return true;
  if (options.length === 0) return false;
  return !(name === "cache" && options.length === 1 && CACHE_TIMEOUT_OPTION.test(options[0] ?? ""));
}

function failure(error: unknown): GitActionResult {
  return { ok: false, message: error instanceof Error ? error.message : String(error) };
}

function outputText(result: RunGitResult): string {
  return result.stderr.trim() || result.stdout.toString("utf8").trim();
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function commitFailure(result: RunGitResult): GitActionResult {
  const text = outputText(result);
  if (IDENTITY_MARKERS.some((marker) => text.includes(marker))) {
    return { ok: false, message: IDENTITY_MESSAGE };
  }
  return { ok: false, message: text || "Commit failed" };
}

function nullSeparated(output: Buffer): string[] {
  return output.toString("utf8").split("\0").filter(Boolean);
}

function outputLine(result: RunGitResult): string {
  return result.stdout.toString("utf8").replace(/\r?\n$/, "");
}

type Attributes = Map<string, Map<string, string>>;

interface ConfigEntry {
  readonly scope: string;
  readonly key: string;
  readonly value: string;
}

function parseAttributes(output: string): Attributes {
  const fields = output.split("\0");
  const attributes: Attributes = new Map();
  for (let index = 0; index + 2 < fields.length; index += 3) {
    const [path = "", name = "", value = ""] = fields.slice(index, index + 3);
    const values = attributes.get(path) ?? new Map<string, string>();
    attributes.set(path, values.set(name, value));
  }
  return attributes;
}

function projectPath(prefix: string, path: string): string {
  return path.startsWith(prefix) ? path.slice(prefix.length) : path;
}

function markerSizeFrom(value = ""): number {
  const size = DECIMAL_PATTERN.test(value) ? Number(value) : 0;
  return size > 0 && size <= MAX_MARKER_SIZE ? size : DEFAULT_MARKER_SIZE;
}

export interface GitRepositoryOptions {
  readonly backupRoot?: string;
}

export interface GitAbortOutcome {
  readonly backup: string | null;
  readonly message: string | null;
}

export class GitRepository {
  readonly #root: string;
  readonly #backupRoot: string | null;
  #tail: Promise<void> = Promise.resolve();

  private constructor(root: string, backupRoot: string | null) {
    this.#root = root;
    this.#backupRoot = backupRoot;
  }

  static open(root: string, options: GitRepositoryOptions = {}): Promise<GitRepository> {
    return Promise.resolve(new GitRepository(root, options.backupRoot ?? null));
  }

  get root(): string {
    return this.#root;
  }

  state(): Promise<GitState> {
    return this.#enqueue(() => this.#readState());
  }

  metadataDirs(): Promise<string[]> {
    return this.#enqueue(() => this.#metadataDirs());
  }

  init(): Promise<GitActionResult> {
    return this.#enqueue(async () => {
      const result = await this.#action(["init", "-q"]);
      if (result.ok) await this.#excludeBuildDir();
      return result;
    });
  }

  excludeBuildDir(): Promise<void> {
    return this.#enqueue(() => this.#excludeBuildDir());
  }

  stage(paths: readonly string[]): Promise<GitActionResult> {
    return this.#enqueue(() => this.#stage(["add"], paths));
  }

  stageAll(): Promise<GitActionResult> {
    return this.#enqueue(() => this.#stage(["add", "-A"], ["."]));
  }

  unstage(paths: readonly string[]): Promise<GitActionResult> {
    return this.#enqueue(() => this.#unstage(paths));
  }

  unstageAll(): Promise<GitActionResult> {
    return this.#enqueue(() => this.#unstage(["."]));
  }

  discard(paths: readonly string[]): Promise<GitActionResult> {
    return this.#enqueue(() => this.#discard(paths));
  }

  commit(message: string): Promise<GitActionResult> {
    return this.#enqueue(() => this.#commit(message));
  }

  finishMerge(): Promise<GitActionResult> {
    return this.#enqueue(() => this.#finishMerge());
  }

  abortMerge(): Promise<GitAbortOutcome> {
    return this.#enqueue(() => this.#abortMerge());
  }

  resolveConflict(path: string, choice: GitConflictChoice): Promise<GitActionResult> {
    return this.#enqueue(() => this.#resolveConflict(path, choice));
  }

  log(request: GitLogRequest): Promise<GitCommit[]> {
    return this.#enqueue(() => this.#log(request));
  }

  commitFiles(hash: string): Promise<GitCommitFile[]> {
    return this.#enqueue(() => this.#commitFiles(hash));
  }

  diffSides(target: GitDiffTarget): Promise<GitDiffSides> {
    return this.#enqueue(() => this.#diffSides(target));
  }

  fetch(): Promise<GitActionResult> {
    return this.#enqueue(() => this.#fetch());
  }

  fetchUpstream(): Promise<GitActionResult> {
    return this.#enqueue(() => this.#fetchUpstream());
  }

  merge(): Promise<GitMergeResult> {
    return this.#enqueue(() => this.#merge());
  }

  push(): Promise<GitActionResult> {
    return this.#enqueue(() => this.#push());
  }

  branches(): Promise<GitBranches> {
    return this.#enqueue(() => this.#branches());
  }

  switchBranch(name: string): Promise<GitActionResult> {
    return this.#enqueue(() => this.#switchBranch(name));
  }

  createBranch(name: string): Promise<GitActionResult> {
    return this.#enqueue(() => this.#createBranch(name));
  }

  remotes(): Promise<GitRemote[]> {
    return this.#enqueue(() => this.#remotes());
  }

  addRemote(name: string, url: string): Promise<GitActionResult> {
    return this.#enqueue(() => this.#addRemote(name, url));
  }

  lineChanges(path: string): Promise<GitLineChange[]> {
    return this.#enqueue(() => this.#lineChanges(path));
  }

  #enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.#tail.then(task, task);
    this.#tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  #assertPaths(paths: readonly string[]): void {
    for (const path of paths) assertProjectPath(this.#root, path);
  }

  #git(
    args: readonly string[],
    options: {
      cwd?: string;
      input?: string;
      readOnly?: boolean;
      network?: boolean;
      lazyFetch?: boolean;
    } = {},
  ) {
    return runGit({
      cwd: options.cwd ?? this.#root,
      args: ["--literal-pathspecs", ...args],
      readOnly: options.readOnly ?? false,
      network: options.network ?? false,
      lazyFetch: options.lazyFetch ?? false,
      ...(options.input === undefined ? {} : { input: options.input }),
    });
  }

  async #excludeBuildDir(): Promise<void> {
    try {
      const result = await this.#git(["rev-parse", "--git-path", "info/exclude"], {
        readOnly: true,
      });
      if (result.exitCode !== 0) return;
      const location = resolve(this.#root, outputLine(result));
      const line = `${BUILD_DIR_NAME}/`;
      let content = "";
      try {
        if ((await lstat(location)).isSymbolicLink()) return;
        content = await readFile(location, "utf8");
      } catch (error) {
        if (!isMissingFile(error)) return;
      }
      if (content.split(/\r?\n/).includes(line)) return;
      await mkdir(dirname(location), { recursive: true });
      const separator = content === "" || content.endsWith("\n") ? "" : "\n";
      await appendFile(location, `${separator}${line}\n`);
    } catch {
      return;
    }
  }

  async #action(args: readonly string[]): Promise<GitActionResult> {
    try {
      const result = await this.#git(args);
      if (result.exitCode === 0) return { ok: true };
      return { ok: false, message: outputText(result) || "Git command failed" };
    } catch (error) {
      return isMissingGit(error) ? { ok: false, message: "Git is not installed" } : failure(error);
    }
  }

  async #network(
    operation: GitNetworkOperation,
    args: readonly string[],
  ): Promise<GitActionResult> {
    try {
      const blocked = await this.#blockedByLocalCommand();
      if (blocked !== null) return { ok: false, message: blocked };
      const result = await this.#git(args, { network: true });
      if (result.exitCode === 0) return { ok: true };
      return { ok: false, message: mapGitError(operation, result.stderr, result.timedOut) };
    } catch (error) {
      return isMissingGit(error) ? { ok: false, message: "Git is not installed" } : failure(error);
    }
  }

  async #configEntries(pattern: string): Promise<ConfigEntry[] | null> {
    let result: RunGitResult;
    try {
      result = await this.#git(
        ["config", "--includes", "--show-scope", "--null", "--get-regexp", pattern],
        { readOnly: true },
      );
    } catch {
      return null;
    }
    if (result.exitCode === 1 && !result.timedOut) return [];
    if (result.exitCode !== 0 || result.timedOut) return null;
    const fields = result.stdout.toString("utf8").split("\0");
    const entries: ConfigEntry[] = [];
    for (let index = 0; index + 1 < fields.length; index += 2) {
      const entry = fields[index + 1] ?? "";
      const separator = entry.indexOf("\n");
      entries.push({
        scope: fields[index] ?? "",
        key: separator === -1 ? entry : entry.slice(0, separator),
        value: separator === -1 ? "" : entry.slice(separator + 1),
      });
    }
    return entries;
  }

  async #blockedByMergeSetting(): Promise<string | null> {
    const entries = await this.#configEntries(MERGE_SETTING_REGEXP);
    if (entries === null) return CONFIG_UNVERIFIED_MESSAGE;
    const found = entries.find(
      ({ scope, key }) => REPO_CONTROLLED_SCOPES.has(scope) || ANY_SCOPE_MERGE_SETTING.test(key),
    );
    return found === undefined
      ? null
      : `Git setting ${found.key} changes how merges work. Remove it, then try again.`;
  }

  async #blockedByLocalCommand(): Promise<string | null> {
    const entries = await this.#configEntries(SENSITIVE_KEY_REGEXP);
    if (entries === null) return CONFIG_UNVERIFIED_MESSAGE;
    for (const { scope, key, value } of entries) {
      if (!REPO_CONTROLLED_SCOPES.has(scope)) continue;
      if (COMMAND_KEY_PATTERN.test(key) || isUnsafeCredentialHelper(key, value)) {
        return `This repository's git config sets a custom command (${key}). Network operations are blocked; remove it from the repository config if you trust it.`;
      }
    }
    return null;
  }

  async #remoteNames(): Promise<string[]> {
    const result = await this.#git(["remote"], { readOnly: true });
    if (result.exitCode !== 0) return [];
    return result.stdout.toString("utf8").split("\n").filter(Boolean);
  }

  async #headInfo(): Promise<ParsedStatus> {
    const result = await this.#git(
      ["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=no"],
      { readOnly: true },
    );
    return parseStatusV2(result.stdout.toString("utf8"), "");
  }

  #syncGuard(head: ParsedStatus, remotes: readonly string[]): GitActionResult | null {
    if (head.branch === null) return { ok: false, message: "Switch to a branch first." };
    if (!head.hasCommits) return { ok: false, message: "Make a first commit before syncing." };
    if (remotes.length === 0) return { ok: false, message: NO_REMOTE_MESSAGE };
    return null;
  }

  async #fetch(): Promise<GitActionResult> {
    try {
      if ((await this.#remoteNames()).length === 0)
        return { ok: false, message: NO_REMOTE_MESSAGE };
    } catch (error) {
      return failure(error);
    }
    return this.#network("fetch", ["fetch", "--all", "--prune"]);
  }

  async #fetchUpstream(): Promise<GitActionResult> {
    try {
      if (await this.#isMerging()) return { ok: false, message: MERGING_MESSAGE };
      const head = await this.#headInfo();
      const refused = this.#syncGuard(head, await this.#remoteNames());
      if (refused) return refused;
      if (head.upstream === null || head.branch === null) return { ok: true };
      const remote = await this.#git(["config", "--get", `branch.${head.branch}.remote`], {
        readOnly: true,
      });
      return await this.#network("fetch", ["fetch", "--prune", "--", outputLine(remote)]);
    } catch (error) {
      return failure(error);
    }
  }

  async #merge(): Promise<GitMergeResult> {
    const failed = (message: string): GitMergeResult => ({ kind: "failed", message });
    try {
      if (await this.#isMerging()) return failed(MERGING_MESSAGE);
      const head = await this.#headInfo();
      if (head.branch === null) return failed("Switch to a branch first.");
      if (!head.hasCommits) return failed("Make a first commit before syncing.");
      if (head.upstream === null) return failed(NO_UPSTREAM_MESSAGE);
      const blocked =
        (await this.#blockedByLocalCommand()) ?? (await this.#blockedByMergeSetting());
      if (blocked !== null) return failed(blocked);
      const result = await this.#git(MERGE_ARGS, { lazyFetch: true });
      if (result.exitCode === 0) return { kind: "done" };
      if (result.timedOut && !(await this.#isMerging())) return failed(MERGE_TIMEOUT_MESSAGE);
      if (!(await this.#isMerging())) return failed(mapMergeError(result.stderr));
      const unmerged = await this.#git(["ls-files", "-u", "-z"], {
        cwd: await this.#top(),
        readOnly: true,
      });
      const output = `${result.stdout.toString("utf8")}\n${result.stderr}`;
      return {
        kind: "merging",
        message: unmerged.stdout.length > 0 ? null : tailLines(output) || null,
      };
    } catch (error) {
      return failed(isMissingGit(error) ? "Git is not installed" : messageOf(error));
    }
  }

  async #push(): Promise<GitActionResult> {
    try {
      const head = await this.#headInfo();
      const remotes = await this.#remoteNames();
      const refused = this.#syncGuard(head, remotes);
      if (refused) return refused;
      return await this.#pushChecked(head, remotes);
    } catch (error) {
      return failure(error);
    }
  }

  async #pushChecked(head: ParsedStatus, remotes: readonly string[]): Promise<GitActionResult> {
    if (head.upstream !== null || head.branch === null) return this.#network("push", ["push"]);
    const remote = remotes.includes("origin") ? "origin" : remotes.length === 1 ? remotes[0] : null;
    if (remote === null || remote === undefined) {
      return { ok: false, message: "Multiple remotes and no origin; push from a terminal." };
    }
    return this.#network("push", ["push", "-u", "--", remote, head.branch]);
  }

  async #branchNameError(name: string): Promise<string | null> {
    if (name === "" || name.startsWith("-")) return "Invalid branch name";
    const result = await this.#git(["check-ref-format", "--branch", name], { readOnly: true });
    const resolved = result.stdout.toString("utf8").replace(/\r?\n$/, "");
    return result.exitCode === 0 && resolved === name ? null : "Invalid branch name";
  }

  async #branches(): Promise<GitBranches> {
    try {
      const refs = await this.#git(
        ["for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes"],
        { readOnly: true },
      );
      const local: string[] = [];
      const remote: string[] = [];
      for (const ref of refs.stdout.toString("utf8").split("\n")) {
        if (ref.startsWith(LOCAL_REF_PREFIX)) {
          local.push(ref.slice(LOCAL_REF_PREFIX.length));
        } else if (ref.startsWith(REMOTE_REF_PREFIX) && !ref.endsWith("/HEAD")) {
          remote.push(ref.slice(REMOTE_REF_PREFIX.length));
        }
      }
      const head = await this.#git(["symbolic-ref", "--short", "-q", "HEAD"], { readOnly: true });
      const current = head.exitCode === 0 ? head.stdout.toString("utf8").trim() : "";
      return { current: current === "" ? null : current, local, remote };
    } catch (error) {
      if (isMissingGit(error)) return { current: null, local: [], remote: [] };
      throw error;
    }
  }

  async #switchBranch(name: string): Promise<GitActionResult> {
    try {
      if (await this.#isMerging()) return { ok: false, message: MERGING_MESSAGE };
      const invalid = await this.#branchNameError(name);
      if (invalid !== null) return { ok: false, message: invalid };
      const { local, remote } = await this.#branches();
      if (!local.includes(name) && remote.includes(name)) {
        return await this.#action(["switch", "--track", "--", name]);
      }
      return await this.#action(["switch", "--", name]);
    } catch (error) {
      return failure(error);
    }
  }

  async #createBranch(name: string): Promise<GitActionResult> {
    try {
      if (await this.#isMerging()) return { ok: false, message: MERGING_MESSAGE };
      const invalid = await this.#branchNameError(name);
      if (invalid !== null) return { ok: false, message: invalid };
      return await this.#action(["switch", "-c", name]);
    } catch (error) {
      return failure(error);
    }
  }

  async #remotes(): Promise<GitRemote[]> {
    try {
      const result = await this.#git(["remote", "-v"], { readOnly: true });
      return result.exitCode === 0 ? parseRemotes(result.stdout.toString("utf8")) : [];
    } catch (error) {
      if (isMissingGit(error)) return [];
      throw error;
    }
  }

  async #addRemote(name: string, url: string): Promise<GitActionResult> {
    const invalid = validateRemoteName(name) ?? validateRemoteUrl(url);
    if (invalid !== null) return { ok: false, message: invalid };
    return this.#action(["remote", "add", "--", name, url]);
  }

  async #lineChanges(path: string): Promise<GitLineChange[]> {
    assertProjectPath(this.#root, path);
    try {
      const info = await stat(join(this.#root, path)).catch(() => null);
      if (info === null || !info.isFile() || info.size > MAX_DIFF_BYTES) return [];
      const top = await this.#git(["rev-parse", "--show-toplevel"], { readOnly: true });
      if (top.exitCode !== 0) return [];
      const tracked = await this.#git(["ls-files", "-z", "--", path], { readOnly: true });
      const isTracked = tracked.stdout.toString("utf8").split("\0").includes(path);
      if (!isTracked) {
        const ignored = await this.#git(
          ["--no-literal-pathspecs", "check-ignore", "-q", "--", `./${path}`],
          { readOnly: true },
        );
        if (ignored.exitCode === 0) return [];
      }
      if (!(await this.#hasCommits()) || !isTracked) return await this.#allLinesAdded(path);
      const diff = await this.#git(
        ["diff", "-U0", "--no-ext-diff", "--no-textconv", "--no-color", "HEAD", "--", path],
        { readOnly: true },
      );
      return diff.exitCode === 0 ? parseLineChanges(diff.stdout.toString("utf8")) : [];
    } catch (error) {
      if (isMissingGit(error)) return [];
      throw error;
    }
  }

  async #allLinesAdded(path: string): Promise<GitLineChange[]> {
    const data = await readFile(join(this.#root, path));
    if (data.includes(0)) return [];
    const text = data.toString("utf8");
    const lines = text.split("\n").length - (text === "" || text.endsWith("\n") ? 1 : 0);
    return lines === 0 ? [] : [{ kind: "added", startLine: 1, endLine: lines }];
  }

  async #stage(args: readonly string[], paths: readonly string[]): Promise<GitActionResult> {
    if (paths.length === 0) return { ok: true };
    try {
      this.#assertPaths(paths);
      const refused = await this.#stageRefusal(paths);
      if (refused !== null) return { ok: false, message: refused };
    } catch (error) {
      return isMissingGit(error) ? { ok: false, message: "Git is not installed" } : failure(error);
    }
    return this.#action([...args, "--", ...paths]);
  }

  async #stageRefusal(paths: readonly string[]): Promise<string | null> {
    const unmerged = await this.#unmerged(paths);
    const resolved = (await this.#isMerging()) ? await this.#resolved(paths) : [];
    if (unmerged.length === 0 && resolved.length === 0) return null;
    const top = await this.#top();
    const prefix = await this.#prefix();
    if (unmerged.length > 0) {
      const attributes = await this.#attributes(
        top,
        unmerged.map((record) => record.path),
      );
      for (const record of unmerged) {
        const mergeAttribute =
          attributes === null ? null : (attributes.get(record.path)?.get("merge") ?? "unspecified");
        const resolution = await this.#resolution(top, record, mergeAttribute);
        if (resolution !== "markers" || (await this.#workingBytes(top, record.path)) === null) {
          return `Choose a version of ${projectPath(prefix, record.path)} first.`;
        }
      }
    }
    const candidates = [...new Set([...unmerged.map((record) => record.path), ...resolved])];
    const marked = await this.#markedFile(top, candidates, "worktree");
    return marked === null ? null : `${projectPath(prefix, marked)} still has conflict markers.`;
  }

  async #expandedCount(paths: readonly string[]): Promise<number> {
    if (paths.length > 1) return paths.length;
    const result = await this.#git(
      ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ...paths],
      { readOnly: true },
    );
    if (result.exitCode !== 0) throw new Error(outputText(result) || "Git command failed");
    return new Set(result.stdout.toString("utf8").split("\0").filter(Boolean)).size;
  }

  async #conflictedTarget(paths: readonly string[]): Promise<string | null> {
    const [first] = await this.#unmerged(paths);
    if (first === undefined) return null;
    return `${projectPath(await this.#prefix(), first.path)} is conflicted. Resolve it instead.`;
  }

  async #unmerged(paths: readonly string[]): Promise<UnmergedRecord[]> {
    return parseIndexStages(await this.#listIndex("-u", paths));
  }

  async #resolved(paths: readonly string[] | null): Promise<string[]> {
    return parseIndexStages(await this.#listIndex("--resolve-undo", paths)).map(
      (record) => record.path,
    );
  }

  async #listIndex(
    mode: "-u" | "--resolve-undo",
    paths: readonly string[] | null,
  ): Promise<string> {
    const args = ["ls-files", "--full-name", "-z", mode, "--", ...(paths ?? [])];
    const cwd = paths === null ? await this.#top() : this.#root;
    const result = await this.#git(args, { cwd, readOnly: true });
    if (result.exitCode !== 0) throw new Error(outputText(result) || "Git command failed");
    return result.stdout.toString("utf8");
  }

  async #top(): Promise<string> {
    const result = await this.#git(["rev-parse", "--show-toplevel"], { readOnly: true });
    if (result.exitCode !== 0) throw new Error(outputText(result) || "Not a git repository");
    return outputLine(result);
  }

  async #attributes(top: string, paths: readonly string[]): Promise<Attributes | null> {
    const result = await this.#git(
      ["check-attr", "-z", "--stdin", "merge", "conflict-marker-size"],
      { cwd: top, input: paths.map((path) => `${path}\0`).join(""), readOnly: true },
    );
    return result.exitCode === 0 ? parseAttributes(result.stdout.toString("utf8")) : null;
  }

  async #markedFile(
    top: string,
    paths: readonly string[],
    source: "worktree" | "index",
  ): Promise<string | null> {
    if (paths.length === 0) return null;
    const attributes = await this.#attributes(top, paths);
    if (attributes === null) throw new Error(ATTRIBUTES_UNREADABLE_MESSAGE);
    for (const path of paths) {
      const data =
        source === "worktree"
          ? await this.#workingBytes(top, path)
          : await this.#indexBytes(top, path);
      if (data === null || data.includes(0)) continue;
      const markerSize = markerSizeFrom(attributes.get(path)?.get("conflict-marker-size"));
      if (hasConflictMarkers(decodeText(data).text, markerSize)) return path;
    }
    return null;
  }

  async #workingBytes(top: string, path: string): Promise<Buffer | null> {
    const location = join(top, path);
    try {
      const info = await lstat(location);
      return info.isFile() ? await readFile(location) : null;
    } catch (error) {
      if (isMissingFile(error)) return null;
      throw error;
    }
  }

  async #indexBytes(top: string, path: string): Promise<Buffer | null> {
    const result = await this.#git(["cat-file", "blob", `:0:${path}`], {
      cwd: top,
      readOnly: true,
    });
    return result.exitCode === 0 ? result.stdout : null;
  }

  async #hasCommits(): Promise<boolean> {
    const result = await this.#git(["rev-parse", "--verify", "-q", "HEAD"], { readOnly: true });
    return result.exitCode === 0;
  }

  async #prefix(): Promise<string> {
    const result = await this.#git(["rev-parse", "--show-prefix"], { readOnly: true });
    return result.exitCode === 0 ? result.stdout.toString("utf8").replace(/\r?\n$/, "") : "";
  }

  async #readState(): Promise<GitState> {
    try {
      const top = await this.#git(["rev-parse", "--show-toplevel"], { readOnly: true });
      if (top.exitCode !== 0) return { kind: "no-repo" };
      const prefix = await this.#prefix();
      const result = await this.#git(
        ["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all"],
        { readOnly: true },
      );
      if (result.exitCode !== 0) return { kind: "no-repo" };
      const { unmerged, unstaged, ...parsed } = parseStatusV2(
        result.stdout.toString("utf8"),
        prefix,
      );
      return {
        kind: "repo",
        status: {
          ...parsed,
          merging: await this.#isMerging(),
          unresolved: unmerged.length,
          unstaged: await this.#describeConflicts(outputLine(top), prefix, unstaged, unmerged),
        },
      };
    } catch (error) {
      if (isMissingGit(error)) return { kind: "git-missing" };
      throw error;
    }
  }

  async #isMerging(): Promise<boolean> {
    const result = await this.#git(["rev-parse", "-q", "--verify", "MERGE_HEAD"], {
      readOnly: true,
    });
    return result.exitCode === 0;
  }

  async #metadataDirs(): Promise<string[]> {
    try {
      const result = await this.#git(["rev-parse", "--git-dir", "--git-common-dir"], {
        readOnly: true,
      });
      if (result.exitCode !== 0) return [];
      const dirs = outputLine(result).split(/\r?\n/);
      return [...new Set(dirs.map((dir) => resolve(this.#root, dir)))];
    } catch (error) {
      if (isMissingGit(error)) return [];
      throw error;
    }
  }

  async #describeConflicts(
    top: string,
    prefix: string,
    changes: readonly GitChange[],
    unmerged: readonly UnmergedRecord[],
  ): Promise<readonly GitChange[]> {
    if (unmerged.length === 0) return changes;
    const records = new Map(unmerged.map((record) => [record.path, record]));
    const attributes = await this.#attributes(
      top,
      unmerged.map((record) => record.path),
    );
    const described: GitChange[] = [];
    for (const change of changes) {
      const record =
        change.kind === "conflicted" ? records.get(`${prefix}${change.path}`) : undefined;
      if (record === undefined) {
        described.push(change);
        continue;
      }
      const values = attributes?.get(record.path);
      const mergeAttribute = attributes === null ? null : (values?.get("merge") ?? "unspecified");
      const conflict: GitConflict = {
        code: record.code,
        resolution: await this.#resolution(top, record, mergeAttribute),
        markerSize: markerSizeFrom(values?.get("conflict-marker-size")),
      };
      described.push({ ...change, conflict });
    }
    return described;
  }

  async #resolution(
    top: string,
    record: UnmergedRecord,
    mergeAttribute: string | null,
  ): Promise<GitConflictResolution> {
    if (record.modes.includes(SUBMODULE_MODE)) return "terminal";
    const bothSidesHaveContent = record.code === "UU" || record.code === "AA";
    if (!bothSidesHaveContent || record.modes.includes(SYMLINK_MODE)) return "choose";
    if (mergeAttribute === null || !MARKER_MERGE_VALUES.has(mergeAttribute)) return "choose";
    for (const stage of [2, 3]) {
      const blob = await this.#gitBlob(`:${String(stage)}:${record.path}`, top);
      if (blob.kind === "large" || blob.data.subarray(0, BINARY_PROBE_BYTES).includes(0)) {
        return "choose";
      }
    }
    return "markers";
  }

  async #unstage(paths: readonly string[]): Promise<GitActionResult> {
    if (paths.length === 0) return { ok: true };
    try {
      this.#assertPaths(paths);
      if (await this.#isMerging()) return { ok: false, message: MERGING_MESSAGE };
      const conflicted = await this.#conflictedTarget(paths);
      if (conflicted !== null) return { ok: false, message: conflicted };
      if (await this.#hasCommits()) {
        return await this.#action(["restore", "--staged", "--", ...paths]);
      }
      return await this.#action(["rm", "--cached", "-r", "-f", "-q", "--", ...paths]);
    } catch (error) {
      return failure(error);
    }
  }

  async #discard(paths: readonly string[]): Promise<GitActionResult> {
    if (paths.length === 0) return { ok: true };
    try {
      this.#assertPaths(paths);
      if ((await this.#isMerging()) && (await this.#expandedCount(paths)) > 1) {
        return { ok: false, message: MERGING_MESSAGE };
      }
      const conflicted = await this.#conflictedTarget(paths);
      if (conflicted !== null) return { ok: false, message: conflicted };
      const listed = await this.#git(["ls-files", "-z", "--", ...paths], { readOnly: true });
      const tracked = new Set(listed.stdout.toString("utf8").split("\0").filter(Boolean));
      const trackedPaths = paths.filter((path) => tracked.has(path));
      const untrackedPaths = paths.filter((path) => !tracked.has(path));
      if (trackedPaths.length > 0) {
        const restored = await this.#action(["restore", "--worktree", "--", ...trackedPaths]);
        if (!restored.ok) return restored;
      }
      if (untrackedPaths.length > 0) {
        return await this.#action(["clean", "-f", "-q", "--", ...untrackedPaths]);
      }
      return { ok: true };
    } catch (error) {
      return failure(error);
    }
  }

  async #commit(message: string): Promise<GitActionResult> {
    if (message.trim() === "") return { ok: false, message: "Enter a commit message" };
    try {
      if (await this.#isMerging()) return { ok: false, message: COMMIT_WHILE_MERGING_MESSAGE };
      const staged = await this.#git(
        ["diff", "--cached", "--no-ext-diff", "--no-textconv", "--name-only", "-z"],
        { readOnly: true },
      );
      const stagedPaths = staged.stdout.toString("utf8").split("\0").filter(Boolean);
      if (stagedPaths.length === 0) return { ok: false, message: "Nothing staged to commit" };
      const prefix = await this.#prefix();
      if (stagedPaths.some((path) => !path.startsWith(prefix))) {
        return {
          ok: false,
          message: "Changes are staged outside this project folder; unstage them first",
        };
      }
      const marked = await this.#stagedMarkers(stagedPaths, prefix);
      if (marked !== null) return { ok: false, message: marked };
      const result = await this.#git(["commit", "-F", "-"], { input: message });
      return result.exitCode === 0 ? { ok: true } : commitFailure(result);
    } catch (error) {
      return isMissingGit(error) ? { ok: false, message: "Git is not installed" } : failure(error);
    }
  }

  async #stagedMarkers(stagedPaths: readonly string[], prefix: string): Promise<string | null> {
    const resolved = await this.#resolved(null);
    const candidates = resolved.filter((path) => stagedPaths.includes(path));
    const marked = await this.#markedFile(await this.#top(), candidates, "index");
    return marked === null ? null : `${projectPath(prefix, marked)} still has conflict markers.`;
  }

  async #finishMerge(): Promise<GitActionResult> {
    try {
      if (!(await this.#isMerging())) return { ok: false, message: NOT_MERGING_MESSAGE };
      const top = await this.#top();
      const unmerged = await this.#git(["ls-files", "-u", "-z"], { cwd: top, readOnly: true });
      if (unmerged.exitCode !== 0 || unmerged.stdout.length > 0) {
        return { ok: false, message: UNRESOLVED_MESSAGE };
      }
      const marked = await this.#markedFile(top, await this.#resolved(null), "index");
      if (marked !== null) {
        const path = projectPath(await this.#prefix(), marked);
        return { ok: false, message: `${path} still has conflict markers.` };
      }
      const result = await this.#git(["commit", "--no-edit", "--cleanup=strip"], { cwd: top });
      return result.exitCode === 0 ? { ok: true } : commitFailure(result);
    } catch (error) {
      return isMissingGit(error) ? { ok: false, message: "Git is not installed" } : failure(error);
    }
  }

  async #abortMerge(): Promise<GitAbortOutcome> {
    let top: string;
    try {
      if (!(await this.#isMerging())) return { backup: null, message: NOT_MERGING_MESSAGE };
      top = await this.#top();
    } catch (error) {
      return { backup: null, message: messageOf(error) };
    }
    let backup: string;
    try {
      backup = await this.#backUpChanges(top);
    } catch (error) {
      return { backup: null, message: `${BACKUP_FAILED_MESSAGE} ${messageOf(error)}` };
    }
    try {
      await this.#git(["update-index", "-q", "--refresh"], { cwd: top });
      await this.#restoreEditedMergeFiles(top);
      const result = await this.#git(["merge", "--abort"], { cwd: top });
      if (result.exitCode === 0) return { backup, message: null };
      return { backup, message: `${outputText(result)}${BACKUP_SAVED_SUFFIX}` };
    } catch (error) {
      return { backup, message: `${messageOf(error)}${BACKUP_SAVED_SUFFIX}` };
    }
  }

  async #changedPaths(top: string, range: readonly string[]): Promise<string[]> {
    const result = await this.#git(
      ["diff", "--no-ext-diff", "--no-textconv", "--name-only", "-z", "--no-renames", ...range],
      { cwd: top, readOnly: true },
    );
    if (result.exitCode !== 0) throw new Error(outputText(result) || "Git command failed");
    return nullSeparated(result.stdout);
  }

  async #backUpChanges(top: string): Promise<string> {
    if (this.#backupRoot === null) throw new Error("No backup folder is configured.");
    const paths = new Set([
      ...(await this.#changedPaths(top, ["HEAD"])),
      ...(await this.#changedPaths(top, ["--cached", "HEAD"])),
    ]);
    const entries: BackupEntry[] = [];
    for (const path of paths) {
      const working = await this.#backupBytes(top, path);
      if (working !== null) entries.push({ path, area: "files", data: working });
      const staged = await this.#indexBytes(top, path);
      if (staged !== null && (working === null || !staged.equals(working))) {
        entries.push({ path, area: "staged", data: staged });
      }
    }
    return createBackup(this.#backupRoot, "merge-abort", entries);
  }

  async #backupBytes(top: string, path: string): Promise<Buffer | null> {
    const location = join(top, path);
    try {
      const info = await lstat(location);
      if (info.isSymbolicLink()) return Buffer.from(await readlink(location));
      return info.isFile() ? await readFile(location) : null;
    } catch (error) {
      if (isMissingFile(error)) return null;
      throw error;
    }
  }

  async #restoreEditedMergeFiles(top: string): Promise<void> {
    const staged = new Set(await this.#changedPaths(top, ["--cached", "HEAD"]));
    const unmerged = new Set(
      parseIndexStages(await this.#listIndex("-u", null)).map((record) => record.path),
    );
    const edited = (await this.#changedPaths(top, [])).filter(
      (path) => staged.has(path) && !unmerged.has(path),
    );
    if (edited.length === 0) return;
    const restored = await this.#git(["restore", "--worktree", "--", ...edited], { cwd: top });
    if (restored.exitCode !== 0) throw new Error(outputText(restored) || "Git command failed");
  }

  async #resolveConflict(path: string, choice: GitConflictChoice): Promise<GitActionResult> {
    try {
      assertProjectPath(this.#root, path);
      if (!(await this.#isMerging())) return { ok: false, message: NOT_MERGING_MESSAGE };
      const top = await this.#top();
      const target = `${await this.#prefix()}${path}`;
      const record = (await this.#unmerged([path])).find((entry) => entry.path === target);
      if (record === undefined) return { ok: false, message: `${path} is not conflicted.` };
      const attributes = await this.#attributes(top, [target]);
      const mergeAttribute =
        attributes === null ? null : (attributes.get(target)?.get("merge") ?? "unspecified");
      if ((await this.#resolution(top, record, mergeAttribute)) === "terminal") {
        return { ok: false, message: `Resolve ${path} in a terminal.` };
      }
      if (!conflictChoices(record.code).includes(choice)) {
        return { ok: false, message: `That choice isn't available for ${path}.` };
      }
      const refused = await this.#backUpWorkingCopy(top, target);
      if (refused !== null) return { ok: false, message: refused };
      if (choice === "delete") return await this.#action(["rm", "-f", "-q", "--", path]);
      const checkedOut = await this.#action(["checkout", `--${choice}`, "--", path]);
      return checkedOut.ok ? await this.#action(["add", "--", path]) : checkedOut;
    } catch (error) {
      return isMissingGit(error) ? { ok: false, message: "Git is not installed" } : failure(error);
    }
  }

  async #backUpWorkingCopy(top: string, path: string): Promise<string | null> {
    try {
      const data = await this.#backupBytes(top, path);
      if (data === null) return null;
      if (this.#backupRoot === null) throw new Error("No backup folder is configured.");
      await createBackup(this.#backupRoot, "resolve", [{ path, area: "files", data }]);
      return null;
    } catch (error) {
      return `${BACKUP_FAILED_MESSAGE} ${messageOf(error)}`;
    }
  }

  async #log(request: GitLogRequest): Promise<GitCommit[]> {
    if (request.path !== null) assertProjectPath(this.#root, request.path);
    try {
      if (!(await this.#hasCommits())) return [];
      const args = [
        "log",
        "--all",
        "--topo-order",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        `--skip=${String(Math.max(0, Math.floor(request.skip)))}`,
        `--max-count=${String(Math.max(1, Math.floor(request.limit)))}`,
        LOG_FORMAT,
        "--",
        ...(request.path === null ? [] : [request.path]),
      ];
      const result = await this.#git(args, { readOnly: true });
      return result.exitCode === 0 ? parseLog(result.stdout.toString("utf8")) : [];
    } catch (error) {
      if (isMissingGit(error)) return [];
      throw error;
    }
  }

  async #commitFiles(hash: string): Promise<GitCommitFile[]> {
    assertHash(hash);
    const prefix = await this.#prefix();
    const parent = await this.#git(["rev-parse", "--verify", "-q", `${hash}^`], {
      readOnly: true,
    });
    const range = parent.exitCode === 0 ? [`${hash}^`, hash] : ["--root", "--no-commit-id", hash];
    const result = await this.#git(
      ["diff-tree", "--no-ext-diff", "--name-status", "-z", "-r", "-M", ...range, "--"],
      { readOnly: true },
    );
    return result.exitCode === 0 ? parseNameStatus(result.stdout.toString("utf8"), prefix) : [];
  }

  async #diffSides(target: GitDiffTarget): Promise<GitDiffSides> {
    assertProjectPath(this.#root, target.path);
    if (target.originalPath !== null) assertProjectPath(this.#root, target.originalPath);
    if (target.kind === "commit") assertHash(target.hash);
    const originalPath = target.originalPath ?? target.path;
    let original: Blob;
    let modified: Blob;
    if (target.kind === "working" && target.staged) {
      original = (await this.#hasCommits())
        ? await this.#gitBlob(`HEAD:./${originalPath}`)
        : emptyBlob();
      modified = await this.#gitBlob(`:./${target.path}`);
    } else if (target.kind === "working") {
      const stage = (await this.#isUnmerged(originalPath)) ? "2:" : "";
      original = await this.#gitBlob(`:${stage}./${originalPath}`);
      modified = await this.#workingBlob(target.path);
    } else {
      const parent = await this.#git(["rev-parse", "--verify", "-q", `${target.hash}^`], {
        readOnly: true,
      });
      original =
        parent.exitCode === 0
          ? await this.#gitBlob(`${target.hash}^:./${originalPath}`)
          : emptyBlob();
      modified = await this.#gitBlob(`${target.hash}:./${target.path}`);
    }
    if (original.kind === "large" || modified.kind === "large") {
      return { original: "", modified: "", binary: false, tooLarge: true };
    }
    if (original.data.includes(0) || modified.data.includes(0)) {
      return { original: "", modified: "", binary: true, tooLarge: false };
    }
    return {
      original: original.data.toString("utf8"),
      modified: modified.data.toString("utf8"),
      binary: false,
      tooLarge: false,
    };
  }

  async #isUnmerged(path: string): Promise<boolean> {
    const result = await this.#git(["ls-files", "-u", "-z", "--", path], { readOnly: true });
    return result.stdout.length > 0;
  }

  async #gitBlob(spec: string, cwd = this.#root): Promise<Blob> {
    const size = await this.#git(["cat-file", "-s", spec], { cwd, readOnly: true });
    if (size.exitCode !== 0) return emptyBlob();
    if (Number(size.stdout.toString("utf8").trim()) > MAX_DIFF_BYTES) return { kind: "large" };
    const content = await this.#git(["cat-file", "blob", spec], { cwd, readOnly: true });
    return content.exitCode === 0 ? { kind: "text", data: content.stdout } : emptyBlob();
  }

  async #workingBlob(path: string): Promise<Blob> {
    const location = relative(this.#root, join(this.#root, path));
    if (location.startsWith("..") || isAbsolute(location)) return emptyBlob();
    try {
      const info = await stat(join(this.#root, path));
      if (!info.isFile()) return emptyBlob();
      if (info.size > MAX_DIFF_BYTES) return { kind: "large" };
      return { kind: "text", data: await readFile(join(this.#root, path)) };
    } catch {
      return emptyBlob();
    }
  }
}

function emptyBlob(): Blob {
  return { kind: "text", data: Buffer.alloc(0) };
}
