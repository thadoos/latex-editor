import { Text } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { blockAnchors, lineForOffset, offsetForLine } from "./scroll";

const BLOCKS = [
  { line: 1, top: 0 },
  { line: 5, top: 100 },
  { line: 9, top: 300 },
];

describe("reading scroll position", () => {
  it("finds the block at the top of the view", () => {
    expect(lineForOffset(BLOCKS, 0)).toBe(1);
    expect(lineForOffset(BLOCKS, 100)).toBe(5);
    expect(lineForOffset(BLOCKS, 400)).toBe(9);
    expect(lineForOffset([], 50)).toBe(1);
  });

  it("finds where a line starts", () => {
    expect(offsetForLine(BLOCKS, 5)).toBe(100);
    expect(offsetForLine(BLOCKS, 12)).toBe(300);
    expect(offsetForLine([], 7)).toBe(0);
  });

  it("keeps the spot between two blocks", () => {
    expect(lineForOffset(BLOCKS, 150)).toBe(6);
    expect(offsetForLine(BLOCKS, 6)).toBe(150);
  });

  it("uses the outer block when nested blocks start on one line", () => {
    const nested = [
      { line: 1, top: 0 },
      { line: 1, top: 4 },
      { line: 5, top: 100 },
    ];

    expect(offsetForLine(nested, 3)).toBe(50);
    expect(lineForOffset(nested, 50)).toBe(3);
  });

  it("spreads an editor block over the lines it covers", () => {
    const doc = Text.of(["a", "b", "c", "d"]);

    const anchors = blockAnchors(doc, { from: 2, to: 5, top: 20, height: 40 });

    expect(lineForOffset(anchors, 30)).toBe(2.5);
    expect(offsetForLine(anchors, 2.5)).toBe(30);
  });
});
