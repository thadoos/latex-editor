import { setImmediate as nextTurn } from "node:timers/promises";
import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { makeProject } from "../test-support";
import { toProjectFile } from "./synctex";
import { buildSyncMap } from "./synctex-map";

vi.mock("node:timers/promises", { spy: true });
vi.mock("./synctex", { spy: true });

const sp = (bp: number) => String(Math.round((bp * 65536 * 72.27) / 72));

function synctex(root: string, body: readonly string[]): Uint8Array {
  return gzipSync(
    [
      "SyncTeX Version:1",
      `Input:1:${root}/./main.tex`,
      "Input:2:/usr/local/texlive/article.cls",
      "Magnification:1000",
      "Unit:1",
      "X Offset:0",
      "Y Offset:0",
      "Content:",
      ...body,
      "Postamble:",
    ].join("\n"),
  );
}

describe("buildSyncMap", () => {
  it("keeps the earliest position of each line, ignoring paragraph-end stamps", async () => {
    const root = await makeProject({ "main.tex": "", "part.tex": "" });
    const map = await buildSyncMap(
      root,
      synctex(root, [
        "{1",
        `(1,4:0,${sp(100)}:1,1,0`,
        `x1,4:0,${sp(100)}`,
        `x1,2:5,${sp(100)}`,
        `k1,4:9,${sp(100)}:3`,
        ")",
        `(1,4:0,${sp(112)}:1,1,0`,
        `x1,4:0,${sp(112)}`,
        ")",
        "}1",
      ]),
    );
    expect(map?.["main.tex"]?.map(({ line, page }) => [line, page])).toEqual([
      [2, 1],
      [4, 1],
    ]);
    expect(map?.["main.tex"]?.[0]?.y).toBeCloseTo(100, 2);
    expect(map?.["main.tex"]?.[1]?.y).toBeCloseTo(112, 2);
  });

  it("reads columns, repeated v and late inputs, and drops outside files", async () => {
    const root = await makeProject({ "main.tex": "", "part.tex": "" });
    const map = await buildSyncMap(
      root,
      synctex(root, [
        "{2",
        `Input:3:${root}/part.tex`,
        `x3,7,12:0,${sp(50)}`,
        "g3,8:0,=",
        `x2,1:0,${sp(10)}`,
        "}2",
      ]),
    );
    expect(Object.keys(map ?? {})).toEqual(["part.tex"]);
    expect(map?.["part.tex"]?.map(({ line, page }) => [line, page])).toEqual([
      [7, 2],
      [8, 2],
    ]);
    expect(map?.["part.tex"]?.[1]?.y).toBeCloseTo(50, 2);
  });

  it("returns null for unreadable data", async () => {
    const root = await makeProject({ "main.tex": "" });
    expect(await buildSyncMap(root, new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it("lets other main process work run while parsing a long document", async () => {
    const root = await makeProject({ "main.tex": "" });
    const pages = Array.from({ length: 200 }, (_, page) => [
      `{${String(page + 1)}`,
      `x1,${String(page + 1)}:0,${sp(100)}`,
      `}${String(page + 1)}`,
    ]).flat();
    vi.mocked(nextTurn).mockClear();
    const map = await buildSyncMap(root, synctex(root, pages));
    expect(map?.["main.tex"]).toHaveLength(200);
    expect(vi.mocked(nextTurn).mock.calls.length).toBeGreaterThan(1);
  });

  it("returns null instead of failing the compile when reading it throws", async () => {
    const root = await makeProject({ "main.tex": "" });
    vi.mocked(toProjectFile).mockRejectedValueOnce(new Error("unreadable"));
    const body = ["{1", `x1,1:0,${sp(100)}`, "}1"];
    expect(await buildSyncMap(root, synctex(root, body))).toBeNull();
  });
});
