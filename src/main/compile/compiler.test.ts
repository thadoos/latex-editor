import { access, lstat, readdir, readFile, symlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../project/settings";
import { listDirectories, listFiles, readProjectTree } from "../project/tree";
import { locateTexInstall } from "../tex/locate";
import { makeProject } from "../test-support";
import {
  Compiler,
  firstErrorMessage,
  hasWarnings,
  latexmkSummary,
  shellEscapeSetting,
} from "./compiler";

const runs = vi.hoisted(() => ({
  before: null as ((args: readonly string[]) => Promise<void>) | null,
}));

vi.mock(import("./run-process"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    runProcess: async (options: Parameters<typeof original.runProcess>[0]) => {
      await runs.before?.(options.args);
      return original.runProcess(options);
    },
  };
});

describe("shellEscapeSetting", () => {
  it("keeps a disabled system setting disabled and restricts everything else", () => {
    expect(shellEscapeSetting("f")).toBe("f");
    expect(shellEscapeSetting("0")).toBe("f");
    expect(shellEscapeSetting("p")).toBe("p");
    expect(shellEscapeSetting("t")).toBe("p");
    expect(shellEscapeSetting("garbage")).toBe("p");
    expect(shellEscapeSetting(null)).toBe("p");
  });
});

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

async function compilerFor(
  files: Record<string, string>,
  overrides: Partial<ConstructorParameters<typeof Compiler>[0]> = {},
) {
  const root = await makeProject(files);
  const tree = await readProjectTree(root);
  const createCompiler = () =>
    new Compiler({
      root,
      tex: () => Promise.resolve(tex),
      settings: () => DEFAULT_SETTINGS,
      activeFile: () => null,
      texFiles: () => listFiles(tree).filter((file) => file.endsWith(".tex")),
      directories: () => listDirectories(tree),
      readText: (path) => Promise.resolve(files[path] ?? null),
      timeoutMs: 60_000,
      ...overrides,
    });
  return { root, compiler: createCompiler(), createCompiler };
}

