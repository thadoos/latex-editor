import { useEffect, useState } from "react";
import type { Problem } from "../../../shared/api";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";

type PanelTab = "problems" | "log";

function location(problem: Problem): string {
  if (problem.file === null) {
    return "";
  }
  return problem.line === null ? problem.file : `${problem.file}:${String(problem.line)}`;
}

export function BottomPanel() {
  const workspace = useWorkspace();
  const { compile, project } = useWorkspaceSnapshot();
  const [tab, setTab] = useState<PanelTab>("problems");
  const [choice, setChoice] = useState<{
    readonly problems: readonly Problem[];
    readonly open: boolean;
  } | null>(null);
  const [log, setLog] = useState("");
  const errors = compile.problems.filter((problem) => problem.severity === "error").length;
  const warnings = compile.problems.length - errors;

  const open = choice !== null && choice.problems === compile.problems ? choice.open : errors > 0;
  const setOpen = (next: boolean) => {
    setChoice({ problems: compile.problems, open: next });
  };

  useEffect(() => {
    if (open && tab === "log" && compile.status !== "compiling") {
      void window.latexApp.readLog().then(setLog);
    }
  }, [open, tab, compile.status, compile.problems]);

  if (project === null || (compile.problems.length === 0 && compile.status !== "failed")) {
    return null;
  }

  return (
    <section className={`bottom-panel ${open ? "bottom-panel--open" : ""}`}>
      <div className="bottom-panel__bar">
        <button
          type="button"
          className={`segment ${open && tab === "problems" ? "segment--active" : ""}`}
          onClick={() => {
            setTab("problems");
            setOpen(!open || tab !== "problems");
          }}
        >
          Problems
          {errors > 0 && <span className="count count--error">{errors}</span>}
          {warnings > 0 && <span className="count count--warning">{warnings}</span>}
        </button>
        <button
          type="button"
          className={`segment ${open && tab === "log" ? "segment--active" : ""}`}
          onClick={() => {
            setTab("log");
            setOpen(!open || tab !== "log");
          }}
        >
          Log
        </button>
        <div className="toolbar__spacer" />
        {open && (
          <button
            type="button"
            className="icon-button"
            aria-label="Hide panel"
            onClick={() => {
              setOpen(false);
            }}
          >
            ×
          </button>
        )}
      </div>
      {open && tab === "problems" && (
        <ul className="problems">
          {compile.problems.map((problem, index) => (
            <li key={`${String(index)}-${problem.message}`}>
              <button
                type="button"
                className="problem"
                disabled={problem.file === null}
                onClick={() => {
                  if (problem.file !== null) {
                    void workspace.revealLine(problem.file, problem.line);
                  }
                }}
              >
                <span className={`problem__dot problem__dot--${problem.severity}`} />
                <span className="problem__message">{problem.message}</span>
                <span className="problem__location">{location(problem)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && tab === "log" && <pre className="raw-log">{log}</pre>}
    </section>
  );
}
