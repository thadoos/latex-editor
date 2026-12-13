import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { GFM, parser } from "@lezer/markdown";
import { describe, expect, it } from "vitest";
import { createMarkdownState } from "../editor/markdown-extensions";
import { markdownSyntax } from "./lezer-syntax";
import { matchBlockMath, matchInlineMath } from "./math";
import { MATH_CASES } from "./math.fixtures";

const hooks = {
  onStateChanged: () => undefined,
  onDocChanged: () => undefined,
  onContentShift: () => undefined,
  getIndex: () => null,
  syncToPdf: () => undefined,
  path: "notes.md",
  followLink: () => undefined,
  imageUrl: () => Promise.resolve(""),
};

function nodes(state: EditorState): string[] {
  const names: string[] = [];
  ensureSyntaxTree(state, state.doc.length, 1000)?.iterate({
    enter: (node) => {
      names.push(node.name);
    },
  });
  return names;
}

function lezerMath(source: string): { tex: string; display: boolean }[] {
  const found: { tex: string; display: boolean }[] = [];
  parser
    .configure([GFM, ...markdownSyntax])
    .parse(source)
    .iterate({
      enter: (node) => {
        const text = source.slice(node.from, node.to);
        if (node.name === "InlineMath") {
          const match = matchInlineMath(text, 0);
          found.push({ tex: match?.tex ?? "", display: match?.display ?? false });
        }
        if (node.name === "BlockMath") {
          found.push({ tex: matchBlockMath(text.split("\n"), 0)?.tex ?? "", display: true });
        }
      },
    });
  return found;
}

describe("markdown syntax", () => {
  it.each(MATH_CASES)("finds the math in $source", ({ source, math }) => {
    expect(lezerMath(source)).toEqual(math);
  });

  it("reads front matter only at the top", () => {
    const top = createMarkdownState("---\na: 1\n---\n\ntext", hooks, false, false, false);
    const rule = createMarkdownState("text\n\n---\n", hooks, false, false, false);

    expect(nodes(top)).toContain("FrontMatter");
    expect(nodes(rule)).not.toContain("FrontMatter");
  });

  it("works inside the editor and notices a block being closed later", () => {
    const open = createMarkdownState("$$\na\nb\nc\nd", hooks, false, false, false);
    expect(nodes(open)).not.toContain("BlockMath");

    const closed = open.update({ changes: { from: open.doc.length, insert: "\n$$" } }).state;

    expect(nodes(closed)).toContain("BlockMath");
  });
});
