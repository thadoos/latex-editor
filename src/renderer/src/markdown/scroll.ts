import type { Text } from "@codemirror/state";

export interface LineBlock {
  readonly line: number;
  readonly top: number;
}

interface EditorBlock {
  readonly from: number;
  readonly to: number;
  readonly top: number;
  readonly height: number;
}

export function blockAnchors(doc: Text, block: EditorBlock): LineBlock[] {
  return [
    { line: doc.lineAt(block.from).number, top: block.top },
    { line: doc.lineAt(block.to).number + 1, top: block.top + block.height },
  ];
}

function distinct(blocks: readonly LineBlock[]): LineBlock[] {
  const kept: LineBlock[] = [];
  for (const block of blocks) {
    const previous = kept.at(-1);
    if (previous === undefined || (block.line > previous.line && block.top > previous.top)) {
      kept.push(block);
    }
  }
  return kept;
}

function interpolate(
  blocks: readonly LineBlock[],
  from: keyof LineBlock,
  to: keyof LineBlock,
  value: number,
  fallback: number,
): number {
  const points = distinct(blocks);
  const index = points.findLastIndex((point) => point[from] <= value);
  const start = points[index] ?? points[0];
  if (start === undefined) {
    return fallback;
  }
  const end = points[index + 1];
  if (index === -1 || end === undefined) {
    return start[to];
  }
  const fraction = (value - start[from]) / (end[from] - start[from]);
  return start[to] + fraction * (end[to] - start[to]);
}

export function lineForOffset(blocks: readonly LineBlock[], offset: number): number {
  return interpolate(blocks, "top", "line", offset, 1);
}

export function offsetForLine(blocks: readonly LineBlock[], line: number): number {
  return interpolate(blocks, "line", "top", line, 0);
}
