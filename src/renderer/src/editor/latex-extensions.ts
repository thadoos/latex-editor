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
import {
  Annotation,
  Compartment,
  EditorState,
  type Extension,
  type StateCommand,
} from "@codemirror/state";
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
import { editorFindExtension } from "../find/editor-find";
import { latexCompletionSource, type IndexGetter } from "./completions";
import { conflictExtension, nextConflict, previousConflict } from "./conflict-view";
import { EDITOR_FONT_FAMILY } from "./font";
import { gitGutter } from "./git-gutter";
import { toggleBold, toggleItalic } from "./text-style";
import { todoHighlight } from "./todo-highlight";
import { vimCompartment, vimExtension } from "./vim";

export const externalReload = Annotation.define<boolean>();

export const lockCompartment = new Compartment();

export function lockExtension(locked: boolean): Extension {
  return locked
    ? [
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
        EditorState.changeFilter.of((tr) => tr.annotation(externalReload) === true),
      ]
    : [];
}

export const latexHighlight = HighlightStyle.define([
  { tag: tags.tagName, color: "var(--syn-command)" },
  { tag: tags.keyword, color: "var(--syn-keyword)" },
  { tag: tags.bracket, color: "var(--syn-bracket)" },
  { tag: tags.atom, color: "var(--syn-atom)" },
  { tag: tags.number, color: "var(--syn-number)" },
  { tag: tags.string, color: "var(--syn-string)" },
  { tag: tags.comment, color: "var(--syn-comment)", fontStyle: "italic" },
  { tag: tags.variableName, color: "var(--syn-variable)" },
]);

export const editorTheme = EditorView.theme({
  "&": { height: "100%", backgroundColor: "var(--canvas)", color: "var(--text)" },
  ".cm-scroller": {
    fontFamily: EDITOR_FONT_FAMILY,
    fontSize: "var(--editor-font-size, 13px)",
    lineHeight: "1.6",
  },
  ".cm-content": { caretColor: "var(--accent)" },
  ".cm-gutters": { backgroundColor: "var(--canvas)", color: "var(--faint)", border: "none" },
  ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "var(--active-line)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": {
    backgroundColor: "var(--selection) !important",
  },
  ".cm-matchingBracket": { backgroundColor: "var(--selection)", outline: "none" },
  ".cm-tooltip": {
    backgroundColor: "var(--popover)",
    border: "1px solid var(--hairline)",
    borderRadius: "8px",
    color: "var(--text)",
    boxShadow: "var(--shadow-popover)",
    overflow: "hidden",
  },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--selected)",
    color: "var(--text)",
  },
  ".cm-completionDetail": { color: "var(--muted)", fontStyle: "normal", marginLeft: "8px" },
  ".cm-completionInfo": { maxWidth: "360px" },
  ".cm-diagnostic-error": { borderLeft: "3px solid var(--danger)" },
  ".cm-diagnostic-warning": { borderLeft: "3px solid var(--warning)" },
  ".cm-panels": { backgroundColor: "var(--chrome)", color: "var(--text)" },
  ".cm-panels-bottom": { borderTop: "1px solid var(--hairline)" },
  ".cm-textfield": {
    backgroundColor: "var(--canvas)",
    border: "1px solid var(--hairline)",
    borderRadius: "5px",
    color: "var(--text)",
  },
  ".cm-button": {
    backgroundImage: "none",
    backgroundColor: "var(--control)",
    border: "1px solid var(--hairline)",
    borderRadius: "5px",
    color: "var(--text)",
  },
  ".cm-searchMatch": { backgroundColor: "var(--search-match)" },
  ".cm-searchMatch-selected": { backgroundColor: "var(--selection)" },
  ".cm-lintRange-error": {
    backgroundImage: "none",
    textDecoration: "underline wavy var(--danger)",
  },
  ".cm-lintRange-warning": {
    backgroundImage: "none",
    textDecoration: "underline wavy var(--warning)",
  },
});

export interface EditorHooks {
  readonly onStateChanged: (state: EditorState) => void;
  readonly onDocChanged: (state: EditorState) => void;
  readonly onContentShift: () => void;
  readonly getIndex: IndexGetter;
  readonly syncToPdf: () => void;
}

export interface LanguageProfile {
  readonly language: Extension;
  readonly extras: Extension;
  readonly bold: StateCommand;
  readonly italic: StateCommand;
}

export function editorExtensions(
  { onStateChanged, onDocChanged, onContentShift }: EditorHooks,
  vimMode: boolean,
  locked: boolean,
  profile: LanguageProfile,
): Extension[] {
  return [
    lockCompartment.of(lockExtension(locked)),
    vimCompartment.of(vimExtension(vimMode)),
    lineNumbers(),
    gitGutter(),
    lintGutter(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    drawSelection(),
    indentOnInput(),
    bracketMatching(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    editorFindExtension(),
    EditorView.lineWrapping,
    profile.language,
    editorTheme,
    conflictExtension(),
    profile.extras,
    keymap.of([
      { key: "F8", preventDefault: true, run: nextConflict },
      { key: "Shift-F8", preventDefault: true, run: previousConflict },
      { key: "Mod-b", preventDefault: true, run: profile.bold },
      { key: "Mod-i", preventDefault: true, run: profile.italic },
      ...completionKeymap,
      ...defaultKeymap,
      ...historyKeymap,
      ...searchKeymap,
      indentWithTab,
    ]),
    EditorView.updateListener.of((update) => {
      onStateChanged(update.state);
      if (update.docChanged) {
        onContentShift();
      }
      if (
        update.docChanged &&
        !update.transactions.some((transaction) => transaction.annotation(externalReload))
      ) {
        onDocChanged(update.state);
      }
    }),
  ];
}

function latexProfile({ getIndex, syncToPdf }: EditorHooks): LanguageProfile {
  return {
    language: [StreamLanguage.define(stex), syntaxHighlighting(latexHighlight)],
    extras: [
      todoHighlight(),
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
      ]),
    ],
    bold: toggleBold,
    italic: toggleItalic,
  };
}

export function createLatexState(
  text: string,
  hooks: EditorHooks,
  vimMode: boolean,
  locked: boolean,
) {
  return EditorState.create({
    doc: text,
    extensions: editorExtensions(hooks, vimMode, locked, latexProfile(hooks)),
  });
}
