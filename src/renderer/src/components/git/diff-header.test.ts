import { describe, expect, it } from "vitest";
import { diffHeader } from "./diff-header";

describe("diffHeader", () => {
  it("labels staged diffs", () => {
    expect(
      diffHeader({ kind: "working", path: "a/b.tex", originalPath: null, staged: true }),
    ).toEqual({ path: "a/b.tex", label: "Staged" });
  });

  it("labels unstaged diffs as the working tree", () => {
    expect(
      diffHeader({ kind: "working", path: "b.tex", originalPath: null, staged: false }),
    ).toEqual({ path: "b.tex", label: "Working tree" });
  });

  it("labels commit diffs with the short hash", () => {
    expect(
      diffHeader({
        kind: "commit",
        hash: "0123456789abcdef",
        path: "b.tex",
        originalPath: null,
      }),
    ).toEqual({ path: "b.tex", label: "0123456" });
  });
});
