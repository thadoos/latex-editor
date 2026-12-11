import type { LatexAppApi } from "../../../shared/api";
import type { GitActionResult, GitCommit, GitCommitFile, GitState } from "../../../shared/git";

export type GitApi = Pick<
  LatexAppApi,
  | "gitState"
  | "gitInit"
  | "gitStage"
  | "gitUnstage"
  | "gitDiscard"
  | "gitStageAll"
  | "gitUnstageAll"
  | "gitCommit"
  | "gitLog"
  | "gitCommitFiles"
  | "onGitChanged"
>;

export interface GitStoreSnapshot {
  readonly state: GitState | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly commits: readonly GitCommit[];
  readonly hasMoreCommits: boolean;
  readonly historyPath: string | null;
  readonly selectedCommit: string | null;
  readonly commitFiles: readonly GitCommitFile[];
}

export const HISTORY_PAGE_SIZE = 100;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class GitStore {
  #snapshot: GitStoreSnapshot = {
    state: null,
    busy: false,
    error: null,
    commits: [],
    hasMoreCommits: false,
    historyPath: null,
    selectedCommit: null,
    commitFiles: [],
  };
  readonly #listeners = new Set<() => void>();
  readonly #unsubscribe: () => void;
  #historyRequest = 0;
  #commitFilesRequest = 0;

  constructor(private readonly api: GitApi) {
    this.#unsubscribe = api.onGitChanged(() => {
      void this.#handleExternalChange();
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  readonly getSnapshot = (): GitStoreSnapshot => this.#snapshot;

  dispose(): void {
    this.#unsubscribe();
    this.#listeners.clear();
  }

  async refresh(): Promise<void> {
    try {
      const state = await this.api.gitState();
      this.#set({ state });
    } catch (error) {
      this.#set({ error: messageOf(error) });
    }
  }

  stage(paths: readonly string[]): Promise<boolean> {
    return this.#act(() => this.api.gitStage(paths));
  }

  unstage(paths: readonly string[]): Promise<boolean> {
    return this.#act(() => this.api.gitUnstage(paths));
  }

  discard(paths: readonly string[]): Promise<boolean> {
    return this.#act(() => this.api.gitDiscard(paths));
  }

  stageAll(): Promise<boolean> {
    return this.#act(() => this.api.gitStageAll());
  }

  unstageAll(): Promise<boolean> {
    return this.#act(() => this.api.gitUnstageAll());
  }

  init(): Promise<boolean> {
    return this.#act(() => this.api.gitInit());
  }

  async commit(message: string): Promise<boolean> {
    const ok = await this.#act(() => this.api.gitCommit(message));
    if (ok && this.#snapshot.commits.length > 0) {
      await this.loadHistory(true);
    }
    return ok;
  }

  async loadHistory(reset: boolean): Promise<void> {
    const request = ++this.#historyRequest;
    const { historyPath, commits } = this.#snapshot;
    try {
      const page = await this.api.gitLog({
        skip: reset ? 0 : commits.length,
        limit: HISTORY_PAGE_SIZE,
        path: historyPath,
      });
      if (request !== this.#historyRequest) return;
      this.#set({
        commits: reset ? page : [...this.#snapshot.commits, ...page],
        hasMoreCommits: page.length >= HISTORY_PAGE_SIZE,
      });
    } catch (error) {
      if (request !== this.#historyRequest) return;
      this.#set({ error: messageOf(error) });
    }
  }

  async showFileHistory(path: string | null): Promise<void> {
    this.#commitFilesRequest += 1;
    this.#set({ historyPath: path, selectedCommit: null, commitFiles: [] });
    await this.loadHistory(true);
  }

  async selectCommit(hash: string | null): Promise<void> {
    const request = ++this.#commitFilesRequest;
    this.#set({ selectedCommit: hash, commitFiles: [] });
    if (hash === null) return;
    try {
      const files = await this.api.gitCommitFiles(hash);
      if (request !== this.#commitFilesRequest) return;
      this.#set({ commitFiles: files });
    } catch (error) {
      if (request !== this.#commitFilesRequest) return;
      this.#set({ error: messageOf(error) });
    }
  }

  dismissError(): void {
    this.#set({ error: null });
  }

  async #handleExternalChange(): Promise<void> {
    await this.refresh();
    if (this.#snapshot.commits.length > 0) {
      await this.loadHistory(true);
    }
  }

  async #act(action: () => Promise<GitActionResult>): Promise<boolean> {
    this.#set({ busy: true, error: null });
    let ok = false;
    try {
      const result = await action();
      if (result.ok) {
        ok = true;
      } else {
        this.#set({ error: result.message });
      }
    } catch (error) {
      this.#set({ error: messageOf(error) });
    }
    await this.refresh();
    this.#set({ busy: false });
    return ok;
  }

  #set(patch: Partial<GitStoreSnapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...patch };
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
