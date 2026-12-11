import { describe, expect, it, vi } from "vitest";
import type { GitCommit, GitState } from "../../../shared/git";
import { GitStore, HISTORY_PAGE_SIZE, type GitApi } from "./git-store";

const REPO: GitState = {
  kind: "repo",
  status: {
    branch: "main",
    hasCommits: true,
    upstream: null,
    ahead: 0,
    behind: 0,
    staged: [],
    unstaged: [],
  },
};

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
    gitStage: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitUnstage: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitDiscard: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitStageAll: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitUnstageAll: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitCommit: vi.fn(() => Promise.resolve({ ok: true as const })),
    gitLog: vi.fn(() => Promise.resolve([])),
    gitCommitFiles: vi.fn(() => Promise.resolve([])),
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

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("GitStore", () => {
  it("refresh sets state", async () => {
    const { api } = makeApi();
    const store = new GitStore(api);
    await store.refresh();
    expect(store.getSnapshot().state).toEqual(REPO);
  });

  it("a failing commit sets error and returns false", async () => {
    const { api } = makeApi({
      gitCommit: vi.fn(() => Promise.resolve({ ok: false as const, message: "no identity" })),
    });
    const store = new GitStore(api);
    expect(await store.commit("msg")).toBe(false);
    expect(store.getSnapshot().error).toBe("no identity");
    expect(store.getSnapshot().busy).toBe(false);
    store.dismissError();
    expect(store.getSnapshot().error).toBeNull();
  });

  it("stage calls the api then refreshes", async () => {
    const { api } = makeApi();
    const store = new GitStore(api);
    expect(await store.stage(["a.tex"])).toBe(true);
    expect(api.gitStage).toHaveBeenCalledWith(["a.tex"]);
    expect(api.gitState).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().state).toEqual(REPO);
  });

  it("loadHistory(true) replaces and loadHistory(false) appends", async () => {
    const full = Array.from({ length: HISTORY_PAGE_SIZE }, (_, index) => commit(index));
    const gitLog = vi
      .fn<GitApi["gitLog"]>()
      .mockResolvedValueOnce(full)
      .mockResolvedValueOnce([commit(500)])
      .mockResolvedValueOnce([commit(900)]);
    const { api } = makeApi({ gitLog });
    const store = new GitStore(api);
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
    const store = new GitStore(api);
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
    const store = new GitStore(api);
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
    const store = new GitStore(api);
    await store.selectCommit("h1");
    expect(store.getSnapshot().selectedCommit).toBe("h1");
    expect(store.getSnapshot().commitFiles).toEqual(files);
    await store.selectCommit(null);
    expect(store.getSnapshot().commitFiles).toEqual([]);
  });

  it("an onGitChanged callback triggers a refresh", async () => {
    const { api, fireChanged } = makeApi();
    const store = new GitStore(api);
    fireChanged();
    await settle();
    expect(api.gitState).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().state).toEqual(REPO);
  });
});
