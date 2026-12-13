import { describe, expect, it } from "vitest";
import { lineForOffset, offsetForLine } from "./scroll";

const BLOCKS = [
  { line: 1, top: 0 },
  { line: 5, top: 100 },
  { line: 9, top: 300 },
];

describe("reading scroll position", () => {
  it("finds the block at the top of the view", () => {
    expect(lineForOffset(BLOCKS, 0)).toBe(1);
    expect(lineForOffset(BLOCKS, 150)).toBe(5);
    expect(lineForOffset(BLOCKS, 299.5)).toBe(9);
    expect(lineForOffset([], 50)).toBe(1);
  });

  it("finds where a line starts", () => {
    expect(offsetForLine(BLOCKS, 5)).toBe(100);
    expect(offsetForLine(BLOCKS, 7)).toBe(100);
    expect(offsetForLine([], 7)).toBe(0);
  });
});
