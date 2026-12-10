import { clearSnippet, closeCompletion } from "@codemirror/autocomplete";
import { Compartment, EditorSelection, Prec, type Extension } from "@codemirror/state";
import { EditorView, ViewPlugin } from "@codemirror/view";
import { CodeMirror, getCM, Vim, vim } from "@replit/codemirror-vim";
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

interface PromptInput {
  readonly value: string;
  readonly selectionStart: number | null;
  readonly selectionEnd: number | null;
  readonly setRangeText: (
    replacement: string,
    start: number,
    end: number,
    selectionMode: SelectionMode,
  ) => void;
}

const LAST_WORD = /(?:[\p{L}\p{N}_]+|[^\p{L}\p{N}_\s]+)?\s*$/u;

export function deleteWordInPrompt(
  event: Pick<
    KeyboardEvent,
    "key" | "ctrlKey" | "altKey" | "metaKey" | "shiftKey" | "preventDefault"
  >,
  input: PromptInput,
): void {
  const { key, ctrlKey, altKey, metaKey, shiftKey } = event;
  if (key.toLowerCase() !== "w" || !ctrlKey || altKey || metaKey || shiftKey) {
    return;
  }
  event.preventDefault();
  const end = input.selectionEnd ?? input.value.length;
  const start = input.selectionStart ?? end;
  const from = start === end ? input.value.slice(0, start).search(LAST_WORD) : start;
  input.setRangeText("", from, end, "end");
}

const deleteWordsInVimPrompt = ViewPlugin.define((view) => {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement && event.target.closest(".cm-vim-panel")) {
      deleteWordInPrompt(event, event.target);
    }
  };
  view.dom.addEventListener("keydown", onKeyDown, true);
  return {
    destroy() {
      view.dom.removeEventListener("keydown", onKeyDown, true);
    },
  };
});

export function detachVimBookmarks(adapter: CodeMirror): void {
  for (const bookmark of Object.values(adapter.marks)) {
    bookmark.offset = null;
  }
}

const detachBookmarksOnDestroy = ViewPlugin.define((view) => {
  const adapter = getCM(view);
  return {
    destroy() {
      if (adapter !== null) {
        detachVimBookmarks(adapter);
      }
    },
  };
});

export function vimCursorSelection(selection: EditorSelection): EditorSelection {
  const { anchor, head } = selection.main;
  return EditorSelection.single(head > anchor ? head - 1 : head);
}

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
    ? [
        Prec.highest(dismissPopupsOnLeavingInsert),
        Prec.highest(vim({ status: true })),
        Prec.highest(detachBookmarksOnDestroy),
        deleteWordsInVimPrompt,
        vimTheme,
      ]
    : [];
}
