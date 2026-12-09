import { describe, expect, it } from "vitest";
import { parseBib } from "./bib-parser";

describe("parseBib", () => {
  it("parses braced, quoted and bare fields with nested braces", () => {
    const entries = parseBib(`
@string{acm = "ACM"}
@Article{lamport1986,
  author = {Leslie Lamport},
  title  = {{\\LaTeX}: A {Document} Preparation System},
  year   = 1986,
  note   = "quoted value"
}
@comment{ignored, title = {x}}
@book(knuth1984, title = {The {\\TeX}book}, date = {1984-01-01})
`);
    expect(entries).toEqual([
      {
        key: "lamport1986",
        type: "article",
        fields: {
          author: "Leslie Lamport",
          title: "\\LaTeX: A Document Preparation System",
          year: "1986",
          note: "quoted value",
        },
      },
      { key: "knuth1984", type: "book", fields: { title: "The \\TeXbook", date: "1984-01-01" } },
    ]);
  });

  it("skips malformed entries without stopping", () => {
    expect(
      parseBib("@article{ , title={x}}\n@misc{ok, title={Fine}}").map((entry) => entry.key),
    ).toEqual(["ok"]);
  });
});
