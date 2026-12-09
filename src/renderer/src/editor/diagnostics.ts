import type { Diagnostic } from "@codemirror/lint";
import type { Text } from "@codemirror/state";
import type { Problem } from "../../../shared/api";

export function diagnosticsFor(
  path: string,
  problems: readonly Problem[],
  doc: Text,
): Diagnostic[] {
  return problems
    .filter((problem) => problem.file === path && problem.line !== null)
    .map((problem) => {
      const line = doc.line(Math.min(Math.max(problem.line ?? 1, 1), doc.lines));
      return {
        from: line.from,
        to: line.to,
        severity: problem.severity,
        message: problem.message,
        source: "LaTeX",
      };
    });
}
