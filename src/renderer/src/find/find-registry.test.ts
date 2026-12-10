import { describe, expect, it } from "vitest";
import { FindRegistry, type FindKind, type FindTarget } from "./find-registry";

function target(kind: FindKind, visible = true) {
  const element = Object.assign(new EventTarget(), {
    visible,
    checkVisibility: () => element.visible,
  });
  const result: FindTarget = {
    kind,
    element: element as unknown as HTMLElement,
    open: () => undefined,
    next: () => undefined,
    previous: () => undefined,
  };
  return { result, element, click: () => element.dispatchEvent(new Event("pointerdown")) };
}

describe("FindRegistry", () => {
  it("prefers the editor side, then the preview, before anything was used", () => {
    const registry = new FindRegistry();
    const preview = target("preview");
    const editor = target("editor");
    registry.register(preview.result);
    expect(registry.current()).toBe(preview.result);
    registry.register(editor.result);
    expect(registry.current()).toBe(editor.result);
  });

  it("returns the last pane that was clicked", () => {
    const registry = new FindRegistry();
    const editor = target("editor");
    const preview = target("preview");
    registry.register(editor.result);
    registry.register(preview.result);
    preview.click();
    expect(registry.current()).toBe(preview.result);
  });

  it("falls back when the last pane is hidden or gone", () => {
    const registry = new FindRegistry();
    const editor = target("editor");
    const preview = target("preview");
    registry.register(editor.result);
    const unregister = registry.register(preview.result);
    preview.click();
    preview.element.visible = false;
    expect(registry.current()).toBe(editor.result);
    preview.element.visible = true;
    unregister();
    expect(registry.current()).toBe(editor.result);
  });
});
