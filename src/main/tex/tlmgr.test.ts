import { describe, expect, it } from "vitest";
import { tinyTexAsset } from "./tinytex";
import { findMissingFile, parseSearchOutput } from "./tlmgr";

describe("findMissingFile", () => {
  it("finds missing packages, classes and styles", () => {
    expect(findMissingFile("./main.tex:2: LaTeX Error: File `tcolorbox.sty' not found.")).toBe(
      "tcolorbox.sty",
    );
    expect(findMissingFile("! LaTeX Error: File `revtex4-2.cls' not found.")).toBe("revtex4-2.cls");
    expect(findMissingFile("all fine")).toBeNull();
  });
});

describe("parseSearchOutput", () => {
  it("returns the package whose file path ends with the requested file", () => {
    const output = [
      "tlmgr: package repository https://mirror (not verified: gpg unavailable)",
      "pgf:",
      "\ttexmf-dist/tex/latex/pgf/frontendlayer/tikz.sty",
      "tcolorbox:",
      "\ttexmf-dist/tex/latex/tcolorbox/tcolorbox.sty",
    ].join("\n");
    expect(parseSearchOutput(output, "tcolorbox.sty")).toBe("tcolorbox");
    expect(parseSearchOutput(output, "tikz.sty")).toBe("pgf");
    expect(parseSearchOutput(output, "missing.sty")).toBeNull();
  });
});

describe("tinyTexAsset", () => {
  it("has a pinned, checksummed archive for macOS and Linux only", () => {
    expect(tinyTexAsset("darwin", "arm64")?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(tinyTexAsset("linux", "arm64")?.name).toContain("linux-arm64");
    expect(tinyTexAsset("win32", "x64")).toBeNull();
  });
});
