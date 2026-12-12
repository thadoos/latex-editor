import { describe, expect, it } from "vitest";
import {
  conflictChoices,
  needsWholeFileChoice,
  type BlockChoice,
  type ConflictBlock,
  DEFAULT_MARKER_SIZE,
  hasConflictMarkers,
  parseConflicts,
  resolveBlock,
  type TextRange,
} from "./conflicts";

const two = "a\n<<<<<<< HEAD\nO\n=======\nT\n>>>>>>> other\nb\n";
const withBase = "a\n<<<<<<< HEAD\nO\n||||||| parent\nB\n=======\nT\n>>>>>>> other\nb\n";

const slice = (text: string, range: TextRange): string => text.slice(range.from, range.to);

function onlyBlock(text: string, markerSize?: number): ConflictBlock {
  const [block, ...rest] = parseConflicts(text, markerSize);
  if (!block || rest.length > 0) throw new Error("expected exactly one block");
  return block;
}

function resolved(text: string, choice: BlockChoice): string {
  const change = resolveBlock(text, onlyBlock(text), choice);
  return text.slice(0, change.from) + change.insert + text.slice(change.to);
}

describe("parseConflicts", () => {
  it("parses a merge block", () => {
    const block = onlyBlock(two);
    expect(slice(two, block)).toBe("<<<<<<< HEAD\nO\n=======\nT\n>>>>>>> other\n");
    expect(slice(two, block.ours)).toBe("O\n");
    expect(slice(two, block.theirs)).toBe("T\n");
    expect(block.base).toBeNull();
  });

  it("parses diff3 and zdiff3 base sections", () => {
    const nested = "<<<<<<<<< a\nx\n=========\ny\n>>>>>>>>> b\n";
    const text = `<<<<<<< HEAD\nO\n||||||| parent\n${nested}=======\nT\n>>>>>>> other\n`;
    const simple = onlyBlock(withBase);
    const block = onlyBlock(text);
    expect(simple.base && slice(withBase, simple.base)).toBe("B\n");
    expect(slice(withBase, simple.ours)).toBe("O\n");
    expect(block.base && slice(text, block.base)).toBe(nested);
    expect(slice(text, block.theirs)).toBe("T\n");
    expect(block.to).toBe(text.length);
  });

  it("handles CRLF", () => {
    const text = two.replaceAll("\n", "\r\n");
    const block = onlyBlock(text);
    expect(slice(text, block.ours)).toBe("O\r\n");
    expect(slice(text, block.theirs)).toBe("T\r\n");
    expect(text.slice(block.to)).toBe("b\r\n");
  });

  it("handles an empty side", () => {
    const text = "<<<<<<< HEAD\n=======\nT\n>>>>>>> other\n";
    const block = onlyBlock(text);
    expect(slice(text, block.ours)).toBe("");
    expect(slice(text, block.theirs)).toBe("T\n");
  });

  it("handles two blocks", () => {
    const text = two + two;
    const blocks = parseConflicts(text);
    expect(blocks.map((block) => block.from)).toEqual([2, two.length + 2]);
    expect(blocks.map((block) => slice(text, block.theirs))).toEqual(["T\n", "T\n"]);
  });

  it("handles no trailing newline", () => {
    const text = "<<<<<<< HEAD\nO\n=======\nT\n>>>>>>> other";
    const block = onlyBlock(text);
    expect(block.to).toBe(text.length);
    expect(slice(text, block.theirs)).toBe("T\n");
  });

  it("ignores unterminated blocks", () => {
    const text = "<<<<<<< HEAD\nO\n=======\nT\n";
    expect(parseConflicts(text)).toEqual([]);
    expect(hasConflictMarkers(text)).toBe(true);
  });

  it("ignores out-of-order blocks", () => {
    expect(parseConflicts("<<<<<<< a\nO\n>>>>>>> b\n=======\n")).toEqual([]);
    expect(parseConflicts("<<<<<<< a\n=======\n||||||| p\nT\n>>>>>>> b\n")).toEqual([]);
    expect(parseConflicts("<<<<<<< a\nO\n=======\n=======\nT\n>>>>>>> b\n")).toEqual([]);
  });
});

describe("marker lines", () => {
  it("a lone ======= line is not a marker", () => {
    const text = "Title\n=======\n";
    expect(parseConflicts(text)).toEqual([]);
    expect(hasConflictMarkers(text)).toBe(false);
  });

  it("<<<<<<<< eight is not a size 7 marker", () => {
    expect(DEFAULT_MARKER_SIZE).toBe(7);
    expect(hasConflictMarkers("<<<<<<<< eight\n")).toBe(false);
  });

  it("counts any labelled or bare <, | or > marker", () => {
    expect(hasConflictMarkers("x\n<<<<<<<\n")).toBe(true);
    expect(hasConflictMarkers("||||||| base\r\n")).toBe(true);
    expect(hasConflictMarkers(">>>>>>>")).toBe(true);
  });

  it("honours marker size 10", () => {
    const text = "<<<<<<<<<< a\nO\n==========\nT\n>>>>>>>>>> b\n";
    expect(slice(text, onlyBlock(text, 10).ours)).toBe("O\n");
    expect(hasConflictMarkers(text, 10)).toBe(true);
    expect(parseConflicts(text)).toEqual([]);
    expect(hasConflictMarkers(two, 10)).toBe(false);
  });
});

describe("resolveBlock", () => {
  it("keep this computer", () => {
    expect(resolved(two, "ours")).toBe("a\nO\nb\n");
    expect(resolved(withBase, "ours")).toBe("a\nO\nb\n");
  });

  it("keep other", () => {
    expect(resolved(two, "theirs")).toBe("a\nT\nb\n");
    expect(resolved(withBase, "theirs")).toBe("a\nT\nb\n");
  });

  it("keep both", () => {
    expect(resolved(two, "both")).toBe("a\nO\nT\nb\n");
    expect(resolved(withBase, "both")).toBe("a\nO\nT\nb\n");
  });
});

describe("oversized marker size", () => {
  it("matches nothing instead of throwing", () => {
    expect(hasConflictMarkers(two, 2147483647)).toBe(false);
    expect(parseConflicts(two, 2147483647)).toEqual([]);
  });
});

describe("whole-file choices", () => {
  it("offers only the sides that exist", () => {
    expect(conflictChoices("UU")).toEqual(["ours", "theirs"]);
    expect(conflictChoices("AA")).toEqual(["ours", "theirs"]);
    expect(conflictChoices("UD")).toEqual(["ours", "delete"]);
    expect(conflictChoices("AU")).toEqual(["ours", "delete"]);
    expect(conflictChoices("DU")).toEqual(["theirs", "delete"]);
    expect(conflictChoices("UA")).toEqual(["theirs", "delete"]);
    expect(conflictChoices("DD")).toEqual(["delete"]);
  });

  it("is needed for unmergeable files and text the editor cannot open", () => {
    const markers = { code: "UU", resolution: "markers", markerSize: 7 } as const;
    expect(needsWholeFileChoice("a.tex", markers)).toBe(false);
    expect(needsWholeFileChoice("a.pdf", markers)).toBe(true);
    expect(needsWholeFileChoice("a.tex", { ...markers, resolution: "choose" })).toBe(true);
    expect(needsWholeFileChoice("a.pdf", { ...markers, resolution: "terminal" })).toBe(false);
  });
});
