import { describe, expect, it } from "vitest";
import { searchText, type TextSearchRequest } from "./text-search";

function search(disk: Record<string, string>, patch: Partial<TextSearchRequest>) {
  return searchText({
    files: Object.keys(disk),
    query: "intro",
    readText: (path) => Promise.resolve(disk[path] ?? null),
    buffers: {},
    limit: 200,
    ...patch,
  });
}

describe("searchText", () => {
  it("matches regex characters literally", async () => {
    const result = await search({ "a.tex": "x \\section{One}" }, { query: "\\section{" });
    expect(result.matches).toMatchObject([{ path: "a.tex", line: 1, column: 2, length: 9 }]);
  });

  it("ignores case and reports every match", async () => {
    const result = await search({ "a.tex": "Intro intro" }, {});
    expect(result.matches.map((match) => match.column)).toEqual([0, 6]);
  });

  it("ignores queries shorter than two characters", async () => {
    const result = await search({ "a.tex": "iii" }, { query: "i" });
    expect(result.matches).toEqual([]);
  });

  it("searches an unsaved buffer instead of the disk copy", async () => {
    const result = await search({ "a.tex": "intro" }, { buffers: { "a.tex": "\nnew intro" } });
    expect(result.matches).toMatchObject([{ line: 2, column: 4 }]);
  });

  it("counts CRLF and CR line endings like the editor", async () => {
    const result = await search({ "a.tex": "one\r\ntwo\rintro" }, {});
    expect(result.matches).toMatchObject([{ line: 3, column: 0 }]);
  });

  it("stops at the limit and says so", async () => {
    const result = await search({ "a.tex": "intro\nintro\nintro" }, { limit: 2 });
    expect(result.matches).toHaveLength(2);
    expect(result.truncated).toBe(true);
  });

  it("is not truncated when the matches exactly fill the limit", async () => {
    const result = await search({ "a.tex": "intro\nintro" }, { limit: 2 });
    expect(result.truncated).toBe(false);
  });

  it("skips unreadable files", async () => {
    const result = await search({ "a.tex": "intro" }, { files: ["gone.tex", "a.tex"] });
    expect(result.matches).toHaveLength(1);
  });

  it("keeps the match inside the preview of a long line", async () => {
    const line = `${"a".repeat(500)} intro ${"b".repeat(500)}`;
    const [match] = (await search({ "a.tex": line }, {})).matches;
    expect(match?.preview.length).toBeLessThan(160);
    expect(match?.preview.slice(match.previewColumn, match.previewColumn + 5)).toBe("intro");
  });
});
