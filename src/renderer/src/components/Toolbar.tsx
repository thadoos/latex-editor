import type { CompileState } from "../../../shared/api";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";

const STATUS_LABELS: Record<CompileState["status"], string> = {
  idle: "Idle",
  compiling: "Compiling",
  success: "Compiled",
  warnings: "Compiled with warnings",
  failed: "Failed",
};

function statusDetail(compile: CompileState): string | null {
  if (compile.status === "failed") {
    return compile.message;
  }
  if (
    (compile.status === "success" || compile.status === "warnings") &&
    compile.durationMs !== null
  ) {
    return `${compile.rootFile ?? ""} in ${(compile.durationMs / 1000).toFixed(1)}s`;
  }
  return null;
}

export function Toolbar() {
  const workspace = useWorkspace();
  const { project, compile, autoCompile } = useWorkspaceSnapshot();
  const detail = statusDetail(compile);

  return (
    <header className="toolbar">
      <button type="button" className="text-button" onClick={() => void workspace.openProject()}>
        Open Folder
      </button>
      <span className="toolbar__project">{project?.name ?? "No project"}</span>
      <div className="toolbar__spacer" />
      {project !== null && (
        <>
          <div className="toolbar__status" title={compile.message ?? undefined}>
            <span className={`status-dot status-dot--${compile.status}`} />
            <span>{STATUS_LABELS[compile.status]}</span>
            {detail !== null && <span className="toolbar__detail">{detail}</span>}
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              checked={autoCompile}
              onChange={(event) => {
                workspace.setAutoCompile(event.target.checked);
              }}
            />
            Auto-compile
          </label>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              workspace.compileNow();
            }}
          >
            Compile
          </button>
        </>
      )}
    </header>
  );
}
