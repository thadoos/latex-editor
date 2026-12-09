import type { ViewMode } from "../../../shared/api";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";
import { Segmented } from "./Segmented";

const VIEW_MODES: readonly { readonly value: ViewMode; readonly label: string }[] = [
  { value: "source", label: "Source" },
  { value: "split", label: "Split" },
  { value: "preview", label: "Preview" },
];

export function Toolbar() {
  const workspace = useWorkspace();
  const { compile, autoCompile, layout } = useWorkspaceSnapshot();

  return (
    <header className="toolbar">
      <div className="toolbar__center">
        <Segmented
          label="Layout"
          value={layout.viewMode}
          options={VIEW_MODES}
          onChange={(viewMode) => {
            workspace.setLayout({ viewMode });
          }}
        />
      </div>
      <div className="toolbar__actions">
        <label className="toggle" title="Compile a second after you stop typing">
          <input
            type="checkbox"
            checked={autoCompile}
            onChange={(event) => {
              workspace.setAutoCompile(event.target.checked);
            }}
          />
          Auto
        </label>
        <button
          type="button"
          className="button button--primary"
          title="Compile now (⌘B)"
          onClick={() => {
            workspace.compileNow();
          }}
        >
          Compile
        </button>
      </div>
      <div
        className={`compile-progress ${compile.status === "compiling" ? "compile-progress--active" : ""}`}
        aria-hidden="true"
      />
    </header>
  );
}
