import { homedir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../project/settings";
import { listDirectories, listFiles, readProjectTree } from "../project/tree";
import { locateTexInstall } from "../tex/locate";
import { makeProject } from "../test-support";
import { Compiler } from "./compiler";
import {
  forwardSearch,
  inverseSearch,
  parseEditOutput,
  parseViewOutput,
  toProjectFile,
} from "./synctex";
import { buildSyncMap } from "./synctex-map";

describe("parseViewOutput", () => {
  it("returns boxes on the first result page with top-left y", () => {
    const output = [
      "This is SyncTeX command line utility, version 1.5",
      "SyncTeX result begin",
      "Output:out.pdf",
      "Page:2",
      "x:171.1",
      "y:134.7",
      "h:133.7",
      "v:134.7",
      "W:343.7",
      "H:6.9",
      "Page:3",
      "h:1",
      "v:2",
      "W:3",
      "H:1",
      "SyncTeX result end",
    ].join("\n");
    const [box, ...rest] = parseViewOutput(output);
    expect(rest).toEqual([]);
    expect(box?.page).toBe(2);
    expect(box?.x).toBeCloseTo(133.7);
    expect(box?.y).toBeCloseTo(127.8);
    expect(box?.width).toBeCloseTo(343.7);
  });

  it("ignores garbage", () => {
    expect(parseViewOutput("SyncTeX ERROR: No SyncTeX available")).toEqual([]);
  });
});

describe("parseEditOutput", () => {
  it("reads the input file and line", () => {
    expect(
      parseEditOutput(
        "SyncTeX result begin\nOutput:a.pdf\nInput:/p/./main.tex\nLine:3\nColumn:-1\n",
      ),
    ).toEqual({
      input: "/p/./main.tex",
      line: 3,
    });
    expect(parseEditOutput("Input:/p/main.tex\nLine:0\n")).toBeNull();
  });
});

describe("toProjectFile", () => {
  it("maps synctex inputs into the project and rejects outside files", async () => {
    const root = await makeProject({ "chapters/a.tex": "" });
    expect(await toProjectFile(root, join(root, ".", "chapters", "a.tex"))).toBe("chapters/a.tex");
    expect(await toProjectFile(root, "/usr/local/texlive/article.cls")).toBeNull();
  });
});

const tex = await locateTexInstall({
  platform: process.platform,
  pathVariable: process.env.PATH,
  home: homedir(),
});

describe.skipIf(tex === null)("SyncTeX round trip", () => {
  it("finds the PDF position of a line in a subfolder and maps it back", async () => {
    const files: Record<string, string> = {
      "main.tex":
        "\\documentclass{article}\n\\begin{document}\nFirst paragraph.\n\n\\input{chapters/part}\n\\end{document}\n",
      "chapters/part.tex": "Intro line.\n\nSecond paragraph from the part file.\n",
    };
    const root = await makeProject(files);
    const tree = await readProjectTree(root);
    const compiler = new Compiler({
      root,
      tex: () => Promise.resolve(tex),
      settings: () => DEFAULT_SETTINGS,
      activeFile: () => null,
      texFiles: () => listFiles(tree).filter((file) => file.endsWith(".tex")),
      directories: () => listDirectories(tree),
      readText: (path) => Promise.resolve(files[path] ?? null),
      timeoutMs: 60_000,
    });
    const outcome = await compiler.compile();
    expect(outcome.synctexPdfPath).toBe(join(root, ".latexapp-build", ".synctex", "main.pdf"));
    if (tex === null || outcome.synctexPdfPath === undefined) {
      return;
    }

    const boxes = await forwardSearch(
      tex,
      outcome.synctexPdfPath,
      join(root, "chapters", "part.tex"),
      3,
      0,
    );
    expect(boxes.length).toBeGreaterThan(0);
    const box = boxes[0];
    expect(box?.page).toBe(1);

    const location =
      box === undefined
        ? null
        : await inverseSearch(
            tex,
            root,
            outcome.synctexPdfPath,
            box.page,
            box.x + 20,
            box.y + box.height / 2,
          );
    expect(location).toEqual({ file: "chapters/part.tex", line: 3 });

    const map = await buildSyncMap(root, outcome.synctex ?? new Uint8Array());
    expect(map?.["chapters/part.tex"]?.map((anchor) => anchor.line)).toContain(3);
  }, 60_000);
});
