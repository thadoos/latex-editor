import { afterEach, describe, expect, it, vi } from "vitest";
import type { GitBranches, GitCommit, GitRemote, GitState } from "../../../shared/git";
import {
  DRAFT_WRITE_DELAY_MS,
  GitStore,
  HISTORY_PAGE_SIZE,
  type DraftStorage,
  type EditorSession,
  type GitApi,
} from "./git-store";

const REPO: GitState = {
  kind: "repo",
  status: {
    branch: "main",
    hasCommits: true,
    upstream: null,
    ahead: 0,
    behind: 0,
    merging: false,
    unresolved: 0,
    staged: [],
    unstaged: [],
  },
};

const BRANCHES: GitBranches = { current: "main", local: ["main"], remote: ["origin/main"] };
const REMOTE: GitRemote = { name: "origin", url: "/tmp/origin.git" };

function commit(index: number): GitCommit {
  return {
    hash: `h${String(index)}`,
    shortHash: `h${String(index)}`,
    parents: [],
    authorName: "A",
    date: 0,
    subject: `c${String(index)}`,
    refs: [],
  };
}

function makeApi(overrides: Partial<GitApi> = {}) {
  let changed: () => void = () => undefined;
  const api: GitApi = {
    gitState: vi.fn(() => Promise.resolve(REPO)),
    gitInit: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitTrust: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitStage: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitUnstage: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitDiscard: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitStageAll: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitUnstageAll: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitCommit: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitFinishMerge: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitAbortMerge: vi.fn(() => Promise.resolve({ ok: true, message: null, backedUp: true })),
    gitShowBackup: vi.fn(() => Promise.resolve()),
    gitResolveConflict: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitLog: vi.fn(() => Promise.resolve([])),
    gitCommitFiles: vi.fn(() => Promise.resolve([])),
    gitFetch: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitFetchUpstream: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitMerge: vi.fn(() => Promise.resolve({ kind: "done" as const })),
    gitPush: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitSwitchBranch: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitCreateBranch: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitAddRemote: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitBranches: vi.fn(() => Promise.resolve(BRANCHES)),
    gitRemotes: vi.fn(() => Promise.resolve([REMOTE])),
    onGitChanged: vi.fn((listener: () => void) => {
      changed = listener;
      return () => undefined;
    }),
    ...overrides,
  };
  return {
    api,
    fireChanged: () => {
      changed();
    },
  };
}

