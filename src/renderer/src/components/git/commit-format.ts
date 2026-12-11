import type { GitChange } from "../../../../shared/git";
import { splitPath } from "./change-format";

export const SUMMARY_SOFT_LIMIT = 72;
export const STAGED_PREVIEW_LIMIT = 6;

export interface StagedSummary {
  readonly shown: readonly GitChange[];
  readonly more: number;
}

export function pluralFiles(count: number): string {
  return count === 1 ? "file" : "files";
}

export function commitPanelTitle(stagedCount: number): string {
  return `Commit ${String(stagedCount)} staged ${pluralFiles(stagedCount)}`;
}

export function commitButtonLabel(stagedCount: number): string {
  return stagedCount > 0 ? `Commit (${String(stagedCount)})` : "Commit";
}

export function summaryLine(message: string): string {
  const [first = ""] = message.split("\n");
  return first.trim();
}

export function summaryTooLong(message: string, limit: number = SUMMARY_SOFT_LIMIT): boolean {
  return summaryLine(message).length > limit;
}

export function summariseStaged(
  changes: readonly GitChange[],
  limit: number = STAGED_PREVIEW_LIMIT,
): StagedSummary {
  const sorted = [...changes].sort((a, b) => {
    const left = splitPath(a.path).name;
    const right = splitPath(b.path).name;
    return left.localeCompare(right) || a.path.localeCompare(b.path);
  });
  return { shown: sorted.slice(0, limit), more: Math.max(0, sorted.length - limit) };
}
