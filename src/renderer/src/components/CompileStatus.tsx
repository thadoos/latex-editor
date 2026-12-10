import { useEffect, useState } from "react";
import type { CompileState } from "../../../shared/api";
import { useWorkspaceSnapshot } from "../workspace/workspace-context";

const SETTLED_VISIBLE_MS = 3000;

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

function fadesOut(compile: CompileState): boolean {
  return compile.status === "success" || compile.status === "warnings";
}

export function CompileStatus() {
  const { compile } = useWorkspaceSnapshot();
  const [expired, setExpired] = useState<CompileState | null>(null);

  useEffect(() => {
    if (!fadesOut(compile)) {
      return;
    }
    const timer = setTimeout(() => {
      setExpired(compile);
    }, SETTLED_VISIBLE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [compile]);

  const visible = compile.status !== "idle" && expired !== compile;
  const detail = statusDetail(compile);
  return (
    <span
      className={`compile-status ${visible ? "" : "compile-status--hidden"}`}
      title={compile.message ?? undefined}
      aria-live="polite"
    >
      <span className={`status-dot status-dot--${compile.status}`} />
      <span className="compile-status__label">{STATUS_LABELS[compile.status]}</span>
      {detail !== null && <span className="compile-status__detail">{detail}</span>}
    </span>
  );
}
