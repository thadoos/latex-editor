import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseLog, parseToolOutput, projectFile } from "./log-parser";

const root = join("/", "work", "thesis");

const log = [
  "This is pdfTeX, Version 3.141592653-2.6-1.40.26",
  "(./main.tex",
  "LaTeX2e <2024-11-01>",
  "(/usr/local/texlive/2024/texmf-dist/tex/latex/base/article.cls",
  "Document Class: article 2024/06/29 v1.4n Standard LaTeX document class",
  ")",
  "(./chapters/one.tex",
  "LaTeX Warning: Reference `fig:missing' on page 1 undefined on input line 7.",
  "Overfull \\hbox (12.3pt too wide) in paragraph at lines 10--12",
  "./chapters/one.tex:14: Undefined control sequence.",
  ")",
  "Package natbib Warning: Citation `knuth' on page 2 undefined on input line 20.",
  "Package hyperref Warning: Token not allowed in a PDF string",
  "(hyperref)                removing `math shift' on input line 31.",
  "LaTeX Warning: Label(s) may have changed. Rerun to get cross-references right.",
  "./main.tex:40: LaTeX Error: File `missing.sty' not found.",
  "./main.tex:40: LaTeX Error: File `missing.sty' not found.",
  ")",
].join("\n");

describe("parseLog", () => {
  const problems = parseLog(log, root);

  it("attributes warnings to the file open at that point", () => {
    expect(problems).toContainEqual({
      severity: "warning",
      file: "chapters/one.tex",
      line: 7,
      message: "Reference `fig:missing' on page 1 undefined on input line 7.",
    });
    expect(problems).toContainEqual({
      severity: "warning",
      file: "chapters/one.tex",
      line: 10,
      message: "Overfull \\hbox (12.3pt too wide)",
    });
  });

  it("parses file:line errors and strips the LaTeX Error prefix, once each", () => {
    expect(problems.filter((problem) => problem.severity === "error")).toEqual([
      {
        severity: "error",
        file: "chapters/one.tex",
        line: 14,
        message: "Undefined control sequence.",
      },
      { severity: "error", file: "main.tex", line: 40, message: "File `missing.sty' not found." },
    ]);
  });

  it("joins package warning continuation lines and returns to the parent file", () => {
    expect(problems).toContainEqual({
      severity: "warning",
      file: "main.tex",
      line: 20,
      message: "natbib: Citation `knuth' on page 2 undefined on input line 20.",
    });
    expect(problems).toContainEqual({
      severity: "warning",
      file: "main.tex",
      line: 31,
      message:
        "hyperref: Token not allowed in a PDF string removing `math shift' on input line 31.",
    });
  });

  it("skips rerun hints", () => {
    expect(problems.some((problem) => problem.message.includes("Rerun"))).toBe(false);
  });
});

describe("parseToolOutput", () => {
  it("reports missing BibTeX databases and biber errors", () => {
    const output =
      "I couldn't open database file refs.bib\nINFO - x\nERROR - Cannot find 'main.bcf'!\n";
    expect(parseToolOutput(output).map((problem) => problem.message)).toEqual([
      "BibTeX could not open refs.bib",
      "biber: Cannot find 'main.bcf'!",
    ]);
  });
});

describe("projectFile", () => {
  it("keeps only files inside the project", () => {
    expect(projectFile(root, "./a/b.tex")).toBe("a/b.tex");
    expect(projectFile(root, join(root, "c.tex"))).toBe("c.tex");
    expect(projectFile(root, "/usr/share/x.sty")).toBeNull();
  });
});
