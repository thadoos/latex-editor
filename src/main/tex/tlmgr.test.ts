import { describe, expect, it } from "vitest";
import { join, resolve } from "node:path";
import { extractCommand, tinyTexAsset, tlmgrInvocation } from "./tinytex";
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
  it("has a pinned, checksummed archive for every supported platform", () => {
    expect(tinyTexAsset("darwin", "arm64")?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(tinyTexAsset("linux", "arm64")?.name).toContain("linux-arm64");
    expect(tinyTexAsset("win32", "x64")?.name).toMatch(/windows.*\.exe$/);
    expect(tinyTexAsset("freebsd", "x64")).toBeNull();
  });
});

describe("platform commands", () => {
  const install = {
    latexmk: "/t/bin/x/latexmk",
    binDir: "/t/TinyTeX/bin/windows",
    perl: null,
    managed: true,
  };

  it("extracts the Windows self-extractor silently and the rest with tar", () => {
    expect(extractCommand("win32", "/d/tiny.exe", "/d/staging")).toEqual({
      command: "/d/tiny.exe",
      args: ["-y", "-o/d/staging"],
    });
    expect(extractCommand("linux", "/d/tiny.tar.xz", "/d/staging").command).toBe("tar");
  });

  it("runs tlmgr through TinyTeX's bundled Perl on Windows and the verified Perl elsewhere", () => {
    expect(tlmgrInvocation(install, "win32")).toEqual({
      command: join(resolve("/t/TinyTeX"), "tlpkg", "tlperl", "bin", "perl.exe"),
      args: [join(resolve("/t/TinyTeX"), "texmf-dist", "scripts", "texlive", "tlmgr.pl")],
    });
    expect(
      tlmgrInvocation({ ...install, binDir: "/t/bin", perl: "/usr/bin/perl" }, "darwin"),
    ).toEqual({
      command: "/usr/bin/perl",
      args: [join("/t/bin", "tlmgr")],
    });
  });
});
