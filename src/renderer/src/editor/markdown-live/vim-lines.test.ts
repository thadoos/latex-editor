import { Text } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { lineBeforeSkip } from "./vim-lines";

const doc = Text.of(["a", "", "|x|", "|-|", "", "b"]);
const table = [{ from: 3, to: 10 }];

describe("Vim line motion around replaced blocks", () => {
  it("stops inside a block instead of jumping over it", () => {
    expect(lineBeforeSkip(doc, table, 1, 4, 1)).toBe(2);
    expect(lineBeforeSkip(doc, table, 4, 1, -1)).toBe(3);
  });

  it("leaves other motions alone", () => {
    expect(lineBeforeSkip(doc, table, 0, 1, 1)).toBeNull();
    expect(lineBeforeSkip(doc, [], 1, 4, 1)).toBeNull();
  });
});
