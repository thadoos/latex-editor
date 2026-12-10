import { SearchQuery } from "@codemirror/search";
import { EditorSelection, EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { countMatches } from "./editor-find";

const count = (doc: string, search: string, selection: [number, number] = [0, 0], regexp = false) =>
  countMatches(
    EditorState.create({ doc, selection: EditorSelection.single(...selection) }),
    new SearchQuery({ search, regexp }),
  );

describe("countMatches", () => {
  it("reports which match is selected", () => {
    expect(count("ab ab ab", "ab", [3, 5])).toEqual({ current: 2, total: 3, capped: false });
  });

  it("has no current match when the selection is elsewhere", () => {
    expect(count("ab ab", "ab")).toEqual({ current: 0, total: 2, capped: false });
  });

  it("caps long result lists", () => {
    expect(count("a".repeat(1500), "a")).toEqual({ current: 0, total: 999, capped: true });
  });

  it("counts nothing for an invalid pattern", () => {
    expect(count("((", "(", [0, 0], true)).toEqual({ current: 0, total: 0, capped: false });
  });
});
