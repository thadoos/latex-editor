import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { gitGutter, lineMarkers, markedLines, setGitLineChanges } from "./git-gutter";

describe("lineMarkers", () => {
  it("marks added, modified and deleted lines", () => {
    const markers = lineMarkers(
      [
        { kind: "added", startLine: 2, endLine: 3 },
        { kind: "modified", startLine: 5, endLine: 5 },
        { kind: "deleted", startLine: 8, endLine: 8 },
      ],
      10,
    );
    expect([...markers]).toEqual([
      [2, "added"],
      [3, "added"],
      [5, "modified"],
      [8, "deleted"],
    ]);
  });

  it("clamps ranges to the line count", () => {
    const markers = lineMarkers([{ kind: "added", startLine: 3, endLine: 9 }], 4);
    expect([...markers.keys()]).toEqual([3, 4]);
  });

  it("drops ranges entirely beyond the line count", () => {
    expect(lineMarkers([{ kind: "modified", startLine: 6, endLine: 7 }], 4).size).toBe(0);
  });

  it("attaches deleted markers beyond the last line to the last line", () => {
    const markers = lineMarkers([{ kind: "deleted", startLine: 12, endLine: 12 }], 4);
    expect([...markers]).toEqual([[4, "deleted"]]);
  });

  it("lets modified and added lines win over a deleted marker", () => {
    const markers = lineMarkers(
      [
        { kind: "deleted", startLine: 2, endLine: 2 },
        { kind: "modified", startLine: 2, endLine: 2 },
      ],
      3,
    );
    expect([...markers]).toEqual([[2, "modified"]]);
  });

  it("returns nothing for empty input", () => {
    expect(lineMarkers([], 5).size).toBe(0);
  });
});

describe("gitGutter", () => {
  it("applies markers, maps them through edits and replaces them", () => {
    let state = EditorState.create({ doc: "a\nb\nc\n", extensions: [gitGutter()] });
    state = state.update({
      effects: setGitLineChanges.of([{ kind: "added", startLine: 2, endLine: 2 }]),
    }).state;
    expect([...markedLines(state)]).toEqual([[2, "added"]]);
    state = state.update({ changes: { from: 0, insert: "x\n" } }).state;
    expect([...markedLines(state)]).toEqual([[3, "added"]]);
    state = state.update({
      effects: setGitLineChanges.of([{ kind: "modified", startLine: 1, endLine: 1 }]),
    }).state;
    expect([...markedLines(state)]).toEqual([[1, "modified"]]);
    state = state.update({ effects: setGitLineChanges.of([]) }).state;
    expect(markedLines(state).size).toBe(0);
  });
});
