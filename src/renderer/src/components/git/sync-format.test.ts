import { describe, expect, it } from "vitest";
import { canFetch, canSync, syncLabel } from "./sync-format";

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

describe("canSync", () => {
  const ready = { branch: "main", hasCommits: true, remoteCount: 1, syncing: false };

  it("is enabled when a branch has commits and a remote exists", () => {
    expect(canSync(ready)).toEqual({ enabled: true, reason: null });
  });

  it("is blocked while another operation runs", () => {
    expect(canSync({ ...ready, syncing: true })).toEqual({
      enabled: false,
      reason: "A sync is already running",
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
