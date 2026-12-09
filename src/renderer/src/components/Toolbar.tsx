import type { CompileState, ViewMode } from "../../../shared/api";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";
import { Segmented } from "./Segmented";

const STATUS_LABELS: Record<CompileState["status"], string> = {
  idle: "Not compiled yet",
  compiling: "Compiling",
  success: "Compiled",
  warnings: "Compiled with warnings",
  failed: "Compile failed",
};

const VIEW_MODES: readonly { readonly value: ViewMode; readonly label: string }[] = [
  { value: "source", label: "Source" },
  { value: "split", label: "Split" },
  { value: "preview", label: "Preview" },
];

function statusDetail(compile: CompileState): string | null {
  if (compile.status === "compiling") {
    return compile.message;
  }
  if (compile.status === "failed") {
    return compile.message;
  }
  if (compile.durationMs !== null && compile.status !== "idle") {
    return `${(compile.durationMs / 1000).toFixed(1)}s`;
  }
  return null;
}

export function Toolbar() {
  const workspace = useWorkspace();
  const { project, compile, autoCompile, layout } = useWorkspaceSnapshot();
  const detail = project === null ? null : statusDetail(compile);

  return (
    <header className="toolbar">
      <div className="toolbar__title">
        <span className="toolbar__project">{project?.name ?? "LaTeX Editor"}</span>
        {project !== null && (
          <span className="toolbar__status" title={compile.message ?? undefined} aria-live="polite">
            <span className={`status-dot status-dot--${compile.status}`} />
            {STATUS_LABELS[compile.status]}
            {detail !== null && <span className="toolbar__detail">{detail}</span>}
          </span>
        )}
      </div>
      {project !== null && (
        <>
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
        </>
      )}
      <div
        className={`compile-progress ${compile.status === "compiling" ? "compile-progress--active" : ""}`}
        aria-hidden="true"
      />
    </header>
  );
}
