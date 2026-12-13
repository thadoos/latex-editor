import { syntaxTree } from "@codemirror/language";
import { EditorState, type StateCommand } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { canSyncToPdf } from "../workspace/tab-labels";
import { createMarkdownState, type LiveHooks } from "./markdown-extensions";
import { toggleMarkdownBold, toggleMarkdownItalic } from "./text-style";

const hooks: LiveHooks = {
  onStateChanged: () => undefined,
  onDocChanged: () => undefined,
  onContentShift: () => undefined,
  getIndex: () => null,
  syncToPdf: () => undefined,
  path: "notes.md",
  followLink: () => undefined,
  imageUrl: () => Promise.resolve(""),
};

function run(command: StateCommand, doc: string, from: number, to: number): string {
  let state = EditorState.create({ doc, selection: { anchor: from, head: to } });
  command({
    state,
    dispatch: (transaction) => {
      state = transaction.state;
    },
  });
  return state.doc.toString();
}

describe("markdown editor setup", () => {
  it("toggles bold and italic with asterisks", () => {
    expect(run(toggleMarkdownBold, "word", 0, 4)).toBe("**word**");
    expect(run(toggleMarkdownBold, "**word**", 2, 6)).toBe("word");
    expect(run(toggleMarkdownItalic, "word", 0, 4)).toBe("*word*");
    expect(run(toggleMarkdownItalic, "*word*", 0, 6)).toBe("word");
    expect(run(toggleMarkdownItalic, "**word**", 2, 6)).toBe("***word***");
    expect(run(toggleMarkdownItalic, "***word***", 3, 7)).toBe("**word**");
    expect(run(toggleMarkdownBold, "***word***", 3, 7)).toBe("*word*");
  });

  it("parses markdown, not stex", () => {
    const state = createMarkdownState("# Title\n\n50% done", hooks, false, false, false);

    expect(syntaxTree(state).topNode.firstChild?.name).toBe("ATXHeading1");
  });

  it("syncs only LaTeX-side files", () => {
    expect(canSyncToPdf("main.tex")).toBe(true);
    expect(canSyncToPdf("notes.md")).toBe(false);
    expect(canSyncToPdf("out.pdf")).toBe(false);
  });
});