describe.skipIf(tex === null)("Compiler with the installed latexmk", () => {
  it("runs BibTeX on a clean project without tripping its line length limit", async () => {
    const { compiler } = await compilerFor({
      "main.tex":
        "\\documentclass{article}\n\\begin{document}\nSee \\cite{knuth}.\n\\bibliographystyle{plain}\n\\bibliography{refs}\n\\end{document}\n",
      "refs.bib": "@book{knuth, author = {Knuth}, title = {The TeXbook}, year = {1984}}\n",
    });
    const outcome = await compiler.compile();
    expect(outcome.status).toBe("success");
    expect(outcome.log).not.toMatch(/Citation .* undefined/);
  }, 90_000);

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

  const missingPackageDocument = {
    "main.tex":
      "\\documentclass{article}\n\\usepackage{zzznotapackage}\n\\begin{document}x\\end{document}\n",
  };

  it("tells system TeX users which tlmgr command installs a missing package", async () => {
    const { compiler } = await compilerFor(missingPackageDocument, {
      packages: { find: () => Promise.resolve("zzzpkg"), install: () => Promise.resolve(true) },
    });
    const outcome = await compiler.compile();
    expect(outcome.status).toBe("failed");
    expect(outcome.message).toBe(
      "zzznotapackage.sty is missing. Install it with: tlmgr install zzzpkg (may need administrator rights).",
    );
  }, 60_000);

  it("installs a missing package on the managed TeX and reports a failed install", async () => {
    const installed: string[] = [];
    const { compiler } = await compilerFor(missingPackageDocument, {
      tex: () => Promise.resolve(tex === null ? null : { ...tex, managed: true }),
      packages: {
        find: () => Promise.resolve("zzzpkg"),
        install: (_tex, name) => {
          installed.push(name);
          return Promise.resolve(false);
        },
      },
    });
    const progress: string[] = [];
    const outcome = await compiler.compile({
      force: false,
      onProgress: (message) => progress.push(message),
    });
    expect(installed).toEqual(["zzzpkg"]);
    expect(progress).toContain("Installing zzzpkg");
    expect(outcome.message).toMatch(/could not be installed/);
  }, 60_000);

  it("installs every missing package on the managed TeX in one compile", async () => {
    const installed: string[] = [];
    let root = "";
    const project = await compilerFor(
      {
        "main.tex":
          "\\documentclass{article}\n\\usepackage{zzzfirst}\n\\usepackage{zzzsecond}\n\\begin{document}x\\end{document}\n",
      },
      {
        tex: () => Promise.resolve(tex === null ? null : { ...tex, managed: true }),
        packages: {
          find: (_tex, file) => Promise.resolve(file.replace(".sty", "")),
          install: async (_tex, name) => {
            installed.push(name);
            await writeFile(join(root, `${name}.sty`), `\\ProvidesPackage{${name}}\n`);
            return true;
          },
        },
      },
    );
    root = project.root;
    const outcome = await project.compiler.compile();
    expect(installed).toEqual(["zzzfirst", "zzzsecond"]);
    expect(outcome.status).toBe("success");
  }, 90_000);

  it("stops when a file is still missing after its package was installed", async () => {
    const installed: string[] = [];
    const { compiler } = await compilerFor(missingPackageDocument, {
      tex: () => Promise.resolve(tex === null ? null : { ...tex, managed: true }),
      packages: {
        find: () => Promise.resolve("zzzpkg"),
        install: (_tex, name) => {
          installed.push(name);
          return Promise.resolve(true);
        },
      },
    });
    const outcome = await compiler.compile();
    expect(installed).toEqual(["zzzpkg"]);
    expect(outcome.message).toBe(
      "zzznotapackage.sty is still missing after installing its package.",
    );
  }, 90_000);

  it("fails clearly when no file declares \\documentclass", async () => {
    const { compiler } = await compilerFor({ "notes.tex": "just text" });
    const outcome = await compiler.compile();
    expect(outcome.status).toBe("failed");
    expect(outcome.message).toMatch(/No main file/);
  });

  describe("retrying after a failure", () => {
    afterEach(() => {
      runs.before = null;
    });

    const rootDocument = (section: string, body = "") =>
      `\\documentclass{article}\n\\begin{document}\n\\include{sections/${section}}\n${body}\\end{document}\n`;

    it("leaves another root's aux files alone and does not retry a root that never succeeded", async () => {
      let active = "a.tex";
      const { root, compiler } = await compilerFor(
        {
          "a.tex": rootDocument("x"),
          "b.tex": rootDocument("y", "\\notacommand\n"),
          "sections/x.tex": "x\n",
          "sections/y.tex": "y\n",
        },
        { activeFile: () => active },
      );
      expect((await compiler.compile()).status).toBe("success");
      const readAuxFilesOfA = () =>
        Promise.all(
          ["a.aux", "a.fdb_latexmk", "sections/x.aux"].map((file) =>
            readFile(join(root, ".latexapp-build", file), "utf8"),
          ),
        );
      const before = await readAuxFilesOfA();
      let runsOfB = 0;
      runs.before = (args) => {
        if (args.includes("b.tex")) {
          runsOfB += 1;
        }
        return Promise.resolve();
      };
      active = "b.tex";
      expect((await compiler.compile()).status).toBe("failed");
      expect(runsOfB).toBe(1);
      expect(await readAuxFilesOfA()).toEqual(before);
    }, 90_000);

    it("removes only the failing root's own aux files before retrying it", async () => {
      let active = "b.tex";
      const { root, compiler } = await compilerFor(
        {
          "a.tex": rootDocument("x"),
          "b.tex": rootDocument("y"),
          "sections/x.tex": "x\n",
          "sections/y.tex": "y\n",
        },
        { activeFile: () => active },
      );
      expect((await compiler.compile()).status).toBe("success");
      active = "a.tex";
      expect((await compiler.compile()).status).toBe("success");

      const files = [
        "a.aux",
        "a.fdb_latexmk",
        "sections/x.aux",
        "b.aux",
        "b.fdb_latexmk",
        "sections/y.aux",
      ];
      const presentAtRunStart: string[][] = [];
      runs.before = async (args) => {
        if (!args.includes("a.tex")) {
          return;
        }
        const present = await Promise.all(
          files.map((file) =>
            access(join(root, ".latexapp-build", file)).then(
              () => true,
              () => false,
            ),
          ),
        );
        presentAtRunStart.push(files.filter((_file, index) => present[index]));
      };
      await writeFile(join(root, "a.tex"), rootDocument("x", "\\notacommand\n"));
      expect((await compiler.compile()).status).toBe("failed");
      expect(presentAtRunStart).toEqual([files, ["b.aux", "b.fdb_latexmk", "sections/y.aux"]]);
    }, 90_000);

    it.each([false, true])(
      "recovers a root left stuck by a stub aux file, even in a new session (force: %s)",
      async (force) => {
        const { root, compiler, createCompiler } = await compilerFor({
          "main.tex":
            "\\documentclass{article}\n\\begin{document}\nSee \\cite{k}.\n\\bibliographystyle{plain}\n\\bibliography{refs}\n\\end{document}\n",
          "refs.bib": "@misc{k, author = {Knuth}, title = {Notes}, year = {1984}}\n",
        });
        expect((await compiler.compile()).status).toBe("success");
        await writeFile(
          join(root, ".latexapp-build", "main.aux"),
          "\\relax \n\\gdef \\@abspage@last{1}\n",
        );
        const outcome = await createCompiler().compile({ force });
        expect(outcome.status).not.toBe("failed");
      },
      90_000,
    );

    it("compiles a root with an ordinary LaTeX error only once when it never succeeded", async () => {
      const { compiler } = await compilerFor({
        "main.tex": "\\documentclass{article}\n\\begin{document}\n\\notacommand\n\\end{document}\n",
      });
      let runsOfMain = 0;
      runs.before = (args) => {
        if (args.includes("main.tex")) {
          runsOfMain += 1;
        }
        return Promise.resolve();
      };
      expect((await compiler.compile({ force: true })).status).toBe("failed");
      expect(runsOfMain).toBe(1);
    }, 90_000);

    it("never deletes aux files outside the build folder through a symlink", async () => {
      const outside = await makeProject({ "victim.aux": "\\relax\n" });
      const { root, compiler } = await compilerFor({
        "a.tex": "\\documentclass{article}\n\\begin{document}\nx\n\\end{document}\n",
      });
      expect((await compiler.compile()).status).toBe("success");
      await symlink(outside, join(root, ".latexapp-build", "link"));
      await writeFile(
        join(root, "a.tex"),
        "\\documentclass{article}\n\\begin{document}\n\\input{.latexapp-build/link/victim.aux}\n\\notacommand\n\\end{document}\n",
      );
      expect((await compiler.compile()).status).toBe("failed");
      expect(await readFile(join(outside, "victim.aux"), "utf8")).toBe("\\relax\n");
    }, 90_000);
  });
});
