import type { CompileState } from "../../../shared/api";
import { useWorkspaceSnapshot } from "../workspace/workspace-context";

const STATUS_LABELS: Record<CompileState["status"], string> = {
  idle: "Not compiled yet",
  compiling: "Compiling",
  success: "Compiled",
  warnings: "Compiled with warnings",
  failed: "Compile failed",
};

function statusDetail(compile: CompileState): string | null {
  if (compile.status === "compiling" || compile.status === "failed") {
    return compile.message;
  }
  if (compile.durationMs !== null && compile.status !== "idle") {
    return `${(compile.durationMs / 1000).toFixed(1)}s`;
  }
  return null;
}

export function CompileStatus() {
  const { compile } = useWorkspaceSnapshot();
  const detail = statusDetail(compile);
  return (
    <span className="compile-status" title={compile.message ?? undefined} aria-live="polite">
      <span className={`status-dot status-dot--${compile.status}`} />
      <span className="compile-status__label">{STATUS_LABELS[compile.status]}</span>
      {detail !== null && <span className="compile-status__detail">{detail}</span>}
    </span>
  );
}
