import { describe, expect, it } from "vitest";
import { buildProjectIndex } from "./project-index";

const files: Record<string, string> = {
  "main.tex": [
    "\\documentclass{article}",
    "\\usepackage{amsmath, graphicx}",
    "\\newcommand{\\R}{\\mathbb{R}}",
    "\\newenvironment{note}{}{}",
    "\\begin{document}",
    "\\section{Intro}\\label{sec:intro}",
    "% \\label{commented}",
    "\\input{chapters/b}",
    "\\include{chapters/a}",
    "\\end{document}",
  ].join("\n"),
  "chapters/a.tex":
    "\\section*{Appendix A}\n\\subsection[short]{Long {nested} title}\\label{sec:a}",
  "chapters/b.tex": "\\section{Body}",
  "refs.bib": "@book{knuth1984, title = {The TeXbook}, author = {Knuth}, date = {1984}}",
};

describe("buildProjectIndex", async () => {
  const index = await buildProjectIndex({
    files: Object.keys(files),
    rootFile: "main.tex",
    readText: (path) => Promise.resolve(files[path] ?? null),
  });

  it("builds the outline in document order through \\input and \\include", () => {
    expect(
      index.outline.map((entry) => [entry.level, entry.title, entry.file, entry.line]),
    ).toEqual([
      [2, "Intro", "main.tex", 6],
      [2, "Body", "chapters/b.tex", 1],
      [2, "Appendix A", "chapters/a.tex", 1],
      [3, "Long {nested} title", "chapters/a.tex", 2],
    ]);
  });

  it("collects labels outside comments, definitions and packages", () => {
    expect(index.labels.map((label) => label.name).sort()).toEqual(["sec:a", "sec:intro"]);
    expect(index.commands).toEqual(["R"]);
    expect(index.environments).toEqual(["note"]);
    expect(index.packages).toEqual(["amsmath", "graphicx"]);
  });

  it("reads bibliography entries with year from date", () => {
    expect(index.bibEntries).toEqual([
      {
        key: "knuth1984",
        type: "book",
        title: "The TeXbook",
        author: "Knuth",
        year: "1984",
        file: "refs.bib",
      },
    ]);
  });
});
