import { closeSearchPanel } from "@codemirror/search";
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  changeEditorQuery,
  countMatches,
  editorFind,
  getAppQuery,
  replaceAllEditorMatches,
  replaceEditorMatch,
  stepEditorFind,
} from "../../find/editor-find";
import { FindBar } from "./FindBar";

export function EditorFindBar() {
  const { panel, focusRequest } = useSyncExternalStore(
    editorFind.subscribe,
    editorFind.getSnapshot,
  );
  if (panel === null) {
    return null;
  }
  const { view, dom } = panel;
  const query = getAppQuery(view.state);

  return createPortal(
    <FindBar
      query={query.search}
      count={countMatches(view.state, query)}
      focusRequest={focusRequest}
      onQueryChange={(search) => {
        changeEditorQuery(view, { search });
      }}
      toggles={[
        {
          label: "Aa",
          title: "Match case",
          active: query.caseSensitive,
          onToggle: () => {
            changeEditorQuery(view, { caseSensitive: !query.caseSensitive });
          },
        },
        {
          label: ".*",
          title: "Regular expression",
          active: query.regexp,
          onToggle: () => {
            changeEditorQuery(view, { regexp: !query.regexp });
          },
        },
        {
          label: "W",
          title: "Whole word",
          active: query.wholeWord,
          onToggle: () => {
            changeEditorQuery(view, { wholeWord: !query.wholeWord });
          },
        },
      ]}
      onNext={() => {
        stepEditorFind(view, false);
      }}
      onPrevious={() => {
        stepEditorFind(view, true);
      }}
      onClose={() => {
        closeSearchPanel(view);
        view.focus();
      }}
      replace={{
        value: query.replace,
        onChange: (replace) => {
          changeEditorQuery(view, { replace });
        },
        onReplace: () => {
          replaceEditorMatch(view);
        },
        onReplaceAll: () => {
          replaceAllEditorMatches(view);
        },
      }}
    />,
    dom,
  );
}
