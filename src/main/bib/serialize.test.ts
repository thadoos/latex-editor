import { describe, expect, it } from "vitest";
import { parseBib } from "../project/bib-parser";
import { serializeBibEntry } from "./serialize";

describe("serializeBibEntry", () => {
  it("emits two-space indented fields in a stable order", () => {
    const text = serializeBibEntry({
      type: "Article",
      key: "smith2020deep",
      fields: {
        zeta: "last",
        url: "https://example.org",
        doi: "10.1/x",
        pages: "1--2",
        year: "2020",
        journal: "Nature",
        title: "Deep {GPU} nets",
        author: "Smith, Jane",
        alpha: "first",
        primaryclass: "cs.LG",
        archiveprefix: "arXiv",
        eprint: "2101.00001",
      },
    });
    expect(text).toBe(
      [
        "@article{smith2020deep,",
        "  author = {Smith, Jane},",
        "  title = {Deep {GPU} nets},",
        "  journal = {Nature},",
        "  year = {2020},",
        "  pages = {1--2},",
        "  doi = {10.1/x},",
        "  eprint = {2101.00001},",
        "  archivePrefix = {arXiv},",
        "  primaryClass = {cs.LG},",
        "  url = {https://example.org},",
        "  alpha = {first},",
        "  zeta = {last}",
        "}",
        "",
      ].join("\n"),
    );
  });

  it("escapes unbalanced braces and collapses whitespace", () => {
    const text = serializeBibEntry({
      type: "misc",
      key: "k",
      fields: { title: "a } b {\n c {d}" },
    });
    expect(text).toContain("title = {a \\} b \\{ c {d}}");
    expect(parseBib(text)[0]?.fields.title).toBeDefined();
  });

  it("handles entries without fields", () => {
    expect(serializeBibEntry({ type: "misc", key: "k", fields: {} })).toBe("@misc{k\n}\n");
  });

  it("round-trips through the parser", () => {
    const text = serializeBibEntry({
      type: "book",
      key: "doe2019",
      fields: { author: "Doe, John and Müller, Anna", title: "Café Society", year: "2019" },
    });
    expect(parseBib(text)).toEqual([
      {
        type: "book",
        key: "doe2019",
        fields: { author: "Doe, John and Müller, Anna", title: "Café Society", year: "2019" },
      },
    ]);
  });
});
