import {
  Compartment,
  type EditorState,
  type Extension,
  type TransactionSpec,
} from "@codemirror/state";
import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";

const themeSlot = new Compartment();
const estimatedTheme = EditorView.theme({});
const measuredTheme = EditorView.theme({});

export function activeTheme(state: EditorState): Extension | undefined {
  return themeSlot.get(state);
}

interface DispatchingView {
  state: EditorState;
  dispatch: (spec: TransactionSpec) => void;
}

export function remeasureOnce(view: DispatchingView): {
  update: (update: Pick<ViewUpdate, "heightChanged" | "docChanged">) => void;
  destroy: () => void;
} {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    update: (update) => {
      if (timer === undefined && update.heightChanged && !update.docChanged) {
        timer = setTimeout(() => {
          const next = activeTheme(view.state) === estimatedTheme ? measuredTheme : estimatedTheme;
          view.dispatch({ effects: themeSlot.reconfigure(next) });
        });
      }
    },
    destroy: () => {
      clearTimeout(timer);
    },
  };
}

export function remeasureExtension(): Extension {
  return [themeSlot.of(estimatedTheme), ViewPlugin.define(remeasureOnce)];
}
