import type { LatexAppApi } from "../../../shared/api";
import type {
  GitActionResult,
  GitBranches,
  GitCommit,
  GitCommitFile,
  GitMergeResult,
  GitConflictChoice,
  GitRemote,
  GitState,
} from "../../../shared/git";

export type GitApi = Pick<
  LatexAppApi,
  | "gitState"
  | "gitInit"
  | "gitTrust"
  | "gitStage"
  | "gitUnstage"
  | "gitDiscard"
  | "gitStageAll"
  | "gitUnstageAll"
  | "gitCommit"
  | "gitFinishMerge"
  | "gitAbortMerge"
  | "gitShowBackup"
  | "gitResolveConflict"
  | "gitLog"
  | "gitCommitFiles"
  | "gitFetch"
  | "gitFetchUpstream"
  | "gitSwitchBranch"
  | "gitCreateBranch"
  | "gitAddRemote"
  | "gitBranches"
  | "gitRemotes"
  | "onGitChanged"
> & {
  readonly gitMerge: () => Promise<GitMergeResult>;
  readonly gitPush: () => Promise<GitActionResult>;
};

export interface EditorSession {
  saveAll(): Promise<boolean>;
  runLocked<T>(task: () => Promise<T>): Promise<{ readonly value: T } | null>;
}

export type GitSyncOperation = "fetch" | "pull" | "push" | "sync";

export type GitSegment = "changes" | "history";

export interface GitStoreSnapshot {
  readonly segment: GitSegment;
  readonly state: GitState | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly commits: readonly GitCommit[];
  readonly hasMoreCommits: boolean;
  readonly historyPath: string | null;
  readonly selectedCommit: string | null;
  readonly commitFiles: readonly GitCommitFile[];
  readonly commitFilesLoading: boolean;
  readonly branches: GitBranches | null;
  readonly remotes: readonly GitRemote[];
  readonly syncing: GitSyncOperation | null;
  readonly commitDraft: string;
  readonly backupNotice: boolean;
}

export interface DraftStorage {
  readonly get: (key: string) => string | null;
  readonly set: (key: string, value: string) => void;
  readonly remove: (key: string) => void;
}

export interface DraftBinding {
  readonly storage: DraftStorage;
  readonly key: string;
}

export const DRAFT_WRITE_DELAY_MS = 300;

export const HISTORY_PAGE_SIZE = 100;

