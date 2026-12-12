import { describe, expect, it } from "vitest";
import {
  conflictSummary,
  opensInEditor,
  canCommit,
  countKinds,
  splitPath,
  statusLabel,
  statusLetter,
} from "./change-format";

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

describe("conflicted rows", () => {
  const conflicted = (path: string, code: "UU" | "DD" = "UU") => ({
    path,
    originalPath: null,
    kind: "conflicted" as const,
    conflict: { code, resolution: "markers" as const, markerSize: 7 },
  });

  it("opens conflicted text files in the editor while merging", () => {
    expect(opensInEditor(conflicted("a.tex"), true)).toBe(true);
    expect(opensInEditor(conflicted("a.tex"), false)).toBe(false);
    expect(opensInEditor(conflicted("a.png"), true)).toBe(false);
    expect(opensInEditor(conflicted("a.tex", "DD"), true)).toBe(false);
    expect(opensInEditor({ path: "a.tex", originalPath: null, kind: "modified" }, true)).toBe(
      false,
    );
  });

  it("describes what happened on each machine", () => {
    expect(conflictSummary("UU")).toBe("Changed on both machines");
    expect(conflictSummary("AA")).toBe("Changed on both machines");
    expect(conflictSummary("UD")).toBe("Deleted on one machine");
    expect(conflictSummary("DU")).toBe("Deleted on one machine");
    expect(conflictSummary("DD")).toBe("Renamed on one machine or both");
    expect(conflictSummary("AU")).toBe("Renamed on one machine or both");
  });
});
