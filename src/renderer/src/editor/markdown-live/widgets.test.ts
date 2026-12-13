import { describe, expect, it } from "vitest";
import { BulletWidget, ImageWidget, MathWidget, RuleWidget } from "./widgets";

describe("inline widgets", () => {
  it.each([
    new BulletWidget(),
    new RuleWidget(),
    new MathWidget("x", false),
    new ImageWidget("p.png", "p"),
  ])("lets a click place the cursor: %o", (widget) => {
    expect(widget.ignoreEvent()).toBe(false);
  });
});
