import { describe, expect, it } from "vitest";
import { hasDocumentClass, parseMagicComments } from "./magic-comments";

describe("parseMagicComments", () => {
  it("reads root and program from the header", () => {
    expect(
      parseMagicComments("% !TEX root = ../main.tex\n%!TEX program=XeLaTeX\n\\section{A}"),
    ).toEqual({
      root: "../main.tex",
      program: "xelatex",
    });
  });

  it("accepts the TS-program variant and ignores comments past the header", () => {
    const late = `${"x\n".repeat(30)}% !TEX root = late.tex`;
    expect(parseMagicComments(`% !TEX TS-program = lualatex\n${late}`)).toEqual({
      root: null,
      program: "lualatex",
    });
  });
});

describe("hasDocumentClass", () => {
  it("finds an active \\documentclass", () => {
    expect(hasDocumentClass("  \\documentclass[a4paper]{article}")).toBe(true);
  });

  it("ignores commented-out declarations", () => {
    expect(hasDocumentClass("% \\documentclass{article}\n\\section{x}")).toBe(false);
  });
});
