import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import type { EditorState, Range } from "@codemirror/state";
import { Decoration, type DecorationSet, type WidgetType } from "@codemirror/view";
import type { SyntaxNode, SyntaxNodeRef } from "@lezer/common";
import { matchInlineMath } from "../../markdown/math";
import { renderMarkdown } from "../../markdown/render";
import { conflictBlocks } from "../conflict-view";
import { isRevealed, revealedLines, type LineRange } from "./reveal";
import {
  BlockWidget,
  BulletWidget,
  CheckboxWidget,
  ImageWidget,
  MathWidget,
  RuleWidget,
} from "./widgets";

const PARSE_BUDGET_MS = 100;

export interface LiveLayout {
  readonly decorations: DecorationSet;
  readonly blocks: readonly LineRange[];
}

const MARKS: Readonly<Record<string, readonly [string, string]>> = {
  StrongEmphasis: ["cm-md-strong", "EmphasisMark"],
  Emphasis: ["cm-md-em", "EmphasisMark"],
  Strikethrough: ["cm-md-strike", "StrikethroughMark"],
  InlineCode: ["cm-md-code", "CodeMark"],
};

class LayoutBuilder {
  readonly ranges: Range<Decoration>[] = [];
  readonly blocks: LineRange[] = [];

  constructor(
    private readonly state: EditorState,
    private readonly revealed: readonly LineRange[],
  ) {}

  hidden(from: number, to: number): boolean {
    const { doc } = this.state;
    return !isRevealed(this.revealed, doc.lineAt(from).from, doc.lineAt(to).to);
  }

  hide(from: number, to: number): void {
    if (from < to && this.hidden(from, to)) {
      this.ranges.push(Decoration.replace({}).range(from, to));
    }
  }

  hideWithSpace(from: number, to: number): void {
    this.hide(from, this.state.sliceDoc(to, to + 1) === " " ? to + 1 : to);
  }

  widget(from: number, to: number, widget: WidgetType): void {
    const { doc } = this.state;
    if (this.hidden(from, to) && doc.lineAt(from).number === doc.lineAt(to).number) {
      this.ranges.push(Decoration.replace({ widget }).range(from, to));
    }
  }

  mark(from: number, to: number, className: string, href?: string): void {
    if (from < to) {
      const attributes = href === undefined ? {} : { attributes: { "data-href": href } };
      this.ranges.push(Decoration.mark({ class: className, ...attributes }).range(from, to));
    }
  }

  lines(from: number, to: number, className: string): void {
    const { doc } = this.state;
    const last = doc.lineAt(to).number;
    for (let number = doc.lineAt(from).number; number <= last; number += 1) {
      this.ranges.push(Decoration.line({ class: className }).range(doc.line(number).from));
    }
  }

  block(node: SyntaxNodeRef, html: (source: string) => string): void {
    const { doc } = this.state;
    const from = doc.lineAt(node.from).from;
    const to = doc.lineAt(node.to).to;
    if (this.hidden(from, to)) {
      const widget = new BlockWidget(html(doc.sliceString(from, to)));
      this.ranges.push(Decoration.replace({ widget, block: true }).range(from, to));
      this.blocks.push({ from, to });
    }
  }

