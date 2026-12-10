import {
  findNext,
  findPrevious,
  getSearchQuery,
  openSearchPanel,
  search,
  SearchQuery,
  setSearchQuery,
} from "@codemirror/search";
import { EditorSelection, Prec, type EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap, type Panel } from "@codemirror/view";
import { NO_MATCHES, type FindCount } from "./find-count";

const COUNT_LIMIT = 999;

export function countMatches(state: EditorState, query: SearchQuery): FindCount {
  if (!query.valid) {
    return NO_MATCHES;
  }
  const { from, to } = state.selection.main;
  const cursor = query.getCursor(state);
  let current = 0;
  let total = 0;
  for (let step = cursor.next(); !step.done; step = cursor.next()) {
    if (total === COUNT_LIMIT) {
      return { current, total, capped: true };
    }
    total++;
    if (step.value.from === from && step.value.to === to) {
      current = total;
    }
  }
  return { current, total, capped: false };
}

export interface EditorFindSnapshot {
  readonly panel: { readonly view: EditorView; readonly dom: HTMLElement } | null;
  readonly focusRequest: number;
  readonly revision: number;
}

class EditorFindStore {
  #snapshot: EditorFindSnapshot = { panel: null, focusRequest: 0, revision: 0 };
  readonly #listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  readonly getSnapshot = (): EditorFindSnapshot => this.#snapshot;

  update(patch: Partial<EditorFindSnapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...patch, revision: this.#snapshot.revision + 1 };
    for (const listener of this.#listeners) {
      listener();
    }
  }
}

export const editorFind = new EditorFindStore();

function createFindPanel(view: EditorView): Panel {
  const dom = document.createElement("div");
  dom.className = "find-panel";
  return {
    dom,
    top: true,
    mount: () => {
      editorFind.update({ panel: { view, dom }, focusRequest: 0 });
    },
    update: (update) => {
      const queryChanged = getSearchQuery(update.state) !== getSearchQuery(update.startState);
      if (update.docChanged || update.selectionSet || queryChanged) {
        editorFind.update({});
      }
    },
    destroy: () => {
      if (editorFind.getSnapshot().panel?.dom === dom) {
        editorFind.update({ panel: null });
      }
    },
  };
}

export function openEditorFind(view: EditorView): void {
  openSearchPanel(view);
  editorFind.update({ focusRequest: editorFind.getSnapshot().focusRequest + 1 });
}

export function stepEditorFind(view: EditorView, previous: boolean): void {
  if (!getSearchQuery(view.state).valid) {
    openEditorFind(view);
    return;
  }
  (previous ? findPrevious : findNext)(view);
}

export interface QueryPatch {
  readonly search?: string;
  readonly replace?: string;
  readonly caseSensitive?: boolean;
  readonly regexp?: boolean;
  readonly wholeWord?: boolean;
}

export function changeEditorQuery(view: EditorView, patch: QueryPatch): void {
  const previous = getSearchQuery(view.state);
  const regexp = patch.regexp ?? previous.regexp;
  const query = new SearchQuery({
    search: patch.search ?? previous.search,
    replace: patch.replace ?? previous.replace,
    caseSensitive: patch.caseSensitive ?? previous.caseSensitive,
    wholeWord: patch.wholeWord ?? previous.wholeWord,
    regexp,
    literal: !regexp,
  });
  view.dispatch({ effects: setSearchQuery.of(query) });
  if (patch.replace !== undefined || !query.valid) {
    return;
  }
  const fromSelection = query.getCursor(view.state, view.state.selection.main.from).next();
  const match = fromSelection.done ? query.getCursor(view.state).next() : fromSelection;
  if (!match.done) {
    view.dispatch({
      selection: EditorSelection.range(match.value.from, match.value.to),
      effects: EditorView.scrollIntoView(match.value.from, { y: "nearest", yMargin: 48 }),
    });
  }
}

export function editorFindExtension(): Extension {
  const bind = (run: (view: EditorView) => void) => (view: EditorView) => {
    run(view);
    return true;
  };
  return [
    search({ createPanel: createFindPanel }),
    Prec.high(
      keymap.of([
        { key: "Mod-f", run: bind(openEditorFind) },
        {
          key: "Mod-g",
          run: bind((view) => {
            stepEditorFind(view, false);
          }),
          shift: bind((view) => {
            stepEditorFind(view, true);
          }),
        },
        {
          key: "F3",
          run: bind((view) => {
            stepEditorFind(view, false);
          }),
          shift: bind((view) => {
            stepEditorFind(view, true);
          }),
        },
      ]),
    ),
  ];
}