const EDITORS: EditorSession = {
  saveAll: () => Promise.resolve(true),
  runLocked: async (task) => ({ value: await task() }),
};

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("GitStore", () => {
  it("refresh sets state", async () => {
    const { api } = makeApi();
    const store = new GitStore(api, EDITORS);
    await store.refresh();
    expect(store.getSnapshot().state).toEqual(REPO);
  });

  it("a failing commit sets error and returns false", async () => {
    const { api } = makeApi({
      gitCommit: vi.fn(() => Promise.resolve({ ok: false as const, message: "no identity" })),
    });
    const store = new GitStore(api, EDITORS);
    expect(await store.commit("msg")).toBe(false);
    expect(store.getSnapshot().error).toBe("no identity");
    expect(store.getSnapshot().busy).toBe(false);
    store.dismissError();
    expect(store.getSnapshot().error).toBeNull();
  });

  it("stage calls the api then refreshes", async () => {
    const { api } = makeApi();
    const store = new GitStore(api, EDITORS);
    expect(await store.stage(["a.tex"])).toBe(true);
    expect(api.gitStage).toHaveBeenCalledWith(["a.tex"]);
    expect(api.gitState).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().state).toEqual(REPO);
  });

  it("stage flushes buffers before staging", async () => {
    const { api } = makeApi();
    const saveAll = vi.fn(() => Promise.resolve(true));
    const store = new GitStore(api, { ...EDITORS, saveAll });
    expect(await store.stage(["a.tex"])).toBe(true);
    expect(await store.stageAll()).toBe(true);
    expect(saveAll).toHaveBeenCalledTimes(2);
    expect(saveAll.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(api.gitStage).mock.invocationCallOrder[0] ?? 0,
    );
    expect(saveAll.mock.invocationCallOrder[1]).toBeLessThan(
      vi.mocked(api.gitStageAll).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it.each([
    ["stage", (store: GitStore) => store.stage(["a.tex"])],
    ["stage all", (store: GitStore) => store.stageAll()],
  ])("%s does not stage when buffers cannot be saved", async (_, run) => {
    const { api } = makeApi();
    const store = new GitStore(api, { ...EDITORS, saveAll: () => Promise.resolve(false) });
    expect(await run(store)).toBe(false);
    expect(api.gitStage).not.toHaveBeenCalled();
    expect(api.gitStageAll).not.toHaveBeenCalled();
    expect(store.getSnapshot().error).toBe("Resolve save conflicts before staging");
    expect(store.getSnapshot().busy).toBe(false);
  });

  it("loadHistory(true) replaces and loadHistory(false) appends", async () => {
    const full = Array.from({ length: HISTORY_PAGE_SIZE }, (_, index) => commit(index));
    const gitLog = vi
      .fn<GitApi["gitLog"]>()
      .mockResolvedValueOnce(full)
      .mockResolvedValueOnce([commit(500)])
      .mockResolvedValueOnce([commit(900)]);
    const { api } = makeApi({ gitLog });
    const store = new GitStore(api, EDITORS);
    await store.loadHistory(true);
    expect(store.getSnapshot().commits).toHaveLength(HISTORY_PAGE_SIZE);
    expect(store.getSnapshot().hasMoreCommits).toBe(true);
    await store.loadHistory(false);
    expect(gitLog).toHaveBeenLastCalledWith({
      skip: HISTORY_PAGE_SIZE,
      limit: HISTORY_PAGE_SIZE,
      path: null,
    });
    expect(store.getSnapshot().commits).toHaveLength(HISTORY_PAGE_SIZE + 1);
    expect(store.getSnapshot().hasMoreCommits).toBe(false);
    await store.loadHistory(true);
    expect(store.getSnapshot().commits.map((c) => c.hash)).toEqual(["h900"]);
  });

  it("showFileHistory filters the log by path", async () => {
    const { api } = makeApi();
    const store = new GitStore(api, EDITORS);
    await store.showFileHistory("a.tex");
    expect(api.gitLog).toHaveBeenCalledWith({
      skip: 0,
      limit: HISTORY_PAGE_SIZE,
      path: "a.tex",
    });
    expect(store.getSnapshot().historyPath).toBe("a.tex");
    expect(store.getSnapshot().segment).toBe("history");
  });

  it("setSegment loads history the first time History is shown", async () => {
    const { api } = makeApi({ gitLog: vi.fn(() => Promise.resolve([commit(1)])) });
    const store = new GitStore(api, EDITORS);
    await store.setSegment("history");
    expect(store.getSnapshot().segment).toBe("history");
    expect(store.getSnapshot().commits).toHaveLength(1);
    await store.setSegment("changes");
    await store.setSegment("history");
    expect(api.gitLog).toHaveBeenCalledTimes(1);
  });

  it("selectCommit loads the commit files", async () => {
    const files = [{ path: "a.tex", originalPath: null, kind: "added" as const }];
    const { api } = makeApi({ gitCommitFiles: vi.fn(() => Promise.resolve(files)) });
    const store = new GitStore(api, EDITORS);
    await store.selectCommit("h1");
    expect(store.getSnapshot().selectedCommit).toBe("h1");
    expect(store.getSnapshot().commitFiles).toEqual(files);
    await store.selectCommit(null);
    expect(store.getSnapshot().commitFiles).toEqual([]);
  });

  it("an onGitChanged callback triggers a refresh", async () => {
    const { api, fireChanged } = makeApi();
    const store = new GitStore(api, EDITORS);
    fireChanged();
    await settle();
    expect(api.gitState).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().state).toEqual(REPO);
  });

  it("trust calls the api then refreshes", async () => {
    const gitState = vi
      .fn<GitApi["gitState"]>()
      .mockResolvedValueOnce({ kind: "untrusted" })
      .mockResolvedValue(REPO);
    const { api } = makeApi({ gitState });
    const store = new GitStore(api, EDITORS);
    await store.refresh();
    expect(store.getSnapshot().state).toEqual({ kind: "untrusted" });
    expect(await store.trust()).toBe(true);
    expect(api.gitTrust).toHaveBeenCalledOnce();
    expect(store.getSnapshot().state).toEqual(REPO);
  });

  it("an external change in an untrusted folder reloads only the state", async () => {
    const { api, fireChanged } = makeApi({
      gitState: vi.fn(() => Promise.resolve({ kind: "untrusted" as const })),
    });
    const store = new GitStore(api, EDITORS);
    await store.setSegment("history");
    vi.mocked(api.gitLog).mockClear();
    fireChanged();
    await settle();
    expect(api.gitRemotes).not.toHaveBeenCalled();
    expect(api.gitLog).not.toHaveBeenCalled();
    expect(store.getSnapshot().error).toBeNull();
  });

  it("push sets syncing and clears it on success", async () => {
    let resolve: (value: { ok: true }) => void = () => undefined;
    const { api } = makeApi({
      gitPush: vi.fn(
        () =>
          new Promise<{ ok: true }>((done) => {
            resolve = done;
          }),
      ),
    });
    const store = new GitStore(api, EDITORS);
    const pending = store.push();
    expect(store.getSnapshot().syncing).toBe("push");
    resolve({ ok: true });
    expect(await pending).toBe(true);
    expect(store.getSnapshot().syncing).toBeNull();
    expect(store.getSnapshot().error).toBeNull();
    expect(api.gitState).toHaveBeenCalledTimes(1);
  });

  it("a rejected api call still clears syncing and sets error", async () => {
    const { api } = makeApi({ gitPush: vi.fn(() => Promise.reject(new Error("ipc down"))) });
    const store = new GitStore(api, EDITORS);
    expect(await store.push()).toBe(false);
    expect(store.getSnapshot().syncing).toBeNull();
    expect(store.getSnapshot().error).toBe("ipc down");
  });

  it("a failed result sets the error message", async () => {
    const { api } = makeApi({
      gitFetchUpstream: vi.fn(() => Promise.resolve({ ok: false as const, message: "Offline." })),
    });
    const store = new GitStore(api, EDITORS);
    expect(await store.pull()).toBe(false);
    expect(store.getSnapshot().error).toBe("Offline.");
    expect(store.getSnapshot().syncing).toBeNull();
  });

  it("second network action is ignored while syncing", async () => {
    let resolve: (value: { ok: true }) => void = () => undefined;
    const { api } = makeApi({
      gitFetch: vi.fn(
        () =>
          new Promise<{ ok: true }>((done) => {
            resolve = done;
          }),
      ),
    });
    const store = new GitStore(api, EDITORS);
    const first = store.fetch();
    expect(await store.push()).toBe(false);
    expect(api.gitPush).not.toHaveBeenCalled();
    resolve({ ok: true });
    await first;
    expect(store.getSnapshot().syncing).toBeNull();
  });

  it("switchBranch refreshes status and branches", async () => {
    const { api } = makeApi();
    const store = new GitStore(api, EDITORS);
    expect(await store.switchBranch("dev")).toBe(true);
    expect(api.gitSwitchBranch).toHaveBeenCalledWith("dev");
    expect(api.gitState).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().branches).toEqual(BRANCHES);
  });

  it("createBranch failure sets error and still reloads branches", async () => {
    const { api } = makeApi({
      gitCreateBranch: vi.fn(() =>
        Promise.resolve({ ok: false as const, message: "Invalid branch name" }),
      ),
    });
    const store = new GitStore(api, EDITORS);
    expect(await store.createBranch("a b")).toBe(false);
    expect(store.getSnapshot().error).toBe("Invalid branch name");
    expect(store.getSnapshot().branches).toEqual(BRANCHES);
  });

  it("addRemote reloads remotes", async () => {
    const { api } = makeApi();
    const store = new GitStore(api, EDITORS);
    expect(await store.addRemote("origin", "/tmp/origin.git")).toBe(true);
    expect(api.gitAddRemote).toHaveBeenCalledWith("origin", "/tmp/origin.git");
    expect(store.getSnapshot().remotes).toEqual([REMOTE]);
  });
});

function makeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: DraftStorage = {
    get: vi.fn((key: string) => data.get(key) ?? null),
    set: vi.fn((key: string, value: string) => {
      data.set(key, value);
    }),
    remove: vi.fn((key: string) => {
      data.delete(key);
    }),
  };
  return { storage, data };
}

describe("GitStore commit draft", () => {
  const KEY = "latexapp.commitDraft:/p";

  afterEach(() => {
    vi.useRealTimers();
  });

  it("initialises from storage", () => {
    const { api } = makeApi();
    const { storage } = makeStorage({ [KEY]: "saved" });
    const store = new GitStore(api, EDITORS, { storage, key: KEY });
    expect(store.getSnapshot().commitDraft).toBe("saved");
  });

  it("starts empty without storage", () => {
    const { api } = makeApi();
    const store = new GitStore(api, EDITORS);
    store.setCommitDraft("x");
    expect(store.getSnapshot().commitDraft).toBe("x");
  });

  it("persists after the debounce", () => {
    vi.useFakeTimers();
    const { api } = makeApi();
    const { storage, data } = makeStorage();
    const store = new GitStore(api, EDITORS, { storage, key: KEY });
    store.setCommitDraft("a");
    store.setCommitDraft("ab");
    expect(store.getSnapshot().commitDraft).toBe("ab");
    expect(storage.set).not.toHaveBeenCalled();
    vi.advanceTimersByTime(DRAFT_WRITE_DELAY_MS);
    expect(storage.set).toHaveBeenCalledTimes(1);
    expect(data.get(KEY)).toBe("ab");
  });

  it("flushes pending writes on dispose", () => {
    vi.useFakeTimers();
    const { api } = makeApi();
    const { storage, data } = makeStorage();
    const store = new GitStore(api, EDITORS, { storage, key: KEY });
    store.setCommitDraft("pending");
    store.dispose();
    expect(data.get(KEY)).toBe("pending");
    vi.advanceTimersByTime(DRAFT_WRITE_DELAY_MS * 2);
    expect(storage.set).toHaveBeenCalledTimes(1);
  });

  it("clears state and storage after a successful commit", async () => {
    const { api } = makeApi();
    const { storage, data } = makeStorage({ [KEY]: "msg" });
    const store = new GitStore(api, EDITORS, { storage, key: KEY });
    expect(await store.commit("msg")).toBe(true);
    expect(store.getSnapshot().commitDraft).toBe("");
    expect(data.has(KEY)).toBe(false);
  });

  it("keeps the draft after a failed commit and flushes it first", async () => {
    vi.useFakeTimers();
    const { api } = makeApi({
      gitCommit: vi.fn(() => Promise.resolve({ ok: false as const, message: "no identity" })),
    });
    const { storage, data } = makeStorage();
    const store = new GitStore(api, EDITORS, { storage, key: KEY });
    store.setCommitDraft("keep me");
    expect(await store.commit("keep me")).toBe(false);
    expect(store.getSnapshot().commitDraft).toBe("keep me");
    expect(data.get(KEY)).toBe("keep me");
  });

  it("ignores storage exceptions", async () => {
    vi.useFakeTimers();
    const { api } = makeApi();
    const boom = (): never => {
      throw new Error("denied");
    };
    const storage: DraftStorage = { get: boom, set: boom, remove: boom };
    const store = new GitStore(api, EDITORS, { storage, key: KEY });
    expect(store.getSnapshot().commitDraft).toBe("");
    store.setCommitDraft("x");
    expect(() => vi.advanceTimersByTime(DRAFT_WRITE_DELAY_MS)).not.toThrow();
    expect(await store.commit("x")).toBe(true);
    expect(store.getSnapshot().commitDraft).toBe("");
  });
});

