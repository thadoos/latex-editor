import type { Input, PartialParse } from "@lezer/common";
import type { BlockContext, Line, MarkdownConfig } from "@lezer/markdown";
import { frontMatterEnd } from "./front-matter";
import { matchBlockMath, matchInlineMath } from "./math";

const DOLLAR = "$".charCodeAt(0);

const inputs = new WeakMap<PartialParse, Input>();

function linesAhead(cx: BlockContext): string[] {
  const input = inputs.get(cx);
  return input === undefined ? [] : input.read(cx.lineStart, input.length).split("\n");
}

function blockMathAhead(cx: BlockContext, line: Line) {
  if (cx.depth !== 1 || !line.text.startsWith("$$", line.pos)) {
    return null;
  }
  return matchBlockMath(linesAhead(cx), 0);
}

function consume(cx: BlockContext, line: Line, name: string, lines: number): void {
  const from = cx.lineStart + line.pos;
  for (let index = 0; index < lines; index += 1) {
    cx.nextLine();
  }
  const to = cx.lineStart + line.text.length;
  cx.nextLine();
  cx.addElement(cx.elt(name, from, to));
}

const frontMatter: MarkdownConfig = {
  defineNodes: [{ name: "FrontMatter", block: true }],
  parseBlock: [
    {
      name: "FrontMatter",
      before: "HorizontalRule",
      parse: (cx, line) => {
        const end = cx.lineStart === 0 && cx.depth === 1 ? frontMatterEnd(linesAhead(cx)) : null;
        if (end === null) {
          return false;
        }
        consume(cx, line, "FrontMatter", end);
        return true;
      },
    },
  ],
};

const math: MarkdownConfig = {
  defineNodes: [{ name: "BlockMath", block: true }, "InlineMath"],
  parseBlock: [
    {
      name: "BlockMath",
      before: "FencedCode",
      parse: (cx, line) => {
        const match = blockMathAhead(cx, line);
        if (match === null) {
          return false;
        }
        consume(cx, line, "BlockMath", match.endLine);
        return true;
      },
      endLeaf: (cx, line) => blockMathAhead(cx, line) !== null,
    },
  ],
  parseInline: [
    {
      name: "InlineMath",
      after: "InlineCode",
      parse: (cx, next, pos) => {
        if (next !== DOLLAR) {
          return -1;
        }
        const match = matchInlineMath(cx.slice(cx.offset, cx.end), pos - cx.offset);
        return match === null
          ? -1
          : cx.addElement(cx.elt("InlineMath", pos, cx.offset + match.end));
      },
    },
  ],
  wrap: (inner, input) => {
    inputs.set(inner, input);
    return inner;
  },
};

export const markdownSyntax: MarkdownConfig[] = [frontMatter, math];
