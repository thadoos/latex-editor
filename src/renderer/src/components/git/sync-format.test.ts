import { describe, expect, it } from "vitest";
import { canFetch, canSync, syncBadge, syncLabel, syncTitle } from "./sync-format";

describe("syncLabel", () => {
  it("is empty without an upstream and nothing to push", () => {
    expect(syncLabel({ ahead: 0, behind: 0, upstream: null })).toBe("");
  });

  it("offers to publish a branch without an upstream that has commits to push", () => {
    expect(syncLabel({ ahead: 3, behind: 0, upstream: null })).toBe("Publish");
  });

  it("reports synced when both counts are zero", () => {
    expect(syncLabel({ ahead: 0, behind: 0, upstream: "origin/main" })).toBe("Synced");
  });

  it("shows only the behind count", () => {
    expect(syncLabel({ ahead: 0, behind: 2, upstream: "origin/main" })).toBe("2↓");
  });

  it("shows only the ahead count", () => {
    expect(syncLabel({ ahead: 4, behind: 0, upstream: "origin/main" })).toBe("4↑");
  });

  it("shows behind before ahead", () => {
    expect(syncLabel({ ahead: 1, behind: 2, upstream: "origin/main" })).toBe("2↓ 1↑");
  });
});

describe("syncBadge", () => {
  it("hides the label when synced", () => {
    expect(syncBadge({ ahead: 0, behind: 0, upstream: "origin/main" }, true)).toBe("");
  });

  it("shows counts when out of sync", () => {
    expect(syncBadge({ ahead: 1, behind: 2, upstream: "origin/main" }, true)).toBe("2↓ 1↑");
  });

  it("offers publish for an unpublished branch when a remote exists", () => {
    expect(syncBadge({ ahead: 0, behind: 0, upstream: null }, true)).toBe("Publish");
    expect(syncBadge({ ahead: 2, behind: 0, upstream: null }, false)).toBe("Publish");
  });

  it("is empty for an unpublished branch that cannot publish", () => {
    expect(syncBadge({ ahead: 0, behind: 0, upstream: null }, false)).toBe("");
  });
});

describe("syncTitle", () => {
  const counts = { ahead: 1, behind: 2, upstream: "origin/main" };

  it("describes pull and push counts", () => {
    expect(syncTitle(counts, null)).toBe("Sync: pull 2, push 1");
    expect(syncTitle({ ...counts, ahead: 0 }, null)).toBe("Sync: pull 2");
    expect(syncTitle({ ...counts, behind: 0 }, null)).toBe("Sync: push 1");
  });

  it("reports up to date and publish", () => {
    expect(syncTitle({ ...counts, ahead: 0, behind: 0 }, null)).toBe("Sync: up to date");
    expect(syncTitle({ ahead: 0, behind: 0, upstream: null }, null)).toBe("Sync: publish branch");
  });

  it("carries the blocking reason", () => {
    expect(syncTitle(counts, "Switch to a branch first")).toBe("Sync: Switch to a branch first");
  });
});

describe("canSync", () => {
  const ready = {
    branch: "main",
    hasCommits: true,
    remoteCount: 1,
    syncing: false,
    merging: false,
  };

  it("is enabled when a branch has commits and a remote exists", () => {
    expect(canSync(ready)).toEqual({ enabled: true, reason: null });
  });

  it("is blocked while another operation runs", () => {
    expect(canSync({ ...ready, syncing: true })).toEqual({
      enabled: false,
      reason: "A sync is already running",
    });
  });

  it("sync is blocked while merging", () => {
    expect(canSync({ ...ready, merging: true })).toEqual({
      enabled: false,
      reason: "Finish or abort the merge first",
    });
  });

  it("is blocked on a detached HEAD", () => {
    expect(canSync({ ...ready, branch: null })).toEqual({
      enabled: false,
      reason: "Switch to a branch first",
    });
  });

  it("is blocked before the first commit", () => {
    expect(canSync({ ...ready, hasCommits: false })).toEqual({
      enabled: false,
      reason: "Make a first commit before syncing",
    });
  });

  it("is blocked without a remote", () => {
    const result = canSync({ ...ready, remoteCount: 0 });
    expect(result.enabled).toBe(false);
    expect(result.reason).toContain("No remote configured");
  });
});

describe("canFetch", () => {
  it("only needs a remote and no running operation", () => {
    expect(canFetch({ remoteCount: 1, syncing: false })).toEqual({ enabled: true, reason: null });
    expect(canFetch({ remoteCount: 0, syncing: false }).enabled).toBe(false);
    expect(canFetch({ remoteCount: 1, syncing: true }).enabled).toBe(false);
  });
});
