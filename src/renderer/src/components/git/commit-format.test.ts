import { describe, expect, it } from "vitest";
import type { GitChange } from "../../../../shared/git";
import {
  commitButtonLabel,
  commitPanelTitle,
  summariseStaged,
  summaryLine,
  summaryTooLong,
} from "./commit-format";

function change(path: string): GitChange {
  return { path, originalPath: null, kind: "modified" };
}

describe("commitPanelTitle", () => {
  it("uses the singular for one file", () => {
    expect(commitPanelTitle(1)).toBe("Commit 1 staged file");
  });

  it("uses the plural otherwise", () => {
    expect(commitPanelTitle(3)).toBe("Commit 3 staged files");
    expect(commitPanelTitle(0)).toBe("Commit 0 staged files");
  });
});

describe("commitButtonLabel", () => {
  it("includes the staged count when positive", () => {
    expect(commitButtonLabel(3)).toBe("Commit (3)");
    expect(commitButtonLabel(0)).toBe("Commit");
  });
});

describe("summaryTooLong", () => {
  it("only measures the first line", () => {
    expect(summaryLine("  hello \nbody")).toBe("hello");
    expect(summaryTooLong(`${"a".repeat(72)}\n${"b".repeat(200)}`)).toBe(false);
  });

  it("flags a summary over the limit", () => {
    expect(summaryTooLong("a".repeat(73))).toBe(true);
    expect(summaryTooLong("a".repeat(10), 5)).toBe(true);
  });
});

describe("summariseStaged", () => {
  it("shows every file when under the limit", () => {
    const result = summariseStaged([change("b.tex"), change("a.tex")], 6);
    expect(result.shown.map((entry) => entry.path)).toEqual(["a.tex", "b.tex"]);
    expect(result.more).toBe(0);
  });

  it("truncates and counts the remainder", () => {
    const files = ["a", "b", "c", "d", "e", "f", "g", "h"].map((name) => change(`${name}.tex`));
    const result = summariseStaged(files, 6);
    expect(result.shown).toHaveLength(6);
    expect(result.more).toBe(2);
  });

  it("sorts by file name then path", () => {
    const result = summariseStaged([change("z/a.tex"), change("a/b.tex"), change("a/a.tex")], 3);
    expect(result.shown.map((entry) => entry.path)).toEqual(["a/a.tex", "z/a.tex", "a/b.tex"]);
  });
});
