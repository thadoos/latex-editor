import { describe, expect, it } from "vitest";
import { frontMatterEnd } from "./front-matter";
import { matchBlockMath, matchInlineMath } from "./math";

describe("math delimiters", () => {
  it("matches inline math from the opening dollar", () => {
    expect(matchInlineMath("a $x$ b", 2)).toEqual({ end: 5, tex: "x", display: false });
    expect(matchInlineMath("a $x$ b", 4)).toBeNull();
  });

  it("matches a closed block", () => {
    expect(matchBlockMath(["$$ a", "b $$", "c"], 0)).toEqual({ endLine: 1, tex: "a\nb" });
    expect(matchBlockMath(["    $$", "x", "$$"], 0)).toBeNull();
  });

  it("treats only a closed block at the first line as front matter", () => {
    expect(frontMatterEnd(["---", "a: 1", "---"])).toBe(2);
    expect(frontMatterEnd(["---", "text"])).toBeNull();
    expect(frontMatterEnd(["text", "---", "a: 1", "---"])).toBeNull();
  });
});

describe("front matter against a leading divider", () => {
  it.each([
    [["---", "", "# Title", "", "text", "", "---"]],
    [["---", "# Title", "text", "---"]],
    [["---", "title: x", "", "Some prose.", "---"]],
  ])("is not front matter: %j", (lines) => {
    expect(frontMatterEnd(lines)).toBeNull();
  });

  it("accepts comments, lists, nesting and quoted keys", () => {
    const lines = ["---", "# meta", "tags:", "- a", '"long key": 1', "map:", "  k: v", "", "---"];

    expect(frontMatterEnd(lines)).toBe(8);
  });
});