type NetworkOutcome = GitActionResult | { readonly ok: false; readonly message: string | null };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class GitStore {
  #snapshot: GitStoreSnapshot = {
    segment: "changes",
    state: null,
    busy: false,
    error: null,
    commits: [],
    hasMoreCommits: false,
    historyPath: null,
    selectedCommit: null,
    commitFiles: [],
    commitFilesLoading: false,
    branches: null,
    remotes: [],
    syncing: null,
    commitDraft: "",
    backupNotice: false,
  };
  readonly #listeners = new Set<() => void>();
  readonly #unsubscribe: () => void;
  #historyRequest = 0;
  #commitFilesRequest = 0;
  #disposed = false;
  #draftTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly api: GitApi,
    private readonly editors: EditorSession,
    private readonly drafts: DraftBinding | null = null,
  ) {
    this.#snapshot = { ...this.#snapshot, commitDraft: this.#readDraft() };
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
    this.#disposed = true;
    this.#flushDraft();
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
    return this.#actOnSaved(() => this.api.gitStage(paths));
  }

  unstage(paths: readonly string[]): Promise<boolean> {
    return this.#act(() => this.api.gitUnstage(paths));
  }

  discard(paths: readonly string[]): Promise<boolean> {
    return this.#act(() => this.api.gitDiscard(paths));
  }

  stageAll(): Promise<boolean> {
    return this.#actOnSaved(() => this.api.gitStageAll());
  }

  unstageAll(): Promise<boolean> {
    return this.#act(() => this.api.gitUnstageAll());
  }

  init(): Promise<boolean> {
    return this.#act(() => this.api.gitInit());
  }

  trust(): Promise<boolean> {
    return this.#act(() => this.api.gitTrust());
  }

  setCommitDraft(text: string): void {
    if (text === this.#snapshot.commitDraft) return;
    this.#set({ commitDraft: text });
    if (this.drafts === null) return;
    this.#cancelDraftTimer();
    this.#draftTimer = setTimeout(() => {
      this.#draftTimer = null;
      this.#writeDraft();
    }, DRAFT_WRITE_DELAY_MS);
  }

  async commit(message: string): Promise<boolean> {
    this.#flushDraft();
    const ok = await this.#act(() => this.api.gitCommit(message));
    if (ok) this.#clearDraft();
    if (ok && (this.#snapshot.segment === "history" || this.#snapshot.commits.length > 0)) {
      await this.loadHistory(true);
    }
    return ok;
  }

  async finishMerge(): Promise<boolean> {
    const ok = await this.#actOnSaved(
      () => this.api.gitFinishMerge(),
      "Resolve save conflicts before finishing the merge",
    );
    if (ok) await this.#reloadHistory();
    return ok;
  }

  async abortMerge(): Promise<boolean> {
    this.#set({ busy: true, error: null });
    let ok = false;
    try {
      const outcome = await this.editors.runLocked(() => this.api.gitAbortMerge());
      if (outcome !== null) {
        const { message, backedUp } = outcome.value;
        ok = outcome.value.ok;
        this.#set({ error: message, backupNotice: backedUp });
      }
    } catch (error) {
      this.#set({ error: messageOf(error) });
    }
    await this.refresh();
    await this.#reloadHistory();
    this.#set({ busy: false });
    return ok;
  }

  resolveConflict(path: string, choice: GitConflictChoice): Promise<boolean> {
    return this.#act(async () => {
      const outcome = await this.editors.runLocked(() => this.api.gitResolveConflict(path, choice));
      return outcome?.value ?? { ok: false, message: "Resolve save conflicts first" };
    });
  }

  showBackup(): Promise<void> {
    return this.api.gitShowBackup();
  }

  dismissBackupNotice(): void {
    this.#set({ backupNotice: false });
  }

  fetch(): Promise<boolean> {
    return this.#network("fetch", () => this.api.gitFetch());
  }

  pull(): Promise<boolean> {
    return this.#network("pull", () => this.#pullUpstream());
  }

  push(): Promise<boolean> {
    return this.#network("push", () => this.api.gitPush());
  }

  sync(): Promise<boolean> {
    return this.#network("sync", () => this.#syncUpstream());
  }

  async loadBranches(): Promise<void> {
    try {
      const branches = await this.api.gitBranches();
      this.#set({ branches });
    } catch (error) {
      this.#set({ error: messageOf(error) });
    }
  }

  async loadRemotes(): Promise<void> {
    try {
      const remotes = await this.api.gitRemotes();
      this.#set({ remotes });
    } catch (error) {
      this.#set({ error: messageOf(error) });
    }
  }

  async switchBranch(name: string): Promise<boolean> {
    const ok = await this.#act(() => this.api.gitSwitchBranch(name));
    await this.#reloadAfterBranchChange();
    return ok;
  }

  async createBranch(name: string): Promise<boolean> {
    const ok = await this.#act(() => this.api.gitCreateBranch(name));
    await this.#reloadAfterBranchChange();
    return ok;
  }

  async addRemote(name: string, url: string): Promise<boolean> {
    const ok = await this.#act(() => this.api.gitAddRemote(name, url));
    await this.loadRemotes();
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

  async setSegment(segment: GitSegment): Promise<void> {
    this.#set({ segment });
    if (segment === "history" && this.#snapshot.commits.length === 0) {
      await this.loadHistory(true);
    }
  }

  async showFileHistory(path: string | null): Promise<void> {
    this.#commitFilesRequest += 1;
    this.#set({
      segment: path === null ? this.#snapshot.segment : "history",
      historyPath: path,
      selectedCommit: null,
      commitFiles: [],
      commitFilesLoading: false,
    });
    await this.loadHistory(true);
  }

  async selectCommit(hash: string | null): Promise<void> {
    const request = ++this.#commitFilesRequest;
    this.#set({ selectedCommit: hash, commitFiles: [], commitFilesLoading: hash !== null });
    if (hash === null) return;
    try {
      const files = await this.api.gitCommitFiles(hash);
      if (request !== this.#commitFilesRequest) return;
      this.#set({ commitFiles: files, commitFilesLoading: false });
    } catch (error) {
      if (request !== this.#commitFilesRequest) return;
      this.#set({ error: messageOf(error), commitFilesLoading: false });
    }
  }

  dismissError(): void {
    this.#set({ error: null });
  }

  #readDraft(): string {
    if (this.drafts === null) return "";
    try {
      return this.drafts.storage.get(this.drafts.key) ?? "";
    } catch {
      return "";
    }
  }

  #writeDraft(): void {
    if (this.drafts === null) return;
    const text = this.#snapshot.commitDraft;
    try {
      if (text === "") {
        this.drafts.storage.remove(this.drafts.key);
      } else {
        this.drafts.storage.set(this.drafts.key, text);
      }
    } catch {
      return;
    }
  }

  #flushDraft(): void {
    if (this.#draftTimer === null) return;
    this.#cancelDraftTimer();
    this.#writeDraft();
  }

  #cancelDraftTimer(): void {
    if (this.#draftTimer === null) return;
    clearTimeout(this.#draftTimer);
    this.#draftTimer = null;
  }

  #clearDraft(): void {
    this.#cancelDraftTimer();
    this.#set({ commitDraft: "" });
    this.#writeDraft();
  }

  async #handleExternalChange(): Promise<void> {
    await this.refresh();
    if (this.#snapshot.state?.kind !== "repo") return;
    await this.#reloadHistory();
    await this.loadRemotes();
    if (this.#snapshot.branches !== null) await this.loadBranches();
  }

  async #reloadHistory(): Promise<void> {
    if (this.#snapshot.segment === "history" || this.#snapshot.commits.length > 0) {
      await this.loadHistory(true);
    }
  }

  async #reloadAfterBranchChange(): Promise<void> {
    await this.loadBranches();
    await this.#reloadHistory();
  }

  async #pullUpstream(skipWithoutUpstream = false): Promise<NetworkOutcome> {
    const fetched = await this.api.gitFetchUpstream();
    if (!fetched.ok) return fetched;
    await this.refresh();
    const { state } = this.#snapshot;
    if (skipWithoutUpstream && state?.kind === "repo" && state.status.upstream === null) {
      return { ok: true };
    }
    const locked = await this.editors.runLocked(async () =>
      this.#disposed ? null : this.api.gitMerge(),
    );
    if (locked === null) return { ok: false, message: "Save your changes, then pull again." };
    if (locked.value === null) return { ok: false, message: null };
    return locked.value.kind === "done"
      ? { ok: true }
      : { ok: false, message: locked.value.message };
  }

  async #syncUpstream(): Promise<NetworkOutcome> {
    const pulled = await this.#pullUpstream(true);
    if (!pulled.ok) return pulled;
    return this.#disposed ? { ok: false, message: null } : this.api.gitPush();
  }

  async #network(
    operation: GitSyncOperation,
    action: () => Promise<NetworkOutcome>,
  ): Promise<boolean> {
    if (this.#snapshot.syncing !== null) return false;
    this.#set({ syncing: operation, error: null });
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
    } finally {
      try {
        await this.refresh();
        await this.loadBranches();
        await this.#reloadHistory();
      } finally {
        this.#set({ syncing: null });
      }
    }
    return ok;
  }

  #actOnSaved(
    action: () => Promise<GitActionResult>,
    blocked = "Resolve save conflicts before staging",
  ): Promise<boolean> {
    return this.#act(async () =>
      (await this.editors.saveAll()) ? action() : { ok: false, message: blocked },
    );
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
