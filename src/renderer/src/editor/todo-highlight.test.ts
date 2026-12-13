import { Text } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { todoDecorations } from "./todo-highlight";

function highlighted(source: string, visibleRanges?: { from: number; to: number }[]): string[] {
  const doc = Text.of(source.split("\n"));
  const texts: string[] = [];
  const ranges = visibleRanges ?? [{ from: 0, to: doc.length }];
  const cursor = todoDecorations(doc, ranges).iter();
  while (cursor.value !== null) {
    texts.push(doc.sliceString(cursor.from, cursor.to));
    cursor.next();
  }
  return texts;
}

describe("todoDecorations", () => {
  it.each([
    ["% TODO: cite this", "% TODO: cite this"],
    ["%% TODO", "%% TODO"],
    ["%TODO:", "%TODO:"],
    ["% FIXME broken", "% FIXME broken"],
    ["Some text. % TODO", "% TODO"],
    ["5% TODO", "% TODO"],
    ["\\\\% TODO", "% TODO"],
  ])("highlights the comment in %j", (line, expected) => {
    expect(highlighted(line)).toEqual([expected]);
  });

  it.each([
    "TODO outside a comment",
    "\\% TODO",
    "% todo",
    "% TODOS",
    "% remember the TODO",
    "% note % TODO",
  ])("leaves %j alone", (line) => {
    expect(highlighted(line)).toEqual([]);
  });

  it("stops at the end of the TODO line", () => {
    expect(highlighted("% TODO: cite this\n% and fix the figure")).toEqual(["% TODO: cite this"]);
  });

  it("highlights only lines that are visible", () => {
    const source = "% TODO one\n% TODO two\n% TODO three";
    expect(highlighted(source, [{ from: 11, to: 21 }])).toEqual(["% TODO two"]);
  });

  it("highlights a line once when it spans two visible ranges", () => {
    expect(
      highlighted("% TODO a very long line", [
        { from: 0, to: 4 },
        { from: 12, to: 23 },
      ]),
    ).toEqual(["% TODO a very long line"]);
  });
});
