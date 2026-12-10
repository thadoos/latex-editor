import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createEntry, importEntries, validateEntryName } from "./file-ops";

let root: string;
let outside: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "file-ops-root-"));
  outside = await mkdtemp(join(tmpdir(), "file-ops-outside-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
  await rm(outside, { recursive: true, force: true });
});

describe("validateEntryName", () => {
  it("rejects separators, dot names and reserved names", () => {
    for (const name of ["", " ", ".", "..", "a/b", "a\\b", ".git", ".latexapp-build"]) {
      expect(() => validateEntryName(name)).toThrow();
    }
    expect(validateEntryName("  notes.tex ")).toBe("notes.tex");
  });
});

describe("createEntry", () => {
  it("creates files and folders inside the project", async () => {
    expect(await createEntry(root, "", "chapters", "directory")).toBe("chapters");
    expect(await createEntry(root, "chapters", "one.tex", "file")).toBe("chapters/one.tex");
    expect(await readFile(join(root, "chapters", "one.tex"), "utf8")).toBe("");
  });

  it("refuses to overwrite or escape the project", async () => {
    await createEntry(root, "", "main.tex", "file");
    await expect(createEntry(root, "", "main.tex", "file")).rejects.toThrow(/already exists/);
    await expect(createEntry(root, "..", "x.tex", "file")).rejects.toThrow();
    await expect(createEntry(root, "main.tex", "x.tex", "file")).rejects.toThrow(/not a folder/);
  });
});

describe("importEntries", () => {
  it("copies files and folders and avoids name clashes", async () => {
    await writeFile(join(outside, "brief.pdf"), "pdf");
    await mkdir(join(outside, "figures"));
    await writeFile(join(outside, "figures", "a.png"), "png");
    await writeFile(join(root, "brief.pdf"), "existing");

    const imported = await importEntries(
      root,
      [join(outside, "brief.pdf"), join(outside, "figures")],
      "",
    );

    expect(imported).toEqual(["brief 2.pdf", "figures"]);
    expect(await readFile(join(root, "brief.pdf"), "utf8")).toBe("existing");
    expect(await readFile(join(root, "brief 2.pdf"), "utf8")).toBe("pdf");
    expect(await readdir(join(root, "figures"))).toEqual(["a.png"]);
  });

  it("imports into a subfolder", async () => {
    await mkdir(join(root, "assets"));
    await writeFile(join(outside, "data.csv"), "1,2");
    expect(await importEntries(root, [join(outside, "data.csv")], "assets")).toEqual([
      "assets/data.csv",
    ]);
  });
});
