import { describe, expect, it } from "vitest";
import { clampEditorFontSize, zoomedFontSize } from "./zoom";

describe("editor font size", () => {
  it("steps and clamps", () => {
    expect(zoomedFontSize(13, "in")).toBe(14);
    expect(zoomedFontSize(13, "out")).toBe(12);
    expect(zoomedFontSize(20, "reset")).toBe(13);
    expect(zoomedFontSize(32, "in")).toBe(32);
    expect(zoomedFontSize(8, "out")).toBe(8);
  });

  it("repairs bad values", () => {
    expect(clampEditorFontSize("big")).toBe(13);
    expect(clampEditorFontSize(undefined)).toBe(13);
    expect(clampEditorFontSize(1000)).toBe(32);
    expect(clampEditorFontSize(14.6)).toBe(15);
  });
});
