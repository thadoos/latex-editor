import { useEffect } from "react";
import { BottomPanel } from "./components/BottomPanel";
import { EditorPane } from "./components/EditorPane";
import { Sidebar } from "./components/Sidebar";
import { TexSetup } from "./components/TexSetup";
import { PreviewPane } from "./components/PreviewPane";
import { Toolbar } from "./components/Toolbar";
import { useWorkspace, useWorkspaceSnapshot } from "./workspace/workspace-context";

export function App() {
  const workspace = useWorkspace();
  const { error } = useWorkspaceSnapshot();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void workspace.saveAllAndCompile();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [workspace]);

  return (
    <div className="app" data-platform={window.latexApp.platform}>
      <Toolbar />
      {error !== null && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              workspace.dismissError();
            }}
          >
            Dismiss
          </button>
        </div>
      )}
      <main className="workspace">
        <Sidebar />
        <EditorPane />
        <PreviewPane />
      </main>
      <BottomPanel />
      <TexSetup />
    </div>
  );
}