describe("GitStore merge", () => {
  it("finishes only after the editors are saved", async () => {
    const api = makeApi().api;
    const store = new GitStore(api, { ...EDITORS, saveAll: () => Promise.resolve(false) });
    expect(await store.finishMerge()).toBe(false);
    expect(api.gitFinishMerge).not.toHaveBeenCalled();
    expect(store.getSnapshot().error).toBe("Resolve save conflicts before finishing the merge");
  });

  it("aborts with the editors locked and raises the backup notice", async () => {
    const api = makeApi().api;
    const order: string[] = [];
    vi.mocked(api.gitAbortMerge).mockImplementation(() => {
      order.push("abort");
      return Promise.resolve({ ok: true, message: null, backedUp: true });
    });
    const store = new GitStore(api, {
      ...EDITORS,
      runLocked: async (task) => {
        order.push("lock");
        const value = await task();
        order.push("unlock");
        return { value };
      },
    });
    expect(await store.abortMerge()).toBe(true);
    expect(order).toEqual(["lock", "abort", "unlock"]);
    expect(store.getSnapshot().backupNotice).toBe(true);
    store.dismissBackupNotice();
    expect(store.getSnapshot().backupNotice).toBe(false);
  });

  it("keeps the error and the backup notice when the abort is refused", async () => {
    const api = makeApi().api;
    vi.mocked(api.gitAbortMerge).mockResolvedValue({ ok: false, message: "no", backedUp: true });
    const store = new GitStore(api, EDITORS);
    expect(await store.abortMerge()).toBe(false);
    expect(store.getSnapshot()).toMatchObject({ error: "no", backupNotice: true, busy: false });
  });

  it("does not abort when the editors cannot be locked", async () => {
    const api = makeApi().api;
    const store = new GitStore(api, { ...EDITORS, runLocked: () => Promise.resolve(null) });
    expect(await store.abortMerge()).toBe(false);
    expect(api.gitAbortMerge).not.toHaveBeenCalled();
  });
});

