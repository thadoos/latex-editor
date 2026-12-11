import { describe, expect, it } from "vitest";
import { decodeDiffKey, encodeDiffKey, isDiffKey, type GitDiffTarget } from "./git";

describe("diff keys", () => {
  const targets: readonly GitDiffTarget[] = [
    { kind: "working", path: "a b/ü:c.tex", originalPath: null, staged: true },
    { kind: "working", path: "main.tex", originalPath: "old name.tex", staged: false },
    { kind: "commit", hash: "abc123", path: "dir/é:f.tex", originalPath: null },
  ];

  it.each(targets)("round trips %j", (target) => {
    expect(decodeDiffKey(encodeDiffKey(target))).toEqual(target);
  });

  it("returns null for plain paths and malformed keys", () => {
    expect(decodeDiffKey("src/a.tex")).toBeNull();
    expect(decodeDiffKey("git-diff:%7Bbad")).toBeNull();
    expect(decodeDiffKey("git-diff:" + encodeURIComponent('{"kind":"x"}'))).toBeNull();
    expect(decodeDiffKey("git-diff:" + encodeURIComponent("null"))).toBeNull();
  });

  it("detects diff keys", () => {
    expect(isDiffKey("git-diff:x")).toBe(true);
    expect(isDiffKey("main.tex")).toBe(false);
  });
});
