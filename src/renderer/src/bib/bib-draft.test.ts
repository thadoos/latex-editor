import { describe, expect, it } from "vitest";
import type { ResolvedBibEntry, ResolveBibResult } from "../../../shared/api";
import type { DraftStorage } from "../git/git-store";
import { BIB_DRAFT_KEY_PREFIX, BibDraftStore, hasBibDraft } from "./bib-draft";

const ENTRY: ResolvedBibEntry = {
  key: "smith2020",
  bibtex: "@article{smith2020,\n}",
  type: "article",
  title: "A Study",
  author: "Smith",
  year: "2020",
};

function memoryStorage(initial: Record<string, string> = {}): DraftStorage & {
  readonly data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get: (key) => data.get(key) ?? null,
    set: (key, value) => {
      data.set(key, value);
    },
    remove: (key) => {
      data.delete(key);
    },
  };
}

function deferred() {
  let resolve: (result: ResolveBibResult) => void = () => undefined;
  const promise = new Promise<ResolveBibResult>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const okResult: ResolveBibResult = { ok: true, entry: ENTRY };

describe("BibDraftStore", () => {
  it("resolves input into an entry and persists it per root", async () => {
    const storage = memoryStorage();
    const store = new BibDraftStore(storage);
    store.bindRoot("/a");
    store.setInput("10.1/x");
    await store.resolve(() => Promise.resolve(okResult));
    expect(store.getSnapshot().status).toBe("resolved");
    expect(store.getSnapshot().key).toBe("smith2020");
    expect(storage.data.has(`${BIB_DRAFT_KEY_PREFIX}/a`)).toBe(true);

    const restored = new BibDraftStore(storage);
    restored.bindRoot("/a");
    expect(restored.getSnapshot().entry).toEqual(ENTRY);
    expect(restored.getSnapshot().status).toBe("resolved");
    expect(restored.getSnapshot().input).toBe("10.1/x");

    const other = new BibDraftStore(storage);
    other.bindRoot("/b");
    expect(hasBibDraft(other.getSnapshot())).toBe(false);
  });

  it("restores a persisted resolving draft as idle with input kept", () => {
    const storage = memoryStorage({
      [`${BIB_DRAFT_KEY_PREFIX}/a`]: JSON.stringify({
        input: "10.1/x",
        entry: null,
        key: "",
        file: null,
        status: "resolving",
      }),
    });
    const store = new BibDraftStore(storage);
    store.bindRoot("/a");
    expect(store.getSnapshot().status).toBe("idle");
    expect(store.getSnapshot().input).toBe("10.1/x");
  });

  it("never persists the resolving status", () => {
    const storage = memoryStorage();
    const store = new BibDraftStore(storage);
    store.bindRoot("/a");
    store.setInput("abc");
    void store.resolve(() => deferred().promise);
    expect(store.getSnapshot().status).toBe("resolving");
    expect(storage.data.get(`${BIB_DRAFT_KEY_PREFIX}/a`)).not.toContain("resolving");
  });

  it("ignores a stale resolve after the draft is cleared", async () => {
    const store = new BibDraftStore(memoryStorage());
    store.bindRoot("/a");
    store.setInput("abc");
    const pending = deferred();
    const running = store.resolve(() => pending.promise);
    store.clear();
    pending.resolve(okResult);
    await running;
    expect(store.getSnapshot().entry).toBeNull();
    expect(store.getSnapshot().status).toBe("idle");
  });

  it("ignores a stale resolve after the input changes", async () => {
    const store = new BibDraftStore(memoryStorage());
    store.bindRoot("/a");
    store.setInput("abc");
    const pending = deferred();
    const running = store.resolve(() => pending.promise);
    store.setInput("abcd");
    pending.resolve(okResult);
    await running;
    expect(store.getSnapshot().entry).toBeNull();
    expect(store.getSnapshot().input).toBe("abcd");
  });

  it("lands a resolve that finishes while nothing is listening", async () => {
    const store = new BibDraftStore(memoryStorage());
    store.bindRoot("/a");
    store.setInput("abc");
    const pending = deferred();
    const running = store.resolve(() => pending.promise);
    pending.resolve(okResult);
    await running;
    expect(store.getSnapshot().entry).toEqual(ENTRY);
  });

  it("records resolve errors", async () => {
    const store = new BibDraftStore(memoryStorage());
    store.bindRoot("/a");
    store.setInput("abc");
    await store.resolve(() =>
      Promise.resolve({ ok: false, kind: "offline", message: "No connection" }),
    );
    expect(store.getSnapshot().status).toBe("error");
    expect(store.getSnapshot().error).toBe("No connection");
  });

  it("clear wipes state and storage", async () => {
    const storage = memoryStorage();
    const store = new BibDraftStore(storage);
    store.bindRoot("/a");
    store.setInput("abc");
    await store.resolve(() => Promise.resolve(okResult));
    store.clear();
    expect(storage.data.size).toBe(0);
    expect(hasBibDraft(store.getSnapshot())).toBe(false);
  });

  it("clearInput drops input and preview", async () => {
    const store = new BibDraftStore(memoryStorage());
    store.bindRoot("/a");
    store.setInput("abc");
    await store.resolve(() => Promise.resolve(okResult));
    store.clearInput();
    expect(store.getSnapshot().input).toBe("");
    expect(store.getSnapshot().entry).toBeNull();
  });

  it("completeAdd clears the draft and records the added key", async () => {
    const storage = memoryStorage();
    const store = new BibDraftStore(storage);
    store.bindRoot("/a");
    store.setInput("abc");
    await store.resolve(() => Promise.resolve(okResult));
    store.completeAdd("smith2020");
    expect(store.getSnapshot().added).toEqual({ key: "smith2020" });
    expect(hasBibDraft(store.getSnapshot())).toBe(false);
    expect(storage.data.size).toBe(0);
  });

  it("ignores corrupted stored JSON", () => {
    const storage = memoryStorage({ [`${BIB_DRAFT_KEY_PREFIX}/a`]: "{not json" });
    const store = new BibDraftStore(storage);
    store.bindRoot("/a");
    expect(store.getSnapshot().input).toBe("");
    expect(store.getSnapshot().status).toBe("idle");
  });

  it("ignores stored data with the wrong shape", () => {
    const storage = memoryStorage({
      [`${BIB_DRAFT_KEY_PREFIX}/a`]: JSON.stringify({ input: 1, entry: {}, key: "", file: null }),
    });
    const store = new BibDraftStore(storage);
    store.bindRoot("/a");
    expect(store.getSnapshot().input).toBe("");
  });

  it("survives storage that throws", () => {
    const store = new BibDraftStore({
      get: () => {
        throw new Error("denied");
      },
      set: () => {
        throw new Error("quota");
      },
      remove: () => {
        throw new Error("denied");
      },
    });
    store.bindRoot("/a");
    store.setInput("abc");
    store.clear();
    expect(store.getSnapshot().input).toBe("");
  });

  it("notifies subscribers", () => {
    const store = new BibDraftStore(memoryStorage());
    let calls = 0;
    const unsubscribe = store.subscribe(() => {
      calls += 1;
    });
    store.setInput("a");
    unsubscribe();
    store.setInput("b");
    expect(calls).toBe(1);
  });
});
