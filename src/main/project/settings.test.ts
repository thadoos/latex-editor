import { lstat, readdir, readFile, symlink } from "node:fs/promises";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeProject } from "../test-support";
import { DEFAULT_SETTINGS, parseSettings, readProjectNameSync, writeProjectName } from "./settings";

async function readStored(root: string): Promise<unknown> {
  return JSON.parse(await readFile(join(root, ".latexapp.json"), "utf8"));
}

describe("parseSettings", () => {
  it("reads valid values", () => {
    expect(
      parseSettings(
        JSON.stringify({
          rootFile: "thesis.tex",
          engine: "xelatex",
          autoCompile: false,
          name: "Thesis",
        }),
      ),
    ).toEqual({ rootFile: "thesis.tex", engine: "xelatex", autoCompile: false, name: "Thesis" });
  });

  it("trims the name and ignores blank ones", () => {
    expect(parseSettings('{"name":"  Thesis "}').name).toBe("Thesis");
    expect(parseSettings('{"name":"   "}').name).toBeNull();
  });

  it.each(["not json", "null", "[]", '"text"'])("falls back to defaults for %s", (json) => {
    expect(parseSettings(json)).toEqual(DEFAULT_SETTINGS);
  });

  it("ignores invalid fields individually", () => {
    expect(
      parseSettings(JSON.stringify({ rootFile: 3, engine: "context", autoCompile: "no" })),
    ).toEqual(DEFAULT_SETTINGS);
  });
});

describe("writeProjectName", () => {
  it("keeps other keys when renaming", async () => {
    const root = await makeProject({ ".latexapp.json": '{"engine":"xelatex","custom":1}' });

    await writeProjectName(root, "Thesis");

    await expect(readStored(root)).resolves.toEqual({
      engine: "xelatex",
      custom: 1,
      name: "Thesis",
    });
  });

  it.each([
    ["blank", () => "   "],
    ["equal to the folder name", (root: string) => basename(root)],
  ])("removes the name when %s", async (_, input) => {
    const root = await makeProject({ ".latexapp.json": '{"engine":"xelatex","name":"Old"}' });

    await writeProjectName(root, input(root));

    await expect(readStored(root)).resolves.toEqual({ engine: "xelatex" });
  });

  it("creates no file when there is nothing to store", async () => {
    const root = await makeProject({});

    await writeProjectName(root, "");

    await expect(readdir(root)).resolves.toEqual([]);
  });

  it("creates the file for a new name", async () => {
    const root = await makeProject({});

    await writeProjectName(root, "Thesis");

    await expect(readStored(root)).resolves.toEqual({ name: "Thesis" });
  });

  it.each(["not json", "[]", "null"])("refuses to overwrite a file holding %s", async (content) => {
    const root = await makeProject({ ".latexapp.json": content });

    await expect(writeProjectName(root, "Thesis")).rejects.toThrow(/not a JSON object/);
    await expect(readFile(join(root, ".latexapp.json"), "utf8")).resolves.toBe(content);
  });

  it("refuses to follow a symbolic link", async () => {
    const outside = await makeProject({ "secret.json": '{"token":"secret"}' });
    const root = await makeProject({});
    const link = join(root, ".latexapp.json");
    await symlink(join(outside, "secret.json"), link);

    await expect(writeProjectName(root, "Thesis")).rejects.toThrow(/symbolic link/);

    await expect(readFile(join(outside, "secret.json"), "utf8")).resolves.toBe(
      '{"token":"secret"}',
    );
    expect((await lstat(link)).isSymbolicLink()).toBe(true);
  });
});

describe("readProjectNameSync", () => {
  it("returns null for a missing folder", async () => {
    const root = await makeProject({});

    expect(readProjectNameSync(join(root, "gone"))).toBeNull();
  });
});
