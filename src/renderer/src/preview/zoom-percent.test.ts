import { describe, expect, it } from "vitest";
import {
  MAX_ZOOM_PERCENT,
  MIN_ZOOM_PERCENT,
  clampZoomPercent,
  parseZoomPercent,
} from "./zoom-percent";

describe("parseZoomPercent", () => {
  it("accepts digits with an optional percent sign and whitespace", () => {
    expect(parseZoomPercent("150")).toBe(150);
    expect(parseZoomPercent("150%")).toBe(150);
    expect(parseZoomPercent(" 75 % ")).toBe(75);
    expect(parseZoomPercent("99.6%")).toBe(100);
  });

  it("rejects text that is not a positive percentage", () => {
    expect(parseZoomPercent("abc")).toBeNull();
    expect(parseZoomPercent("")).toBeNull();
    expect(parseZoomPercent("0")).toBeNull();
    expect(parseZoomPercent("-50")).toBeNull();
    expect(parseZoomPercent("%")).toBeNull();
    expect(parseZoomPercent("10 0")).toBeNull();
  });

  it("clamps to the supported range", () => {
    expect(parseZoomPercent("99999")).toBe(MAX_ZOOM_PERCENT);
    expect(parseZoomPercent("1")).toBe(MIN_ZOOM_PERCENT);
  });
});

describe("clampZoomPercent", () => {
  it("keeps values inside the range", () => {
    expect(clampZoomPercent(100)).toBe(100);
    expect(clampZoomPercent(5)).toBe(MIN_ZOOM_PERCENT);
    expect(clampZoomPercent(5000)).toBe(MAX_ZOOM_PERCENT);
  });
});
