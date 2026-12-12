import { Text } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { locateWord } from "./locate-word";

const source = (...lines: string[]) => Text.of(lines);

const click = (text: string) => {
  const [before = "", after = ""] = text.split("|");
  return { before, after };
};

function found(doc: Text, line: number, hint: string) {
  const range = locateWord(doc, line, click(hint));
  return range === null
    ? null
    : {
        word: doc.sliceString(range.from, range.to),
        line: doc.lineAt(range.from).number,
        column: range.from - doc.lineAt(range.from).from,
      };
}

describe("locateWord", () => {
  it("picks a repeated word by its neighbours", () => {
    const doc = source("the cat sat on the mat near the door");

    expect(found(doc, 1, "sat on th|e mat near")).toEqual({ word: "the", line: 1, column: 15 });
  });

  it("finds the word when SyncTeX reports a line a few off", () => {
    const doc = source("We propose a new method", "for solving sparse systems", "quickly.");

    expect(found(doc, 3, "a new meth|od for solving")).toEqual({
      word: "method",
      line: 1,
      column: 17,
    });
  });

  it("matches across LaTeX markup", () => {
    const doc = source("This is \\textbf{very} \\emph{important} work.");

    expect(found(doc, 1, "This is very impor|tant work.")).toEqual({
      word: "important",
      line: 1,
      column: 28,
    });
  });

  it("matches a ligature in the PDF", () => {
    const doc = source("an efficient filter");

    expect(found(doc, 1, "an eﬃcient ﬁl|ter")?.word).toBe("filter");
  });

  it("matches a word hyphenated at a line break", () => {
    const doc = source("a representative sample");

    expect(found(doc, 1, "a represen-\ntat|ive sample")?.word).toBe("representative");
  });

  it("keeps a real hyphenated compound broken at a line end", () => {
    const doc = source("a well-known result");

    expect(found(doc, 1, "a well-\nkno|wn result")?.word).toBe("known");
  });

  it("ignores comments, labels and citations", () => {
    const doc = source(
      "% Results are old",
      "\\label{sec:Results} \\cite[p.~2]{Results}",
      "\\section{Results}",
    );

    expect(found(doc, 1, "Resu|lts")).toEqual({ word: "Results", line: 3, column: 9 });
  });

  it("does not jump far for a word with no matching context", () => {
    const doc = source("Figure", ...Array<string>(20).fill("filler"));

    expect(found(doc, 15, "Fig|ure 1: Overview")).toBeNull();
  });

  it("does not jump far on a couple of common words", () => {
    const doc = source(
      "As shown in Figure~\\ref{fig:a}, the method of the paper works.",
      ...Array<string>(18).fill("filler"),
      "\\caption{Overview of the method.}",
    );

    expect(found(doc, 20, "Fig|ure 1: Overview of the method.")).toBeNull();
  });

  it("jumps far when most of the neighbours match", () => {
    const doc = source(
      "the solver converges quickly on sparse input",
      ...Array<string>(20).fill(""),
    );

    expect(found(doc, 15, "the solver conver|ges quickly on sparse input")?.line).toBe(1);
  });

  it("reads the printed text of a hyperref", () => {
    const doc = source("see \\hyperref[sec:intro]{the introduction} for details");

    expect(found(doc, 1, "see the introduc|tion for details")?.word).toBe("introduction");
  });

  it("accepts a word with no matching context on the reported line", () => {
    const doc = source("alpha", "beta", "gamma");

    expect(found(doc, 2, "be|ta")?.word).toBe("beta");
  });

  it("finds nothing when the click is not on a word", () => {
    expect(found(source("alpha beta"), 1, "alpha , | beta")).toBeNull();
  });

  it("copes with a reported line past the end of the document", () => {
    expect(found(source("alpha beta"), 99, "alpha be|ta")?.word).toBe("beta");
  });
});
