import { describe, expect, it } from "vitest";
import { leavesInsertMode } from "./vim";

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
