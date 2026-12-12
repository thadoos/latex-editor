import { describe, expect, it } from "vitest";
import { tabTrapTarget } from "./tab-trap";

describe("tabTrapTarget", () => {
  it("wraps forward from the last item to the first", () => {
    expect(tabTrapTarget(3, 2, false)).toBe(0);
  });

  it("lets the browser move forward inside the list", () => {
    expect(tabTrapTarget(3, 0, false)).toBeNull();
    expect(tabTrapTarget(3, 1, false)).toBeNull();
  });

  it("wraps backward from the first item to the last", () => {
    expect(tabTrapTarget(3, 0, true)).toBe(2);
  });

  it("lets the browser move backward inside the list", () => {
    expect(tabTrapTarget(3, 2, true)).toBeNull();
  });

  it("pulls focus in when it is outside the list", () => {
    expect(tabTrapTarget(3, -1, false)).toBe(0);
    expect(tabTrapTarget(3, -1, true)).toBe(2);
  });

  it("has no target for an empty list", () => {
    expect(tabTrapTarget(0, -1, false)).toBeNull();
  });
});
