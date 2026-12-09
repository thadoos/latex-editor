import { CompletionContext } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import type { ProjectIndexData } from "../../../shared/api";
import { latexCompletionSource } from "./completions";

const index: ProjectIndexData = {
  labels: [{ name: "sec:intro", file: "main.tex", line: 3 }],
  bibEntries: [
    {
      key: "knuth1984",
      type: "book",
      title: "The TeXbook",
      author: "Knuth",
      year: "1984",
      file: "refs.bib",
    },
  ],
  outline: [],
  commands: ["R"],
  environments: ["note"],
  packages: ["amsmath"],
  files: ["main.tex", "chapters/a.tex", "figures/plot.png", "refs.bib"],
  installedPackages: ["zzpackage"],
};

async function complete(text: string, explicit = false) {
  const state = EditorState.create({ doc: text });
  const source = latexCompletionSource(() => index);
  const result = await source(new CompletionContext(state, text.length, explicit));
  return result === null
    ? null
    : { from: result.from, labels: result.options.map((option) => option.label) };
}

describe("latexCompletionSource", () => {
  it("completes the last citation key in a list", async () => {
    expect(await complete("see \\citep[p.~2]{other, kn")).toEqual({
      from: 24,
      labels: ["knuth1984"],
    });
  });

  it("completes labels in reference commands", async () => {
    expect((await complete("\\eqref{"))?.labels).toEqual(["sec:intro"]);
  });

  it("offers package-specific commands only when the package is loaded", async () => {
    const labels = (await complete("\\e"))?.labels ?? [];
    expect(labels).toContain("\\eqref");
    expect(labels).toContain("\\R");
    expect(labels).not.toContain("\\includegraphics");
  });

  it("offers project and package environments after \\begin{", async () => {
    const labels = (await complete("\\begin{"))?.labels ?? [];
    expect(labels).toEqual(expect.arrayContaining(["itemize", "align*", "note"]));
  });

  it("filters file paths by command", async () => {
    expect((await complete("\\includegraphics[width=3cm]{"))?.labels).toEqual(["figures/plot.png"]);
    expect((await complete("\\include{"))?.labels).toEqual(["main", "chapters/a"]);
    expect((await complete("\\bibliography{"))?.labels).toEqual(["refs"]);
  });

  it("includes installed packages after \\usepackage{", async () => {
    expect((await complete("\\usepackage{amsmath,"))?.labels).toEqual(
      expect.arrayContaining(["graphicx", "zzpackage"]),
    );
  });

  it("stays quiet in plain text", async () => {
    expect(await complete("plain words")).toBeNull();
  });
});
