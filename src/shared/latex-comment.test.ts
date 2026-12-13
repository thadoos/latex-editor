import { describe, expect, it } from "vitest";
import { commentStart } from "./latex-comment";

describe("commentStart", () => {
  it.each([
    ["% note", 0],
    ["Some text. % note", 11],
    ["5% note", 1],
    ["\\\\% note", 2],
    ["\\% then % note", 8],
  ])("finds the comment in %j", (line, expected) => {
    expect(commentStart(line)).toBe(expected);
  });

  it.each(["", "plain text", "50\\% done", "\\\\\\% escaped", "trailing \\"])(
    "finds no comment in %j",
    (line) => {
      expect(commentStart(line)).toBeNull();
    },
  );
});
