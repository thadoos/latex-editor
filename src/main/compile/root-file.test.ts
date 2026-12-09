import { describe, expect, it } from "vitest";
import { resolveRootFile } from "./root-file";

const files: Record<string, string> = {
  "main.tex": "\\documentclass{article}",
  "chapters/intro.tex": "% !TEX root = ../thesis.tex\n\\chapter{Intro}",
  "chapters/plain.tex": "\\chapter{Plain}",
  "standalone.tex": "\\documentclass{standalone}",
  "thesis.tex": "\\documentclass{report}",
};

function inputs(overrides: Partial<Parameters<typeof resolveRootFile>[0]>) {
  return {
    settingsRootFile: null,
    activeFile: null,
    texFiles: Object.keys(files),
    readText: (path: string) => Promise.resolve(files[path] ?? null),
    ...overrides,
  };
}

describe("resolveRootFile", () => {
  it("uses the project setting first", async () => {
    await expect(
      resolveRootFile(inputs({ settingsRootFile: "thesis.tex", activeFile: "standalone.tex" })),
    ).resolves.toBe("thesis.tex");
  });

  it("follows a % !TEX root comment relative to the active file", async () => {
    await expect(resolveRootFile(inputs({ activeFile: "chapters/intro.tex" }))).resolves.toBe(
      "thesis.tex",
    );
  });

  it("uses the active file when it has \\documentclass", async () => {
    await expect(resolveRootFile(inputs({ activeFile: "standalone.tex" }))).resolves.toBe(
      "standalone.tex",
    );
  });

  it("prefers main.tex when the active file is a fragment", async () => {
    await expect(resolveRootFile(inputs({ activeFile: "chapters/plain.tex" }))).resolves.toBe(
      "main.tex",
    );
  });

  it("falls back to the shallowest file with \\documentclass", async () => {
    await expect(
      resolveRootFile(inputs({ texFiles: ["chapters/plain.tex", "thesis.tex", "standalone.tex"] })),
    ).resolves.toBe("standalone.tex");
  });

  it("rejects roots outside the project and returns null with no candidates", async () => {
    await expect(resolveRootFile(inputs({ settingsRootFile: "../x.tex" }))).resolves.toBeNull();
    await expect(resolveRootFile(inputs({ texFiles: ["chapters/plain.tex"] }))).resolves.toBeNull();
  });
});
