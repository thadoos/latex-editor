import { describe, expect, it } from "vitest";
import { canCommit, countKinds, splitPath, statusLabel, statusLetter } from "./change-format";

describe("splitPath", () => {
  it("splits a nested path into basename and directory", () => {
    expect(splitPath("a/b/c.tex")).toEqual({ name: "c.tex", dir: "a/b" });
  });

  it("has an empty directory for a root file", () => {
    expect(splitPath("main.tex")).toEqual({ name: "main.tex", dir: "" });
  });
});

describe("statusLetter", () => {
  it("maps every change kind to its letter", () => {
    expect(statusLetter("modified")).toBe("M");
    expect(statusLetter("added")).toBe("A");
    expect(statusLetter("deleted")).toBe("D");
    expect(statusLetter("renamed")).toBe("R");
    expect(statusLetter("untracked")).toBe("U");
    expect(statusLetter("conflicted")).toBe("C");
    expect(statusLetter("typechange")).toBe("T");
  });

  it("labels kinds for tooltips", () => {
    expect(statusLabel("untracked")).toBe("Untracked");
  });
});

describe("canCommit", () => {
  it("requires staged changes and a non-blank message", () => {
    expect(canCommit({ stagedCount: 1, message: "fix" })).toBe(true);
    expect(canCommit({ stagedCount: 0, message: "fix" })).toBe(false);
    expect(canCommit({ stagedCount: 2, message: "  \n " })).toBe(false);
  });
});

describe("countKinds", () => {
  it("counts kinds in a stable A, M, D order and omits absent kinds", () => {
    const files = [
      { kind: "deleted" },
      { kind: "modified" },
      { kind: "modified" },
      { kind: "added" },
    ] as const;
    expect(countKinds(files)).toEqual([
      { kind: "added", count: 1 },
      { kind: "modified", count: 2 },
      { kind: "deleted", count: 1 },
    ]);
  });

  it("returns nothing for no files", () => {
    expect(countKinds([])).toEqual([]);
  });
});
