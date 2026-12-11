import type { GraphRow } from "../../git/graph";

export const LANE_WIDTH = 16;
export const ROW_HEIGHT = 48;
export const MAX_LANES = 6;
const PALETTE_SIZE = 6;
const CENTER = ROW_HEIGHT / 2;
const DOT_RADIUS = 4.5;
const HEAD_HALO_RADIUS = 9;
export const GRAPH_INSET = 8;

function laneX(lane: number): number {
  return GRAPH_INSET + Math.min(lane, MAX_LANES - 1) * LANE_WIDTH + LANE_WIDTH / 2;
}

function laneClass(lane: number): string {
  return `graph__lane graph__lane--${String(lane % PALETTE_SIZE)}`;
}

function curve(fromX: number, fromY: number, toX: number, toY: number): string {
  if (fromX === toX) {
    return `M${String(fromX)} ${String(fromY)}V${String(toY)}`;
  }
  const middle = (fromY + toY) / 2;
  return `M${String(fromX)} ${String(fromY)}C${String(fromX)} ${String(middle)} ${String(toX)} ${String(middle)} ${String(toX)} ${String(toY)}`;
}

export function graphWidth(laneCount: number): number {
  return GRAPH_INSET + Math.min(Math.max(laneCount, 1), MAX_LANES) * LANE_WIDTH;
}

interface Segment {
  readonly path: string;
  readonly lane: number;
}

function segmentsOf(row: GraphRow): readonly Segment[] {
  const passThrough = new Set(
    row.outgoing
      .filter((edge) => edge.from === edge.to && edge.from !== row.lane)
      .map((e) => e.from),
  );
  const segments: Segment[] = [];
  for (const lane of row.incoming) {
    segments.push(
      passThrough.has(lane)
        ? { path: curve(laneX(lane), 0, laneX(lane), ROW_HEIGHT), lane }
        : { path: curve(laneX(lane), 0, laneX(row.lane), CENTER), lane },
    );
  }
  for (const edge of row.outgoing) {
    if (edge.from === row.lane) {
      segments.push({
        path: curve(laneX(row.lane), CENTER, laneX(edge.to), ROW_HEIGHT),
        lane: edge.to,
      });
    }
  }
  return segments;
}

interface GraphCellProps {
  readonly row: GraphRow;
  readonly laneCount: number;
  readonly head: boolean;
}

export function GraphCell({ row, laneCount, head }: GraphCellProps) {
  const width = graphWidth(laneCount);
  return (
    <svg
      className="graph"
      width={width}
      height={ROW_HEIGHT}
      viewBox={`0 0 ${String(width)} ${String(ROW_HEIGHT)}`}
      aria-hidden="true"
    >
      {segmentsOf(row).map((segment) => (
        <path
          key={`${String(segment.lane)}:${segment.path}`}
          className={laneClass(segment.lane)}
          d={segment.path}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
        />
      ))}
      {head && (
        <circle
          className={laneClass(row.lane)}
          cx={laneX(row.lane)}
          cy={CENTER}
          r={HEAD_HALO_RADIUS}
          fill="currentColor"
          fillOpacity="0.22"
        />
      )}
      <circle
        className={laneClass(row.lane)}
        cx={laneX(row.lane)}
        cy={CENTER}
        r={DOT_RADIUS}
        fill="currentColor"
      />
    </svg>
  );
}

interface GraphContinuationProps {
  readonly row: GraphRow;
  readonly laneCount: number;
}

export function GraphContinuation({ row, laneCount }: GraphContinuationProps) {
  const lanes = [...new Set(row.outgoing.map((edge) => edge.to))];
  return (
    <svg className="graph graph--continuation" width={graphWidth(laneCount)} aria-hidden="true">
      {lanes.map((lane) => (
        <line
          key={lane}
          className={laneClass(lane)}
          x1={laneX(lane)}
          x2={laneX(lane)}
          y1="0"
          y2="100%"
          stroke="currentColor"
          strokeWidth="1.75"
        />
      ))}
    </svg>
  );
}
