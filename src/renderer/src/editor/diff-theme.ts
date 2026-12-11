import { StreamLanguage, syntaxHighlighting } from "@codemirror/language";
import { stex } from "@codemirror/legacy-modes/mode/stex";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView, lineNumbers } from "@codemirror/view";
import { editorTheme, latexHighlight } from "./latex-extensions";

const tint = (token: string, percent: number): string =>
  `color-mix(in srgb, var(${token}) ${String(percent)}%, transparent)`;

const LINE_ALPHA = 11;
const TEXT_ALPHA = 30;

const diffTheme = EditorView.theme({
  "&": { backgroundColor: "transparent" },
  ".cm-gutters": { backgroundColor: "transparent" },
  ".cm-lineNumbers .cm-gutterElement": { minWidth: "36px", padding: "0 8px 0 6px" },
  "&.cm-merge-a .cm-changedLine, .cm-deletedChunk": {
    backgroundColor: tint("--danger", LINE_ALPHA),
  },
  "&.cm-merge-b .cm-changedLine, .cm-inlineChangedLine": {
    backgroundColor: tint("--success", LINE_ALPHA),
  },
  "&light.cm-merge-a .cm-changedText, &light .cm-deletedChunk .cm-deletedText": {
    background: tint("--danger", TEXT_ALPHA),
    borderRadius: "2px",
  },
  "&light.cm-merge-b .cm-changedText": {
    background: tint("--success", TEXT_ALPHA),
    borderRadius: "2px",
  },
  "&light.cm-merge-b .cm-deletedText": {
    background: tint("--danger", TEXT_ALPHA),
    borderRadius: "2px",
  },
  "&light.cm-merge-a .cm-changedLineGutter, &light .cm-deletedLineGutter": {
    background: "var(--danger)",
  },
  "&light.cm-merge-b .cm-changedLineGutter": { background: "var(--success)" },
  ".cm-changeGutter": { width: "3px", paddingLeft: "0" },
  ".cm-deletedChunk": { paddingLeft: "6px" },
  ".cm-collapsedLines": {
    color: "var(--muted)",
    fontFamily: "var(--font-ui)",
    fontSize: "12px",
    padding: "3px 10px",
  },
  "&light .cm-collapsedLines": { background: "var(--hover)" },
  ".cm-mergeViewEditors": { gap: "1px" },
});

export function diffExtensions(): Extension {
  return [
    lineNumbers(),
    EditorState.readOnly.of(true),
    EditorView.editable.of(false),
    EditorView.lineWrapping,
    StreamLanguage.define(stex),
    syntaxHighlighting(latexHighlight),
    editorTheme,
    diffTheme,
  ];
}
