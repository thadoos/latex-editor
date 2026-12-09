import { access, lstat, readdir, symlink } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../project/settings";
import { listDirectories, listFiles, readProjectTree } from "../project/tree";
import { locateTexInstall } from "../tex/locate";
import { makeProject } from "../test-support";
import { Compiler, firstErrorMessage, hasWarnings, latexmkSummary } from "./compiler";

describe("log helpers", () => {
  it("finds the first file:line error, then a bare TeX error", () => {
    expect(firstErrorMessage("noise\n./main.tex:12: Undefined control sequence.\n! other")).toBe(
      "./main.tex:12: Undefined control sequence.",
    );
    expect(firstErrorMessage("! Emergency stop.\n")).toBe("! Emergency stop.");
    expect(firstErrorMessage("all good")).toBeNull();
  });

  it("reads latexmk's own error summary for failures outside TeX", () => {
    const output =
      "Latexmk: Errors\nCollected error summary (may duplicate other messages):\n  biber main: gave an error\n";
    expect(latexmkSummary(output)).toBe("biber main: gave an error");
    expect(latexmkSummary("fine")).toBeNull();
  });

  it("detects reference, package and overfull warnings", () => {
    expect(hasWarnings("LaTeX Warning: Reference `x' on page 1 undefined")).toBe(true);
    expect(hasWarnings("Package natbib Warning: Citation `a' undefined")).toBe(true);
    expect(hasWarnings("Overfull \\hbox (1.0pt too wide)")).toBe(true);
    expect(hasWarnings("Output written on main.pdf")).toBe(false);
  });
});

const tex = await locateTexInstall({
  platform: process.platform,
  pathVariable: process.env.PATH,
  home: homedir(),
});

async function compilerFor(files: Record<string, string>) {
  const root = await makeProject(files);
  const tree = await readProjectTree(root);
  const compiler = new Compiler({
    root,
    tex,
    settings: () => DEFAULT_SETTINGS,
    activeFile: () => null,
    texFiles: () => listFiles(tree).filter((file) => file.endsWith(".tex")),
    directories: () => listDirectories(tree),
    readText: (path) => Promise.resolve(files[path] ?? null),
    timeoutMs: 60_000,
  });
  return { root, compiler };
}

describe.skipIf(tex === null)("Compiler with the installed latexmk", () => {
  it("compiles an \\include from a subfolder into the hidden build folder", async () => {
    const { root, compiler } = await compilerFor({
      "main.tex":
        "\\documentclass{article}\n\\begin{document}\n\\include{chapters/intro}\nSee \\ref{missing}.\n\\end{document}\n",
      "chapters/intro.tex": "Hello from the intro.\n",
    });
    const outcome = await compiler.compile();
    expect(outcome.status).toBe("warnings");
    expect(outcome.rootFile).toBe("main.tex");
    expect(
      Buffer.from(outcome.pdf ?? [])
        .subarray(0, 5)
        .toString(),
    ).toBe("%PDF-");
    await access(join(root, ".latexapp-build", "chapters", "intro.aux"));
    expect(outcome.problems).toContainEqual({
      severity: "warning",
      file: "main.tex",
      line: 4,
      message: "Reference `missing' on page 2 undefined on input line 4.",
    });
  }, 60_000);

  it("replaces a symlinked build folder instead of writing through it", async () => {
    const outside = await makeProject({});
    const { root, compiler } = await compilerFor({
      "main.tex": "\\documentclass{article}\n\\begin{document}\nx\n\\end{document}\n",
    });
    await symlink(outside, join(root, ".latexapp-build"));
    const outcome = await compiler.compile();
    expect(outcome.status).toBe("success");
    expect((await lstat(join(root, ".latexapp-build"))).isDirectory()).toBe(true);
    expect(await readdir(outside)).toEqual([]);
  }, 60_000);

  it("reports a failed compile with the first error line and no PDF", async () => {
    const { compiler } = await compilerFor({
      "main.tex": "\\documentclass{article}\n\\begin{document}\n\\notacommand\n\\end{document}\n",
    });
    const outcome = await compiler.compile();
    expect(outcome.status).toBe("failed");
    expect(outcome.pdf).toBeNull();
    expect(outcome.message).toMatch(/main\.tex:3: Undefined control sequence/);
    expect(outcome.problems[0]).toEqual({
      severity: "error",
      file: "main.tex",
      line: 3,
      message: "Undefined control sequence.",
    });
  }, 60_000);

  it("fails clearly when no file declares \\documentclass", async () => {
    const { compiler } = await compilerFor({ "notes.tex": "just text" });
    const outcome = await compiler.compile();
    expect(outcome.status).toBe("failed");
    expect(outcome.message).toMatch(/No main file/);
  });
});
