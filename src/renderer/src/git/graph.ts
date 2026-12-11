import type { GitCommit } from "../../../shared/git";

export interface GraphEdge {
  readonly from: number;
  readonly to: number;
}

export interface GraphRow {
  readonly hash: string;
  readonly lane: number;
  readonly lanes: number;
  readonly incoming: readonly number[];
  readonly outgoing: readonly GraphEdge[];
}

export function layoutGraph(commits: readonly GitCommit[]): readonly GraphRow[] {
  const rows: GraphRow[] = [];
  let active: (string | null)[] = [];
  for (const commit of commits) {
    const incoming: number[] = [];
    active.forEach((hash, index) => {
      if (hash !== null) incoming.push(index);
    });
    let lane = active.indexOf(commit.hash);
    if (lane === -1) {
      lane = active.indexOf(null);
      if (lane === -1) lane = active.length;
      active[lane] = commit.hash;
    }
    const lanes = Math.max(active.length, lane + 1);
    const next = [...active];
    for (let index = 0; index < next.length; index += 1) {
      if (next[index] === commit.hash) next[index] = null;
    }
    const outgoing: GraphEdge[] = [];
    active.forEach((hash, index) => {
      if (hash !== null && hash !== commit.hash) outgoing.push({ from: index, to: index });
    });
    const [first, ...rest] = commit.parents;
    if (first !== undefined) {
      const existing = next.indexOf(first);
      if (existing === -1) {
        next[lane] = first;
        outgoing.push({ from: lane, to: lane });
      } else {
        outgoing.push({ from: lane, to: existing });
      }
    }
    for (const parent of rest) {
      let target = next.indexOf(parent);
      if (target === -1) {
        target = next.indexOf(null);
        if (target === -1) target = next.length;
        next[target] = parent;
      }
      outgoing.push({ from: lane, to: target });
    }
    while (next.length > 0 && next[next.length - 1] === null) next.pop();
    rows.push({
      hash: commit.hash,
      lane,
      lanes: Math.max(lanes, next.length),
      incoming,
      outgoing,
    });
    active = next;
  }
  return rows;
}
