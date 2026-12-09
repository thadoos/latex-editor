import { EditorView } from "@codemirror/view";
import { useEffect, useRef } from "react";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";

function fileName(path: string): string {
  return path.split("/").pop() ?? path;
}

export function EditorPane() {
  const workspace = useWorkspace();
  const { openPaths, activePath, dirtyPaths } = useWorkspaceSnapshot();
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    const view = new EditorView({ parent: host });
    workspace.attachView(view);
    return () => {
      workspace.attachView(null);
      view.destroy();
    };
  }, [workspace]);

  return (
    <section className="editor-pane">
      <div className="tabs" role="tablist">
        {openPaths.map((path) => (
          <div
            key={path}
            role="tab"
            aria-selected={path === activePath}
            className={`tab ${path === activePath ? "tab--active" : ""}`}
            title={path}
          >
            <button
              type="button"
              className="tab__label"
              onClick={() => void workspace.openFile(path)}
            >
              {fileName(path)}
              {dirtyPaths.has(path) && <span className="tab__dirty" aria-label="unsaved" />}
            </button>
            <button
              type="button"
              className="tab__close"
              aria-label={`Close ${fileName(path)}`}
              onClick={() => void workspace.closeFile(path)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <div className="editor-host" ref={hostRef} hidden={activePath === null} />
      {activePath === null && <div className="pane-empty">Select a file to edit.</div>}
    </section>
  );
}
