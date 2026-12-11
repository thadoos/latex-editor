import { describe, expect, it } from "vitest";
import type { GitCommit } from "../../../shared/git";
import { layoutGraph } from "./graph";

function commit(hash: string, parents: string[]): GitCommit {
  return {
    hash,
    shortHash: hash.slice(0, 7),
    parents,
    authorName: "A",
    date: 0,
    subject: hash,
    refs: [],
  };
}

describe("layoutGraph", () => {
  it("keeps a linear history on lane 0", () => {
    const rows = layoutGraph([commit("c", ["b"]), commit("b", ["a"]), commit("a", [])]);
    expect(rows.map((row) => row.lane)).toEqual([0, 0, 0]);
    expect(rows[0]?.outgoing).toEqual([{ from: 0, to: 0 }]);
    expect(rows[2]?.outgoing).toEqual([]);
  });

  it("uses lane 1 for a side branch and returns to lane 0 at the merge", () => {
    const rows = layoutGraph([
      commit("m", ["a", "s"]),
      commit("s", ["base"]),
      commit("a", ["base"]),
      commit("base", []),
    ]);
    expect(rows.map((row) => row.lane)).toEqual([0, 1, 0, 1]);
    expect(rows[0]?.outgoing).toContainEqual({ from: 0, to: 1 });
    expect(rows[0]?.outgoing).toContainEqual({ from: 0, to: 0 });
    expect(rows[1]?.incoming).toEqual([0, 1]);
    expect(rows[2]?.outgoing).toContainEqual({ from: 0, to: 1 });
    expect(rows[3]?.incoming).toEqual([1]);
    expect(rows[3]?.outgoing).toEqual([]);
  });

  it("places two unrelated branch tips on separate lanes", () => {
    const rows = layoutGraph([commit("x", ["root"]), commit("y", ["root"]), commit("root", [])]);
    expect(rows.map((row) => row.lane)).toEqual([0, 1, 0]);
    expect(rows[1]?.lanes).toBe(2);
  });

  it("does not crash when a parent is outside the loaded page", () => {
    const rows = layoutGraph([commit("c", ["missing"]), commit("d", ["alsoMissing"])]);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.outgoing).toEqual([{ from: 0, to: 0 }]);
  });

  it("returns an empty layout for no commits", () => {
    expect(layoutGraph([])).toEqual([]);
  });
});
