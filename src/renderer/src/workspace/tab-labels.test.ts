import { describe, expect, it } from "vitest";
import { encodeDiffKey } from "../../../shared/git";
import { diffTabLabel, usesTextEditor } from "./tab-labels";

describe("diffTabLabel", () => {
  it("shows basename with (diff)", () => {
    const key = encodeDiffKey({
      kind: "commit",
      hash: "abc1234",
      path: "chapters/intro.tex",
      originalPath: null,
    });
    expect(diffTabLabel(key)).toBe("intro.tex (diff)");
  });

  it("falls back to the raw key for malformed keys", () => {
    expect(diffTabLabel("git-diff:%zz")).toBe("git-diff:%zz");
  });
});

describe("usesTextEditor", () => {
  it("is false for pdf and diff tabs", () => {
    expect(usesTextEditor("main.tex")).toBe(true);
    expect(usesTextEditor("figure.pdf")).toBe(false);
    expect(
      usesTextEditor(
        encodeDiffKey({ kind: "working", path: "a.tex", originalPath: null, staged: true }),
      ),
    ).toBe(false);
  });
});
