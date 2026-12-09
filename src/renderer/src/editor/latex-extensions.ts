import { autocompletion, completionKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import {
  bracketMatching,
  HighlightStyle,
  indentOnInput,
  StreamLanguage,
  syntaxHighlighting,
} from "@codemirror/language";
import { stex } from "@codemirror/legacy-modes/mode/stex";
import { lintGutter } from "@codemirror/lint";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import { Annotation, EditorState, type Extension } from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { latexCompletionSource, type IndexGetter } from "./completions";

export const externalReload = Annotation.define<boolean>();

const latexHighlight = HighlightStyle.define([
  { tag: tags.tagName, color: "#8ab4f8" },
  { tag: tags.keyword, color: "#c58af9" },
  { tag: tags.bracket, color: "#9aa0a6" },
  { tag: tags.atom, color: "#f28b82" },
  { tag: tags.number, color: "#fdd663" },
  { tag: tags.string, color: "#81c995" },
  { tag: tags.comment, color: "#6b6b73", fontStyle: "italic" },
  { tag: tags.variableName, color: "#fcad70" },
]);

const darkTheme = EditorView.theme(
  {
    "&": { height: "100%", backgroundColor: "#161618", color: "#e6e6e8" },
    ".cm-scroller": {
      fontFamily: '"SF Mono", Menlo, Consolas, monospace',
      fontSize: "13px",
      lineHeight: "1.6",
    },
    ".cm-content": { caretColor: "#e6e6e8" },
    ".cm-gutters": { backgroundColor: "#161618", color: "#55555c", border: "none" },
    ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "#1d1d20" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": {
      backgroundColor: "#2f3a4f !important",
    },
    ".cm-matchingBracket": { backgroundColor: "#2f3a4f", outline: "none" },
    ".cm-tooltip": { backgroundColor: "#1f1f23", border: "1px solid #2a2a2e", color: "#e6e6e8" },
    ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
      backgroundColor: "#2f3a4f",
      color: "#e6e6e8",
    },
    ".cm-completionDetail": { color: "#8b8b93", fontStyle: "normal", marginLeft: "8px" },
    ".cm-completionInfo": { maxWidth: "360px" },
    ".cm-diagnostic-error": { borderLeft: "3px solid #f28b82" },
    ".cm-diagnostic-warning": { borderLeft: "3px solid #fdd663" },
  },
  { dark: true },
);

export interface EditorHooks {
  readonly onDocChanged: (state: EditorState) => void;
  readonly getIndex: IndexGetter;
  readonly syncToPdf: () => void;
}

export function latexExtensions({ onDocChanged, getIndex, syncToPdf }: EditorHooks): Extension[] {
  return [
    lineNumbers(),
    lintGutter(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    drawSelection(),
    indentOnInput(),
    bracketMatching(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    EditorView.lineWrapping,
    StreamLanguage.define(stex),
    syntaxHighlighting(latexHighlight),
    darkTheme,
    autocompletion({ override: [latexCompletionSource(getIndex)], activateOnTyping: true }),
    keymap.of([
      {
        key: "Mod-Alt-j",
        preventDefault: true,
        run: () => {
          syncToPdf();
          return true;
        },
      },
      ...completionKeymap,
      ...defaultKeymap,
      ...historyKeymap,
      ...searchKeymap,
      indentWithTab,
    ]),
    EditorView.updateListener.of((update) => {
      if (
        update.docChanged &&
        !update.transactions.some((transaction) => transaction.annotation(externalReload))
      ) {
        onDocChanged(update.state);
      }
    }),
  ];
}

export function createLatexState(text: string, hooks: EditorHooks) {
  return EditorState.create({ doc: text, extensions: latexExtensions(hooks) });
}
