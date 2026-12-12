import { describe, expect, it } from "vitest";
import { createModalStack } from "./modal-stack";

describe("createModalStack", () => {
  it("treats the most recently pushed modal as the top", () => {
    const stack = createModalStack();
    const outer = Symbol("outer");
    const inner = Symbol("inner");
    stack.push(outer);
    stack.push(inner);
    expect(stack.isTop(inner)).toBe(true);
    expect(stack.isTop(outer)).toBe(false);
  });

  it("promotes the previous modal when the top is removed", () => {
    const stack = createModalStack();
    const outer = Symbol("outer");
    const inner = Symbol("inner");
    stack.push(outer);
    stack.push(inner);
    stack.remove(inner);
    expect(stack.isTop(outer)).toBe(true);
  });

  it("does not duplicate a modal pushed twice", () => {
    const stack = createModalStack();
    const only = Symbol("only");
    stack.push(only);
    stack.push(only);
    stack.remove(only);
    expect(stack.isTop(only)).toBe(false);
  });

  it("reports nothing as top when empty", () => {
    expect(createModalStack().isTop(Symbol("none"))).toBe(false);
  });
});
