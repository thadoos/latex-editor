import { describe, expect, it } from "vitest";
import { buildLatexmkArgs, chooseEngine } from "./latexmk-args";

describe("chooseEngine", () => {
  it("prefers a valid magic program over the setting", () => {
    expect(chooseEngine("xelatex", "lualatex")).toBe("xelatex");
    expect(chooseEngine("context", "lualatex")).toBe("lualatex");
    expect(chooseEngine(null, null)).toBe("pdflatex");
  });
});

describe("buildLatexmkArgs", () => {
  it("never reads latexmkrc files and sets the output folder", () => {
    const args = buildLatexmkArgs("main.tex", "lualatex", ".latexapp-build");
    expect(args[0]).toBe("-norc");
    expect(args).toContain("-lualatex");
    expect(args).toContain("-outdir=.latexapp-build");
    expect(args.at(-1)).toBe("main.tex");
  });

  it("keeps a file name starting with a dash from being read as an option", () => {
    expect(buildLatexmkArgs("-e.tex", "pdflatex", "out").at(-1)).toBe("./-e.tex");
  });
});
