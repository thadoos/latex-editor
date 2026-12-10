import { describe, expect, it } from "vitest";
import { rankFiles } from "./rank-files";

const paths = (query: string, files: readonly string[]) =>
  rankFiles(files, query).map((file) => file.path);

describe("rankFiles", () => {
  it("keeps the input order for an empty query", () => {
    expect(paths("", ["b.tex", "a.tex"])).toEqual(["b.tex", "a.tex"]);
  });

  it("drops paths that do not contain the query as a subsequence", () => {
    expect(paths("xyz", ["main.tex"])).toEqual([]);
  });

  it("ranks a file name match above a directory match", () => {
    expect(paths("intro", ["intro/notes.tex", "chapters/intro.tex"])).toEqual([
      "chapters/intro.tex",
      "intro/notes.tex",
    ]);
  });

  it("ranks contiguous characters above scattered ones", () => {
    expect(paths("main", ["m-a-i-n.tex", "xmain.tex"])).toEqual(["xmain.tex", "m-a-i-n.tex"]);
  });

  it("reports the matched positions in the path", () => {
    expect(rankFiles(["ch/ab.tex"], "AB")[0]?.positions).toEqual([3, 4]);
  });
});
