import type { Text } from "@codemirror/state";
import type { LineRange } from "./reveal";

export function lineBeforeSkip(
  doc: Text,
  blocks: readonly LineRange[],
  start: number,
  found: number,
  amount: number,
): number | null {
  const target = Math.min(Math.max(start + amount, 0), doc.lines - 1);
  if (amount > 0 ? found <= target : found >= target) {
    return null;
  }
  const low = Math.min(start, found) + 1;
  const high = Math.max(start, found) + 1;
  const skipped = blocks.some(
    (block) => doc.lineAt(block.from).number <= high && doc.lineAt(block.to).number >= low,
  );
  return skipped ? target : null;
}