describe("GitStore resolve conflict", () => {
  it("resolves with the editors locked", async () => {
    const api = makeApi().api;
    const runLocked = vi.fn();
    const store = new GitStore(api, {
      ...EDITORS,
      runLocked: async (task) => {
        runLocked();
        return { value: await task() };
      },
    });
    expect(await store.resolveConflict("a.tex", "theirs")).toBe(true);
    expect(runLocked).toHaveBeenCalledOnce();
    expect(api.gitResolveConflict).toHaveBeenCalledWith("a.tex", "theirs");
  });
});

describe("GitStore pull and sync", () => {
  const tracking = {
    ...REPO,
    status: { ...REPO.status, upstream: "origin/main" },
  } as typeof REPO;

  function setup(overrides: Partial<GitApi> = {}, editors: Partial<EditorSession> = {}) {
    const steps: string[] = [];
    const { api } = makeApi({
      gitState: vi.fn(() => Promise.resolve(tracking)),
      gitFetchUpstream: vi.fn(() => {
        steps.push("fetch");
        return Promise.resolve({ ok: true as const });
      }),
      gitMerge: vi.fn(() => {
        steps.push("merge");
        return Promise.resolve({ kind: "done" as const });
      }),
      gitPush: vi.fn(() => {
        steps.push("push");
        return Promise.resolve({ ok: true as const });
      }),
      ...overrides,
    });
    const store = new GitStore(api, {
      ...EDITORS,
      runLocked: async (task) => {
        steps.push("lock");
        return { value: await task() };
      },
      ...editors,
    });
    return { api, store, steps };
  }

  it("pull fetches before locking and merging", async () => {
    const { store, steps } = setup();
    expect(await store.pull()).toBe(true);
    expect(steps).toEqual(["fetch", "lock", "merge"]);
  });

  it("sync pushes only after a clean merge", async () => {
    const { store, steps } = setup();
    expect(await store.sync()).toBe(true);
    expect(steps).toEqual(["fetch", "lock", "merge", "push"]);
  });

  it.each([
    [{ kind: "merging" as const, message: null }, null],
    [{ kind: "merging" as const, message: "hook said no" }, "hook said no"],
    [{ kind: "failed" as const, message: "Nope." }, "Nope."],
  ])("sync does not push after %j", async (result, error) => {
    const { api, store } = setup({ gitMerge: vi.fn(() => Promise.resolve(result)) });
    expect(await store.sync()).toBe(false);
    expect(api.gitPush).not.toHaveBeenCalled();
    expect(store.getSnapshot().error).toBe(error);
  });

  it("sync without an upstream skips the merge", async () => {
    const { api, store } = setup({ gitState: vi.fn(() => Promise.resolve(REPO)) });
    expect(await store.sync()).toBe(true);
    expect(api.gitMerge).not.toHaveBeenCalled();
    expect(api.gitPush).toHaveBeenCalledOnce();
  });

  it("does not merge when buffers cannot be saved", async () => {
    const { api, store } = setup({}, { runLocked: () => Promise.resolve(null) });
    expect(await store.sync()).toBe(false);
    expect(api.gitMerge).not.toHaveBeenCalled();
    expect(api.gitPush).not.toHaveBeenCalled();
    expect(store.getSnapshot().error).toBe("Save your changes, then pull again.");
  });

  it("does not merge after the store is disposed", async () => {
    const context = setup({
      gitFetchUpstream: vi.fn(() => {
        context.store.dispose();
        return Promise.resolve({ ok: true as const });
      }),
    });
    await context.store.sync();
    expect(context.api.gitMerge).not.toHaveBeenCalled();
    expect(context.api.gitPush).not.toHaveBeenCalled();
  });
});
