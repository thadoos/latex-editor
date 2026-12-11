import { symlink } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeProject } from "../test-support";
import { filterHiddenEntries, listDirectories, listFiles, readProjectTree } from "./tree";

describe("readProjectTree", () => {
  it("lists directories first, sorts naturally and skips ignored entries", async () => {
    const root = await makeProject({
      "main.tex": "",
      "refs.bib": "",
      "chapters/ch10.tex": "",
      "chapters/ch2.tex": "",
      ".latexapp-build/main.pdf": "",
      ".git/HEAD": "",
      "node_modules/x/index.js": "",
      ".main.tex.0123456789ab.tmp": "",
    });
    await symlink(join(root, "main.tex"), join(root, "alias.tex"));
    const tree = await readProjectTree(root);
    expect(tree.map((node) => node.name)).toEqual(["chapters", "main.tex", "refs.bib"]);
    expect(listFiles(tree)).toEqual([
      "chapters/ch2.tex",
      "chapters/ch10.tex",
      "main.tex",
      "refs.bib",
    ]);
    expect(listDirectories(tree)).toEqual(["chapters"]);
  });
});

describe("filterHiddenEntries", () => {
  it("keeps dotfiles in the full tree and removes them, nested ones included, when filtered", async () => {
    const root = await makeProject({
      "main.tex": "",
      ".gitignore": "",
      ".latexmkrc": "",
      ".config/settings.json": "",
      "chapters/.draft.tex": "",
      "chapters/ch1.tex": "",
    });
    const tree = await readProjectTree(root);

    expect(listFiles(tree)).toEqual([
      ".config/settings.json",
      "chapters/.draft.tex",
      "chapters/ch1.tex",
      ".gitignore",
      ".latexmkrc",
      "main.tex",
    ]);
    expect(listFiles(filterHiddenEntries(tree))).toEqual(["chapters/ch1.tex", "main.tex"]);
    expect(filterHiddenEntries(tree).map((node) => node.name)).toEqual(["chapters", "main.tex"]);
  });
});
