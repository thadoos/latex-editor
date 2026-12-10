import { describe, expect, it, vi } from "vitest";
import { deleteWordInPrompt, leavesInsertMode } from "./vim";

const press = (
  key: string,
  modifiers: Partial<Record<"ctrlKey" | "altKey" | "metaKey", boolean>>,
) => ({
  key,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  ...modifiers,
});

const caret = { hasSelection: false, isMac: false };

describe("leavesInsertMode", () => {
  it.each([
    ["Escape", press("Escape", {})],
    ["Ctrl+[", press("[", { ctrlKey: true })],
    ["Ctrl+C", press("c", { ctrlKey: true })],
  ])("is true for %s", (_, event) => {
    expect(leavesInsertMode(event, caret)).toBe(true);
  });

  it.each([
    ["a plain [", press("[", {})],
    ["a plain c", press("c", {})],
    ["AltGr typing [", press("[", { ctrlKey: true, altKey: true })],
    ["Cmd+C", press("c", { metaKey: true })],
  ])("is false for %s", (_, event) => {
    expect(leavesInsertMode(event, caret)).toBe(false);
  });

  it("leaves Ctrl+C to copy a selection outside macOS", () => {
    const copy = press("c", { ctrlKey: true });

    expect(leavesInsertMode(copy, { hasSelection: true, isMac: false })).toBe(false);
    expect(leavesInsertMode(copy, { hasSelection: true, isMac: true })).toBe(true);
  });
});

function promptInput(value: string, selectionStart = value.length, selectionEnd = selectionStart) {
  const input = {
    value,
    selectionStart,
    selectionEnd,
    setRangeText(replacement: string, start: number, end: number) {
      input.value = input.value.slice(0, start) + replacement + input.value.slice(end);
    },
  };
  return input;
}

const keydown = (key: string, modifiers: Parameters<typeof press>[1] & { shiftKey?: boolean }) => ({
  ...press(key, {}),
  shiftKey: false,
  ...modifiers,
  preventDefault: vi.fn(),
});

describe("deleteWordInPrompt", () => {
  it.each([
    ["s/foo bar", "s/foo "],
    ["foo bar  ", "foo "],
    ["foo \\", "foo "],
    ["caf\u00e9", ""],
    ["", ""],
  ])("turns %j into %j on Ctrl+W", (before, after) => {
    const input = promptInput(before);
    const event = keydown("w", { ctrlKey: true });

    deleteWordInPrompt(event, input);

    expect(input.value).toBe(after);
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it("deletes the word before the caret only", () => {
    const input = promptInput("one two three", 7);

    deleteWordInPrompt(keydown("W", { ctrlKey: true }), input);

    expect(input.value).toBe("one  three");
  });

  it("deletes a selection", () => {
    const input = promptInput("one two", 1, 5);

    deleteWordInPrompt(keydown("w", { ctrlKey: true }), input);

    expect(input.value).toBe("owo");
  });

  it.each([
    ["Cmd+W", keydown("w", { metaKey: true })],
    ["a plain w", keydown("w", {})],
    ["AltGr typing w", keydown("w", { ctrlKey: true, altKey: true })],
    ["Ctrl+Shift+W", keydown("W", { ctrlKey: true, shiftKey: true })],
    ["Ctrl+E", keydown("e", { ctrlKey: true })],
  ])("leaves %s alone", (_, event) => {
    const input = promptInput("one");

    deleteWordInPrompt(event, input);

    expect(input.value).toBe("one");
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
});
