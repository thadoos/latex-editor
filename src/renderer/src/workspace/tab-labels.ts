import { isMarkdown, isPdf } from "../../../shared/file-types";
import { decodeDiffKey, isDiffKey } from "../../../shared/git";

export function diffTabLabel(key: string): string {
  const target = decodeDiffKey(key);
  if (target === null) return key;
  return `${target.path.split("/").pop() ?? target.path} (diff)`;
}

export function usesTextEditor(path: string): boolean {
  return !isPdf(path) && !isDiffKey(path);
}

export function canSyncToPdf(path: string): boolean {
  return usesTextEditor(path) && !isMarkdown(path);
}
