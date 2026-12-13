import type { Extension, Range, Text } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import { commentStart } from "../../../shared/latex-comment";
import { tint } from "./conflict-view";

const TODO_COMMENT = /^%+\s*(?:TODO|FIXME)\b/;

const todoMark = Decoration.mark({ class: "cm-todo" });

export function todoDecorations(
  doc: Text,
  visibleRanges: readonly { from: number; to: number }[],
): DecorationSet {
  const marks: Range<Decoration>[] = [];
  let scannedTo = -1;
  for (const { from, to } of visibleRanges) {
    for (let position = Math.max(from, scannedTo + 1); position <= to; position = scannedTo + 1) {
      const line = doc.lineAt(position);
      const start = commentStart(line.text);
      if (start !== null && TODO_COMMENT.test(line.text.slice(start))) {
        marks.push(todoMark.range(line.from + start, line.to));
      }
      scannedTo = line.to;
    }
  }
  return Decoration.set(marks);
}

const todoPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = todoDecorations(view.state.doc, view.visibleRanges);
    }

    update({ docChanged, viewportChanged, view }: ViewUpdate) {
      if (docChanged || viewportChanged) {
        this.decorations = todoDecorations(view.state.doc, view.visibleRanges);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

const todoTheme = EditorView.theme({
  ".cm-todo": { backgroundColor: tint("--warning", 18), borderRadius: "2px" },
  ".cm-todo, .cm-todo *": { color: "var(--warning)" },
});

export function todoHighlight(): Extension {
  return [todoPlugin, todoTheme];
}
