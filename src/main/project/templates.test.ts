import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PROJECT_TEMPLATES } from "../../shared/templates";
import { makeProject } from "../test-support";
import { TemplateConflictError, writeTemplate } from "./templates";

describe("writeTemplate", () => {
  it("writes every file, including nested chapters and a .gitignore for the build folder", async () => {
    const root = await makeProject({});
    await writeTemplate(root, "report");
    expect(await readFile(join(root, "chapters", "introduction.tex"), "utf8")).toContain(
      "\\chapter",
    );
    expect(await readFile(join(root, ".gitignore"), "utf8")).toContain(".latexapp-build/");
  });

  it("keeps an existing .gitignore and refuses to overwrite documents", async () => {
    const root = await makeProject({ ".gitignore": "mine\n", "main.tex": "keep me" });
    await expect(writeTemplate(root, "article")).rejects.toBeInstanceOf(TemplateConflictError);
    expect(await readFile(join(root, ".gitignore"), "utf8")).toBe("mine\n");
    expect(await readFile(join(root, "main.tex"), "utf8")).toBe("keep me");
  });

  it("every template has a main.tex with a document class", () => {
    for (const template of PROJECT_TEMPLATES) {
      expect(template.files["main.tex"]).toMatch(/\\documentclass/);
    }
  });
});
