import { clearSnippet, closeCompletion } from "@codemirror/autocomplete";
import { Compartment, Prec, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { CodeMirror, Vim, vim } from "@replit/codemirror-vim";
import { EDITOR_FONT_FAMILY } from "./font";

export const vimCompartment = new Compartment();

export interface VimCommands {
  readonly write: () => void;
  readonly quit: () => void;
  readonly writeQuit: () => void;
}

export function defineVimCommands({ write, quit, writeQuit }: VimCommands): void {
  Vim.defineEx("write", "w", write);
  Vim.defineEx("quit", "q", quit);
  Vim.defineEx("wq", "wq", writeQuit);
}

export function leavesInsertMode(
  { key, ctrlKey, altKey, metaKey }: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey">,
  { hasSelection, isMac }: { readonly hasSelection: boolean; readonly isMac: boolean },
): boolean {
  if (key === "Escape") {
    return true;
  }
  if (!ctrlKey || altKey || metaKey) {
    return false;
  }
  return key === "[" || (key === "c" && (isMac || !hasSelection));
}

const dismissPopupsOnLeavingInsert = EditorView.domEventHandlers({
  keydown(event, view) {
    const hasSelection = view.state.selection.ranges.some((range) => !range.empty);
    if (leavesInsertMode(event, { hasSelection, isMac: CodeMirror.isMac })) {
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
  ".cm-vim-panel div.cm-vim-message": { color: "var(--danger) !important" },
  "&.cm-focused .cm-fat-cursor": { background: "var(--accent)" },
  "&.cm-focused .cm-fat-cursor:not([style*='color: transparent'])": {
    color: "var(--canvas) !important",
  },
  "&:not(.cm-focused) .cm-vimCursorLayer .cm-fat-cursor": {
    outline: "solid 1px var(--accent)",
  },
});

export function vimExtension(enabled: boolean): Extension {
  return enabled
    ? [Prec.highest(dismissPopupsOnLeavingInsert), Prec.highest(vim({ status: true })), vimTheme]
    : [];
}
