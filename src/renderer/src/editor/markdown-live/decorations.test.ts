import { ensureSyntaxTree } from "@codemirror/language";
import { openSearchPanel } from "@codemirror/search";
import { EditorSelection, EditorState, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { describe, expect, it } from "vitest";
import { setConflictMode } from "../conflict-view";
import { createMarkdownState } from "../markdown-extensions";
import { blockEntry, liveDecorations } from "./decorations";
import { isLiveActive, toggleTask } from "./index";

const context = {
  path: "notes.md",
  followLink: () => undefined,
  imageUrl: () => Promise.resolve("blob:x"),
  onStateChanged: () => undefined,
  onDocChanged: () => undefined,
  onContentShift: () => undefined,
  getIndex: () => null,
  syncToPdf: () => undefined,
};

function stateAt(doc: string, cursor: number, head = cursor): EditorState {
  const state = createMarkdownState(doc, context, false, false, true).update({
    selection: EditorSelection.range(cursor, head),
  }).state;
  ensureSyntaxTree(state, state.doc.length, 1000);
  return state;
}

function replaced(state: EditorState, active: boolean): string[] {
  const slices: string[] = [];
  const cursor = liveDecorations(state, active).iter();
  while (cursor.value !== null) {
    const spec = cursor.value.spec as { class?: string };
    if (spec.class === undefined && cursor.from < cursor.to) {
      slices.push(state.sliceDoc(cursor.from, cursor.to));
    }
    cursor.next();
  }
  return slices;
}

const hidden = (doc: string, cursor: number, active: boolean) =>
  replaced(stateAt(doc, cursor), active);

describe("live decorations", () => {
  const doc = "# Title\n**bold** and `code`\n[t](u)";

  it("hides markdown marks everywhere when inactive", () => {
    expect(hidden(doc, 0, false)).toEqual(["# ", "**", "**", "`", "`", "[", "](u)"]);
  });

  it("shows the cursor's line as source", () => {
    expect(hidden(doc, 0, true)).toEqual(["**", "**", "`", "`", "[", "](u)"]);
  });

  it("shows every selected line as source", () => {
    expect(replaced(stateAt(doc, 0, 10), true)).toEqual(["[", "](u)"]);
  });

  it("shows a file with conflicts as source", () => {
    const conflicted = "<<<<<<< ours\n**a**\n=======\n**b**\n>>>>>>> theirs\n";
    const state = stateAt(conflicted, 0).update({ effects: setConflictMode.of(7) }).state;

    expect(replaced(state, false)).toEqual([]);
  });

  it("replaces bullets, checkboxes, rules, quotes and images", () => {
    expect(hidden("- a\n- [x] b\n\n---\n\n> q\n\n![i](p.png)", 0, false)).toEqual([
      "-",
      "- ",
      "[x]",
      "---",
      "> ",
      "![i](p.png)",
    ]);
  });

  it("replaces a table until the cursor enters it", () => {
    const table = "intro\n\n|a|\n|-|\n|1|\n\nend";

    expect(hidden(table, 0, true)).toEqual(["|a|\n|-|\n|1|"]);
    expect(hidden(table, table.indexOf("|1|"), true)).toEqual([]);
  });

  it("replaces display math and hides code fences", () => {
    expect(hidden("$$\nx\n$$", 0, false)).toEqual(["$$\nx\n$$"]);
    expect(hidden("```js\nlet a\n```", 0, false)).toEqual(["```js", "```"]);
  });

  it("leaves a table inside a quote as source", () => {
    expect(hidden("> |a|\n> |-|\n> |1|", 0, false)).toEqual(["> ", "> ", "> "]);
  });

  it("keeps going past an unclosed math block", () => {
    expect(hidden("text\n\n$$\nunclosed\n**b**", 0, true)).toEqual(["**", "**"]);
  });

  it("enters a replaced block with the arrow keys", () => {
    const table = "intro\n\n|a|\n|-|\n|1|\n\nend";
    const above = table.indexOf("|a|") - 1;
    const below = table.indexOf("end") - 1;

    expect(blockEntry(stateAt(table, above), above, true)).toBe(table.indexOf("|a|"));
    expect(blockEntry(stateAt(table, below), below, false)).toBe(table.indexOf("|1|"));
    expect(blockEntry(stateAt(table, 0), 0, true)).toBeNull();
  });
});

describe("live activity", () => {
  it("counts an open find bar as focus", () => {
    let state = stateAt("a", 0);
    const view = {
      get state() {
        return state;
      },
      dispatch(spec: TransactionSpec) {
        state = state.update(spec).state;
      },
    };
    expect(isLiveActive(state)).toBe(false);

    openSearchPanel(view as unknown as EditorView);

    expect(isLiveActive(state)).toBe(true);
  });
});

describe("toggleTask", () => {
  it("flips a checkbox unless the file is locked", () => {
    const state = EditorState.create({ doc: "- [ ] a" });
    const locked = EditorState.create({
      doc: "- [ ] a",
      extensions: EditorState.readOnly.of(true),
    });

    expect(state.update(toggleTask(state, 2) ?? {}).state.doc.toString()).toBe("- [x] a");
    expect(toggleTask(locked, 2)).toBeNull();
    expect(toggleTask(state, 0)).toBeNull();
  });
});
