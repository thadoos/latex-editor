import { describe, expect, it } from "vitest";
import { anchorPoints, buildKnots, interpolate, orderedAnchors } from "./sync-map";

const anchor = (line: number, page: number, y: number) => ({ line, page, y });
const range = { viewport: 300, max: 1000 };

describe("sync map", () => {
  it("drops anchors that run backwards", () => {
    const anchors = [anchor(1, 1, 100), anchor(2, 2, 700), anchor(3, 1, 120), anchor(4, 1, 140)];
    expect(orderedAnchors(anchors).map((a) => a.line)).toEqual([1, 3, 4]);
  });

  it("clamps stale lines and skips unknown pages", () => {
    const points = anchorPoints(
      [anchor(2, 1, 5), anchor(99, 1, 9), anchor(100, 7, 1)],
      10,
      (line) => line * 20,
      (page, y) => (page === 1 ? y * 2 : null),
    );
    expect(points).toEqual([
      [40, 10],
      [200, 18],
    ]);
  });

  it("pins both ends and aligns a third down between them", () => {
    const knots = buildKnots([[500, 700]], range, range, true);
    expect(knots).toEqual([
      [0, 0],
      [400, 600],
      [1000, 1000],
    ]);
    expect(interpolate(knots, 200, 0)).toBe(300);
    expect(interpolate(knots, 800, 1)).toBe(700);
  });

  it("stops at the first and last line of an unpinned file", () => {
    const knots = buildKnots(
      [
        [400, 600],
        [500, 800],
      ],
      range,
      range,
      false,
    );
    expect(interpolate(knots, 0, 0)).toBe(500);
    expect(interpolate(knots, 900, 1)).toBe(400);
    expect(interpolate([], 5, 0)).toBeNull();
  });

  it("does not divide by zero between equal neighbours", () => {
    expect(
      interpolate(
        [
          [0, 0],
          [10, 20],
          [10, 40],
          [20, 60],
        ],
        10,
        0,
      ),
    ).toBeGreaterThanOrEqual(20);
  });
});
