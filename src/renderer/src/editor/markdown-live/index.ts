import { syntaxTree } from "@codemirror/language";
import { searchPanelOpen } from "@codemirror/search";
import {
  Compartment,
  Prec,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
} from "@codemirror/state";
import { EditorView, keymap, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { getCM } from "@replit/codemirror-vim";
import { liveContext } from "./context";
import { blockEntry, liveLayout, type LiveLayout } from "./decorations";
import { liveTheme } from "./theme";
import { lineBeforeSkip } from "./vim-lines";

export { toggleTask } from "./toggle-task";

export const markdownModeCompartment = new Compartment();

const setFocused = StateEffect.define<boolean>();

const focusedField = StateField.define<boolean>({
  create: () => false,
  update: (value, transaction) =>
    transaction.effects.reduce(
      (current, effect) => (effect.is(setFocused) ? effect.value : current),
      value,
    ),
});

export function isLiveActive(state: EditorState): boolean {
  return state.field(focusedField, false) === true || searchPanelOpen(state);
}

const layoutField = StateField.define<LiveLayout>({
  create: (state) => liveLayout(state, isLiveActive(state)),
  update(value, transaction) {
    const { startState, state } = transaction;
    const changed =
      transaction.docChanged ||
      transaction.selection !== undefined ||
      transaction.effects.length > 0 ||
      isLiveActive(startState) !== isLiveActive(state) ||
      syntaxTree(startState) !== syntaxTree(state);
    return changed ? liveLayout(state, isLiveActive(state)) : value;
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});

const focusTracker = ViewPlugin.fromClass(
  class {
    constructor(view: EditorView) {
      this.sync(view);
    }

    update({ view }: ViewUpdate) {
      this.sync(view);
    }

    sync(view: EditorView) {
      if (view.state.field(focusedField) === view.hasFocus) {
        return;
      }
      queueMicrotask(() => {
        if (view.dom.isConnected && view.state.field(focusedField, false) !== undefined) {
          view.dispatch({ effects: setFocused.of(view.hasFocus) });
        }
      });
    }
  },
);

function moveIntoBlock(forward: boolean) {
  return (view: EditorView): boolean => {
    const { main } = view.state.selection;
    const moved = view.moveVertically(main, forward);
    const { doc } = view.state;
    if (doc.lineAt(moved.head).number === doc.lineAt(main.head).number) {
      return false;
    }
    const position = blockEntry(view.state, main.head, forward);
    if (position === null) {
      return false;
    }
    view.dispatch({ selection: { anchor: position }, scrollIntoView: true });
    return true;
  };
}

const patchedAdapters = new WeakSet();

function keepVimOutOfSkips(view: EditorView): void {
  const adapter = getCM(view);
  if (adapter === null || patchedAdapters.has(adapter)) {
    return;
  }
  patchedAdapters.add(adapter);
  const findPosV = adapter.findPosV.bind(adapter);
  adapter.findPosV = (start, amount, unit, goalColumn) => {
    const found = findPosV(start, amount, unit, goalColumn);
    const blocks = view.state.field(layoutField, false)?.blocks ?? [];
    const line =
      unit === "line"
        ? lineBeforeSkip(view.state.doc, blocks, start.line, found.line, amount)
        : null;
    return line === null ? found : Object.assign(found, { line });
  };
}

const vimTracker = ViewPlugin.fromClass(
  class {
    constructor(view: EditorView) {
      keepVimOutOfSkips(view);
    }

    update({ view }: ViewUpdate) {
      keepVimOutOfSkips(view);
    }
  },
);

const followClickedLink = EditorView.domEventHandlers({
  mousedown(event, view) {
    const link = (event.target as Element).closest("[data-href]");
    if (link === null || !(event.metaKey || event.ctrlKey)) {
      return false;
    }
    event.preventDefault();
    view.state.facet(liveContext)?.followLink(link.getAttribute("data-href") ?? "");
    return true;
  },
});

export function markdownLive(): Extension {
  return [
    focusedField,
    layoutField,
    focusTracker,
    vimTracker,
    followClickedLink,
    Prec.high(
      keymap.of([
        { key: "ArrowDown", run: moveIntoBlock(true) },
        { key: "ArrowUp", run: moveIntoBlock(false) },
      ]),
    ),
    liveTheme,
  ];
}
