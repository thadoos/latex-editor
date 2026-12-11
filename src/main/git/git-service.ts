import type {
  GitActionResult,
  GitCommit,
  GitCommitFile,
  GitDiffSides,
  GitDiffTarget,
  GitLogRequest,
  GitState,
} from "../../shared/git";
import type { GitRepository } from "./repository";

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

  log(request: GitLogRequest): Promise<GitCommit[]> {
    return this.#repository.log(request);
  }

  commitFiles(hash: string): Promise<GitCommitFile[]> {
    return this.#repository.commitFiles(hash);
  }

  diffSides(target: GitDiffTarget): Promise<GitDiffSides> {
    return this.#repository.diffSides(target);
  }

  async #mutate(action: () => Promise<GitActionResult>): Promise<GitActionResult> {
    try {
      return await action();
    } finally {
      this.refresh();
    }
  }
}
