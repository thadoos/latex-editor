import { describe, expect, it } from "vitest";
import { MATH_CASES } from "./math.fixtures";
import { renderMarkdown } from "./render";

describe("renderMarkdown", () => {
  it("keeps single newlines", () => {
    expect(renderMarkdown("a\nb")).toContain("a<br>\nb");
  });

  it("escapes raw HTML", () => {
    expect(renderMarkdown("<b>x</b>")).toContain("&lt;b&gt;");
  });

  it("renders GFM", () => {
    expect(renderMarkdown("|a|\n|-|\n|1|")).toContain("<table");
    expect(renderMarkdown("~~x~~")).toContain("<s>");
    expect(renderMarkdown("- [x] done")).toContain('type="checkbox" disabled checked');
    expect(renderMarkdown("- [ ] todo")).not.toContain("checked");
  });

  it("never loads images or unsafe links by itself", () => {
    const image = renderMarkdown('![a "b"](<my pic.png>)');

    expect(image).not.toMatch(/\ssrc=/);
    expect(image).toContain('data-src="my%20pic.png"');
    expect(renderMarkdown("[x](javascript:alert(1))")).not.toContain("href");
  });

  it("does not treat a file name as a web link", () => {
    expect(renderMarkdown("see notes.md")).not.toContain("<a");
    expect(renderMarkdown("see https://x.org")).toContain('href="https://x.org"');
  });

  it("marks source lines and heading ids", () => {
    const html = renderMarkdown("# A b\n\n## A b");

    expect(html).toContain('<h1 data-line="1" id="a-b">');
    expect(html).toContain('<h2 data-line="3" id="a-b-1">');
  });

  it("highlights fenced code", () => {
    expect(renderMarkdown("```python\ndef f():\n```")).toContain('<span class="tok-keyword">');
  });

  it("shows front matter as code", () => {
    expect(renderMarkdown("---\na: 1\n---")).toContain('class="md-code md-front-matter"');
  });

  it("survives bad math and an unclosed fence", () => {
    expect(renderMarkdown("$\\frac{$ ok")).toContain("ok");
    expect(renderMarkdown("# H\n\n```\nabc")).toContain("abc");
  });

  it.each(MATH_CASES)("agrees with the editor on $source", ({ source, math }) => {
    expect(renderMarkdown(source).match(/class="katex"/g) ?? []).toHaveLength(math.length);
  });
});