  visit(node: SyntaxNodeRef): boolean {
    const { name, from, to } = node;
    const heading = /^(?:ATX|Setext)Heading(\d)$/.exec(name);
    const marks = MARKS[name];
    if (heading !== null) {
      this.lines(from, to, `cm-md-h${heading[1] ?? "1"}`);
    } else if (marks !== undefined) {
      const [className, markName] = marks;
      this.mark(from, to, className);
      for (const child of node.node.getChildren(markName)) {
        this.hide(child.from, child.to);
      }
    } else if (name === "HeaderMark") {
      this.hideWithSpace(from, to);
    } else if (name === "QuoteMark") {
      this.hideWithSpace(from, to);
    } else if (name === "Escape") {
      this.hide(from, from + 1);
    } else if (name === "Blockquote") {
      this.lines(from, to, "cm-md-quote");
    } else if (name === "HorizontalRule") {
      this.widget(from, to, new RuleWidget());
    } else if (name === "ListMark") {
      this.listMark(node.node);
    } else if (name === "TaskMarker") {
      const checked = this.state.sliceDoc(from + 1, from + 2) !== " ";
      this.widget(from, to, new CheckboxWidget(checked));
    } else if (name === "Link" || name === "Autolink") {
      this.link(node.node);
    } else if (name === "URL" && node.node.parent?.name !== "Link") {
      this.mark(from, to, "cm-md-link", this.state.sliceDoc(from, to));
    } else if (name === "Image") {
      this.image(node.node);
      return false;
    } else if (name === "InlineMath") {
      const match = matchInlineMath(this.state.sliceDoc(from, to), 0);
      if (match !== null) {
        this.widget(from, to, new MathWidget(match.tex, match.display));
      }
      return false;
    } else if (name === "BlockMath") {
      this.block(node, renderMarkdown);
      return false;
    } else if (name === "Table" && node.node.parent?.name === "Document") {
      this.block(node, renderMarkdown);
      return false;
    } else if (name === "FencedCode") {
      this.fence(node.node);
      return false;
    } else if (name === "FrontMatter") {
      this.lines(from, to, "cm-md-front-matter");
      return false;
    }
    return true;
  }

  listMark(node: SyntaxNode): void {
    if (node.parent?.parent?.name !== "BulletList") {
      return;
    }
    if (node.parent.getChild("Task") === null) {
      this.widget(node.from, node.to, new BulletWidget());
    } else {
      this.hideWithSpace(node.from, node.to);
    }
  }

  link(node: SyntaxNode): void {
    const marks = node.getChildren("LinkMark");
    const url = node.getChild("URL");
    const [open, close] = marks;
    if (url === null || open === undefined || close === undefined) {
      return;
    }
    const href = this.state.sliceDoc(url.from, url.to).replace(/^<|>$/g, "");
    const autolink = node.name === "Autolink";
    this.hide(open.from, open.to);
    this.mark(open.to, autolink ? url.to : close.from, "cm-md-link", href);
    this.hide(close.from, autolink ? close.to : node.to);
  }

  image(node: SyntaxNode): void {
    const url = node.getChild("URL");
    const [open, close] = node.getChildren("LinkMark");
    if (url === null || open === undefined || close === undefined) {
      return;
    }
    const source = this.state.sliceDoc(url.from, url.to).replace(/^<|>$/g, "");
    const alt = this.state.sliceDoc(open.to, close.from);
    this.widget(node.from, node.to, new ImageWidget(source, alt));
  }

  fence(node: SyntaxNode): void {
    this.lines(node.from, node.to, "cm-md-fence");
    if (!this.hidden(node.from, node.to)) {
      return;
    }
    const { doc } = this.state;
    const [open, close] = node.getChildren("CodeMark");
    if (open !== undefined) {
      this.ranges.push(Decoration.replace({}).range(open.from, doc.lineAt(open.from).to));
    }
    if (close !== undefined) {
      this.ranges.push(Decoration.replace({}).range(close.from, close.to));
    }
  }
}

export function liveLayout(state: EditorState, active: boolean): LiveLayout {
  if (conflictBlocks(state).length > 0) {
    return { decorations: Decoration.none, blocks: [] };
  }
  const builder = new LayoutBuilder(state, revealedLines(state, active));
  const tree = ensureSyntaxTree(state, state.doc.length, PARSE_BUDGET_MS) ?? syntaxTree(state);
  tree.iterate({ enter: (node) => builder.visit(node) });
  return { decorations: Decoration.set(builder.ranges, true), blocks: builder.blocks };
}

export function liveDecorations(state: EditorState, active: boolean): DecorationSet {
  return liveLayout(state, active).decorations;
}

export function blockEntry(state: EditorState, head: number, forward: boolean): number | null {
  const { doc } = state;
  const number = doc.lineAt(head).number + (forward ? 1 : -1);
  if (number < 1 || number > doc.lines) {
    return null;
  }
  const line = doc.line(number);
  const block = liveLayout(state, true).blocks.find((candidate) =>
    forward ? candidate.from === line.from : candidate.to === line.to,
  );
  if (block === undefined) {
    return null;
  }
  return forward ? block.from : line.from;
}
