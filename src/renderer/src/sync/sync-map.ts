import type { SyncAnchor } from "../../../shared/api";

export type Knot = readonly [editor: number, preview: number];

export interface ScrollRange {
  readonly viewport: number;
  readonly max: number;
}

const REFERENCE_FRACTION = 1 / 3;

function isNotAfter(a: SyncAnchor, b: SyncAnchor): boolean {
  return a.page < b.page || (a.page === b.page && a.y <= b.y);
}

export function orderedAnchors(anchors: readonly SyncAnchor[]): SyncAnchor[] {
  const tails: number[] = [];
  const previous: number[] = [];
  anchors.forEach((anchor, index) => {
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      const tail = anchors[tails[middle] ?? 0];
      if (tail !== undefined && isNotAfter(tail, anchor)) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    previous[index] = low === 0 ? -1 : (tails[low - 1] ?? -1);
    tails[low] = index;
  });

  const result: SyncAnchor[] = [];
  for (let index = tails.at(-1) ?? -1; index >= 0; index = previous[index] ?? -1) {
    const anchor = anchors[index];
    if (anchor !== undefined) {
      result.push(anchor);
    }
  }
  return result.reverse();
}

export function anchorPoints(
  anchors: readonly SyncAnchor[],
  lineCount: number,
  lineTop: (line: number) => number,
  offsetOf: (page: number, y: number) => number | null,
): Knot[] {
  const points: Knot[] = [];
  for (const { line, page, y } of anchors) {
    const offset = offsetOf(page, y);
    if (offset !== null) {
      points.push([lineTop(Math.min(line, lineCount)), offset]);
    }
  }
  return points;
}

export function buildKnots(
  points: readonly Knot[],
  editor: ScrollRange,
  preview: ScrollRange,
  pinEnds: boolean,
): Knot[] {
  const knots = points.map(([source, target]): Knot => [
    source - editor.viewport * REFERENCE_FRACTION,
    target - preview.viewport * REFERENCE_FRACTION,
  ]);
  if (!pinEnds) {
    return knots;
  }
  const inside = knots.filter(
    ([source, target]) => source > 0 && source < editor.max && target > 0 && target < preview.max,
  );
  return [[0, 0], ...inside, [editor.max, preview.max]];
}

export function interpolate(knots: readonly Knot[], value: number, from: 0 | 1): number | null {
  const to = from === 0 ? 1 : 0;
  let low = 0;
  let high = knots.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((knots[middle]?.[from] ?? 0) <= value) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  const before = knots[low - 1];
  const after = knots[low];
  if (before === undefined || after === undefined) {
    return (before ?? after)?.[to] ?? null;
  }
  const share = (value - before[from]) / (after[from] - before[from]);
  return before[to] + share * (after[to] - before[to]);
}
