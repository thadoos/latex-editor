import type {
  GitActionResult,
  GitBranches,
  GitCommit,
  GitCommitFile,
  GitConflictChoice,
  GitDiffSides,
  GitDiffTarget,
  GitLineChange,
  GitMergeResult,
  GitLogRequest,
  GitRemote,
  GitState,
} from "../../shared/git";
import type { GitAbortOutcome, GitRepository } from "./repository";

const DEFAULT_DEBOUNCE_MS = 100;

export class GitService {
  readonly #repository: GitRepository;
  readonly #notify: () => void;
  readonly #debounceMs: number;
  #timer: NodeJS.Timeout | null = null;
  #closed = false;

  constructor(
    repository: GitRepository,
    notify: () => void,
    debounceMs: number = DEFAULT_DEBOUNCE_MS,
  ) {
    this.#repository = repository;
    this.#notify = notify;
    this.#debounceMs = debounceMs;
  }

  refresh(): void {
    if (this.#closed) return;
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#notify();
    }, this.#debounceMs);
  }

  close(): void {
    this.#closed = true;
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
  }

  state(): Promise<GitState> {
    return this.#repository.state();
  }

  init(): Promise<GitActionResult> {
    return this.#mutate(() => this.#repository.init());
  }

  stage(paths: readonly string[]): Promise<GitActionResult> {
    return this.#mutate(() => this.#repository.stage(paths));
  }

  stageAll(): Promise<GitActionResult> {
    return this.#mutate(() => this.#repository.stageAll());
  }

  unstage(paths: readonly string[]): Promise<GitActionResult> {
    return this.#mutate(() => this.#repository.unstage(paths));
  }

  unstageAll(): Promise<GitActionResult> {
    return this.#mutate(() => this.#repository.unstageAll());
  }

  discard(paths: readonly string[]): Promise<GitActionResult> {
    return this.#mutate(() => this.#repository.discard(paths));
  }

  commit(message: string): Promise<GitActionResult> {
    return this.#mutate(() => this.#repository.commit(message));
  }

  finishMerge(): Promise<GitActionResult> {
    return this.#mutate(() => this.#repository.finishMerge());
  }

  async abortMerge(): Promise<GitAbortOutcome> {
    try {
      return await this.#repository.abortMerge();
    } finally {
      this.refresh();
    }
  }

  resolveConflict(path: string, choice: GitConflictChoice): Promise<GitActionResult> {
    return this.#mutate(() => this.#repository.resolveConflict(path, choice));
  }

  log(request: GitLogRequest): Promise<GitCommit[]> {
    return this.#repository.log(request);
  }

  commitFiles(hash: string): Promise<GitCommitFile[]> {
    return this.#repository.commitFiles(hash);
  }

  diffSides(target: GitDiffTarget): Promise<GitDiffSides> {
    return this.#repository.diffSides(target);
  }

  fetch(): Promise<GitActionResult> {
    return this.#mutate(() => this.#repository.fetch());
  }

  fetchUpstream(): Promise<GitActionResult> {
    return this.#mutate(() => this.#repository.fetchUpstream());
  }

  merge(root: string): Promise<GitMergeResult> {
    if (root !== this.#repository.root) {
      return Promise.resolve({
        kind: "failed",
        message: "The project changed, so nothing was merged.",
      });
    }
    return this.#mutate(() => this.#repository.merge());
  }

  push(root: string): Promise<GitActionResult> {
    if (root !== this.#repository.root) {
      return Promise.resolve({ ok: false, message: "The project changed, so nothing was pushed." });
    }
    return this.#mutate(() => this.#repository.push());
  }

  switchBranch(name: string): Promise<GitActionResult> {
    return this.#mutate(() => this.#repository.switchBranch(name));
  }

  createBranch(name: string): Promise<GitActionResult> {
    return this.#mutate(() => this.#repository.createBranch(name));
  }

  addRemote(name: string, url: string): Promise<GitActionResult> {
    return this.#mutate(() => this.#repository.addRemote(name, url));
  }

  branches(): Promise<GitBranches> {
    return this.#repository.branches();
  }

  remotes(): Promise<GitRemote[]> {
    return this.#repository.remotes();
  }

  lineChanges(path: string): Promise<GitLineChange[]> {
    return this.#repository.lineChanges(path);
  }

  async #mutate<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } finally {
      this.refresh();
    }
  }
}
