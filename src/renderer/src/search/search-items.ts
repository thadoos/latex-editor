import type { TextMatch } from "../../../shared/api";
import type { RankedFile } from "./rank-files";

export type SearchType = "all" | "files" | "text";

export type ResultItem =
  | { readonly kind: "file"; readonly id: string; readonly file: RankedFile }
  | { readonly kind: "text"; readonly id: string; readonly match: TextMatch };

export interface ResultGroup {
  readonly label: string;
  readonly items: readonly ResultItem[];
}

const FILES_IN_ALL = 5;
const MATCHES_IN_ALL = 20;
const FILES_LIMIT = 100;

export function buildGroups(
  type: SearchType,
  files: readonly RankedFile[],
  matches: readonly TextMatch[],
  filesLabel: string,
): ResultGroup[] {
  const fileItems = files
    .slice(0, type === "all" ? FILES_IN_ALL : FILES_LIMIT)
    .map((file): ResultItem => ({ kind: "file", id: `file:${file.path}`, file }));
  const textItems = matches
    .slice(0, type === "all" ? MATCHES_IN_ALL : matches.length)
    .map((match): ResultItem => ({
      kind: "text",
      id: `text:${match.path}:${String(match.line)}:${String(match.column)}`,
      match,
    }));
  return [
    { label: filesLabel, items: type === "text" ? [] : fileItems },
    { label: "Text", items: type === "files" ? [] : textItems },
  ].filter((group) => group.items.length > 0);
}
