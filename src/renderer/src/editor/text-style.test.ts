import { EditorSelection, EditorState, type Transaction } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { toggleBold, toggleItalic } from "./text-style";

function run(doc: string, ranges: [number, number?][], readOnly = false, command = toggleBold) {
  const state = EditorState.create({
    doc,
    selection: EditorSelection.create(
      ranges.map(([anchor, head = anchor]) => EditorSelection.range(anchor, head)),
    ),
    extensions: [EditorState.allowMultipleSelections.of(true), EditorState.readOnly.of(readOnly)],
  });
  const transactions: Transaction[] = [];
  const handled = command({ state, dispatch: (tr) => transactions.push(tr) });
  const next = transactions[0]?.state ?? state;
  return {
    handled,
    dispatched: transactions.length,
    doc: next.doc.toString(),
    ranges: next.selection.ranges.map(({ from, to }) => [from, to]),
    selected: next.selection.ranges.map(({ from, to }) => next.sliceDoc(from, to)),
  };
}

describe("toggleBold", () => {
  it("wraps the selection and keeps it selected", () => {
    const result = run("a word here", [[2, 6]]);
    expect(result.handled).toBe(true);
    expect(result.doc).toBe("a \\textbf{word} here");
    expect(result.selected).toEqual(["word"]);
  });

  it("inserts an empty command with the cursor between the braces", () => {
    const result = run("ab", [[1]]);
    expect(result.doc).toBe("a\\textbf{}b");
    expect(result.ranges).toEqual([[9, 9]]);
  });

  it("removes an empty command around the cursor", () => {
    const result = run("a\\textbf{}b", [[9]]);
    expect(result.doc).toBe("ab");
    expect(result.ranges).toEqual([[1, 1]]);
  });

  it("unwraps when the content of the command is selected", () => {
    const result = run("a \\textbf{word} here", [[10, 14]]);
    expect(result.doc).toBe("a word here");
    expect(result.selected).toEqual(["word"]);
  });

  it("unwraps when the whole command is selected", () => {
    const result = run("a \\textbf{word} here", [[2, 15]]);
    expect(result.doc).toBe("a word here");
    expect(result.selected).toEqual(["word"]);
  });

  it("wraps a selection that starts and ends with separate commands", () => {
    const source = "\\textbf{a} and \\textbf{b}";
    const result = run(source, [[0, source.length]]);
    expect(result.doc).toBe(`\\textbf{${source}}`);
    expect(result.selected).toEqual([source]);
  });

  it("unwraps content with nested braces", () => {
    const result = run("\\textbf{a \\emph{b}}", [[8, 18]]);
    expect(result.doc).toBe("a \\emph{b}");
    expect(result.selected).toEqual(["a \\emph{b}"]);
  });

  it("wraps each of multiple selections", () => {
    const result = run("one two", [
      [0, 3],
      [4, 7],
    ]);
    expect(result.doc).toBe("\\textbf{one} \\textbf{two}");
    expect(result.selected).toEqual(["one", "two"]);
  });

  it("does nothing when the state is read-only", () => {
    const result = run("word", [[0, 4]], true);
    expect(result.handled).toBe(false);
    expect(result.dispatched).toBe(0);
  });
});

describe("toggleItalic", () => {
  it("wraps the selection", () => {
    const result = run("a word here", [[2, 6]], false, toggleItalic);
    expect(result.doc).toBe("a \\textit{word} here");
    expect(result.selected).toEqual(["word"]);
  });

  it("unwraps when the content of the command is selected", () => {
    const result = run("a \\textit{word} here", [[10, 14]], false, toggleItalic);
    expect(result.doc).toBe("a word here");
    expect(result.selected).toEqual(["word"]);
  });

  it("wraps a selection inside a bold command", () => {
    const result = run("\\textbf{word}", [[8, 12]], false, toggleItalic);
    expect(result.doc).toBe("\\textbf{\\textit{word}}");
    expect(result.selected).toEqual(["word"]);
  });
});
