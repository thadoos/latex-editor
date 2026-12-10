import { clearSnippet, closeCompletion } from "@codemirror/autocomplete";
import { Compartment, Prec, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { vim } from "@replit/codemirror-vim";
import { EDITOR_FONT_FAMILY } from "./font";

export const vimCompartment = new Compartment();

const dismissPopupsOnEscape = EditorView.domEventHandlers({
  keydown(event, view) {
    if (event.key === "Escape") {
      closeCompletion(view);
      clearSnippet(view);
    }
    return false;
  },
});

const vimTheme = EditorView.theme({
  ".cm-vim-panel": { fontFamily: EDITOR_FONT_FAMILY, padding: "2px 8px" },
  ".cm-vim-panel span": { fontFamily: "inherit !important" },
  ".cm-vim-panel input": { color: "var(--text)", fontFamily: "inherit" },
  "&.cm-focused .cm-fat-cursor": {
    background: "var(--accent)",
    color: "var(--canvas) !important",
  },
  "&:not(.cm-focused) .cm-vimCursorLayer .cm-fat-cursor": {
    outline: "solid 1px var(--accent)",
  },
});

export function vimExtension(enabled: boolean): Extension {
  return enabled
    ? [Prec.highest(dismissPopupsOnEscape), Prec.highest(vim({ status: true })), vimTheme]
    : [];
}
