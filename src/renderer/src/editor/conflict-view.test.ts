import { undo } from "@codemirror/commands";
import { EditorState, type StateCommand } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { describe, expect, it } from "vitest";
import type { BlockChoice } from "../../../shared/conflicts";
import {
  conflictBlocks,
  conflictResolution,
  nextConflict,
  previousConflict,
  setConflictMode,
} from "./conflict-view";
import { createLatexState, type EditorHooks } from "./latex-extensions";

const BLOCK = "<<<<<<< HEAD\nthe old result\n=======\nthe new result\n>>>>>>> other\n";
const ONE = `a\n${BLOCK}b\n`;
const TWO = `a\n${BLOCK}b\n${BLOCK}c\n`;

const HOOKS: EditorHooks = {
  onStateChanged: () => undefined,
  onDocChanged: () => undefined,
  onContentShift: () => undefined,
  getIndex: () => null,
  syncToPdf: () => undefined,
};

function stateFor(text: string, markerSize: number | null = 7): EditorState {
  const state = createLatexState(text, HOOKS, false, false);
  return state.update({ effects: setConflictMode.of(markerSize) }).state;
}

function resolve(state: EditorState, index: number, choice: BlockChoice): EditorState {
  const block = conflictBlocks(state)[index];
  if (block === undefined) throw new Error("no block");
  return state.update(conflictResolution(state, block, choice)).state;
}

function run(state: EditorState, command: StateCommand): EditorState {
  let next = state;
  command({
    state,
    dispatch: (transaction) => {
      next = transaction.state;
    },
  });
  return next;
}

function markedWords(state: EditorState): string[] {
  const words: string[] = [];
  for (const set of state.facet(EditorView.decorations)) {
    if (typeof set === "function") continue;
    set.between(0, state.doc.length, (from, to, value) => {
      const spec = value.spec as { class?: string };
      if (spec.class?.startsWith("cm-conflict-word") === true) {
        words.push(state.sliceDoc(from, to));
      }
    });
  }
  return words;
}

describe("conflict view", () => {
  it("loads with the editor extensions and theme", () => {
    expect(() => createLatexState(ONE, HOOKS, false, false)).not.toThrow();
  });

  it("parses nothing until conflict mode is on", () => {
    expect(conflictBlocks(createLatexState(ONE, HOOKS, false, false))).toEqual([]);
    expect(conflictBlocks(stateFor(ONE))).toHaveLength(1);
    expect(conflictBlocks(stateFor(ONE, null))).toEqual([]);
  });

  it.each([
    ["ours", "a\nthe old result\nb\n"],
    ["theirs", "a\nthe new result\nb\n"],
    ["both", "a\nthe old result\nthe new result\nb\n"],
  ] as const)("resolves a block with %s", (choice, expected) => {
    expect(resolve(stateFor(ONE), 0, choice).doc.toString()).toBe(expected);
  });

  it("keeps the second block intact when the first is resolved", () => {
    const state = resolve(stateFor(TWO), 0, "ours");

    expect(conflictBlocks(state)).toHaveLength(1);
    expect(state.doc.toString()).toBe(`a\nthe old result\nb\n${BLOCK}c\n`);
  });

  it("restores the whole block on undo", () => {
    const state = run(resolve(stateFor(ONE), 0, "theirs"), undo);

    expect(state.doc.toString()).toBe(ONE);
    expect(conflictBlocks(state)).toHaveLength(1);
  });

  it("steps through blocks and wraps around", () => {
    const state = stateFor(TWO);
    const [first, second] = conflictBlocks(state).map((block) => block.from);

    const one = run(state, nextConflict);
    const two = run(one, nextConflict);
    const wrapped = run(two, nextConflict);

    expect([one, two, wrapped].map((each) => each.selection.main.head)).toEqual([
      first,
      second,
      first,
    ]);
    expect(run(wrapped, previousConflict).selection.main.head).toBe(second);
  });

  it("marks only the differing words", () => {
    expect(markedWords(stateFor(ONE))).toEqual(["old", "new"]);
  });

  it("handles a diff3 base section", () => {
    const state = stateFor("<<<<<<< a\nO\n||||||| base\nB\n=======\nT\n>>>>>>> b\n");

    expect(resolve(state, 0, "both").doc.toString()).toBe("O\nT\n");
  });
});
