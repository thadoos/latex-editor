import { describe, expect, it } from "vitest";
import { isShiftedZoomIn } from "./zoom-keys";

const keys = { key: "+", metaKey: true, ctrlKey: false, shiftKey: true, altKey: false };

describe("isShiftedZoomIn", () => {
  it("matches Cmd+Shift+= only", () => {
    expect(isShiftedZoomIn(keys)).toBe(true);
    expect(isShiftedZoomIn({ ...keys, key: "=" })).toBe(true);
    expect(isShiftedZoomIn({ ...keys, key: "=", shiftKey: false })).toBe(false);
    expect(isShiftedZoomIn({ ...keys, metaKey: false })).toBe(false);
    expect(isShiftedZoomIn({ ...keys, altKey: true })).toBe(false);
  });
});
