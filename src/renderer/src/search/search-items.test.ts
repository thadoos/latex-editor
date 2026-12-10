import { describe, expect, it } from "vitest";
import type { TextMatch } from "../../../shared/api";
import { buildGroups } from "./search-items";

const files = Array.from({ length: 120 }, (_, index) => ({
  path: `f${String(index)}.tex`,
  positions: [],
}));
const matches = Array.from({ length: 30 }, (_, index): TextMatch => ({
  path: "a.tex",
  line: index + 1,
  column: 0,
  length: 2,
  preview: "in",
  previewColumn: 0,
}));
const sizes = (groups: ReturnType<typeof buildGroups>) =>
  groups.map((group) => [group.label, group.items.length]);

describe("buildGroups", () => {
  it("shortens each group under All, files first", () => {
    expect(sizes(buildGroups("all", files, matches, "Files"))).toEqual([
      ["Files", 5],
      ["Text", 20],
    ]);
  });

  it("shows one kind per type", () => {
    expect(sizes(buildGroups("files", files, matches, "Files"))).toEqual([["Files", 100]]);
    expect(sizes(buildGroups("text", files, matches, "Files"))).toEqual([["Text", 30]]);
  });

  it("omits empty groups", () => {
    expect(buildGroups("all", [], [], "Files")).toEqual([]);
  });

  it("gives every item a distinct id", () => {
    const ids = buildGroups("all", files, matches, "Files").flatMap((group) =>
      group.items.map((item) => item.id),
    );
    expect(new Set(ids).size).toBe(ids.length);
  });
});
