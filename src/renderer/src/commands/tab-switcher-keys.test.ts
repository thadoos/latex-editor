import { describe, expect, it, vi } from "vitest";
import type { WorkspaceDialog } from "../workspace/workspace";
import { attachTabSwitcherKeys } from "./tab-switcher-keys";

function setup(dialog: WorkspaceDialog = null, blocked = false) {
  const target = new EventTarget();
  const state = { dialog };
  const stepTabSwitcher = vi.fn(() => {
    state.dialog = "tab-switcher";
  });
  const setDialog = vi.fn((next: WorkspaceDialog) => {
    state.dialog = next;
  });
  const commit = vi.fn();
  const detach = attachTabSwitcherKeys(
    target,
    { getSnapshot: () => state, stepTabSwitcher, setDialog },
    { isBlocked: () => blocked, commit },
  );
  const send = (type: string, init: Partial<KeyboardEvent> = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      ...init,
    });
    target.dispatchEvent(event);
    return event;
  };
  return { send, stepTabSwitcher, setDialog, commit, detach };
}

const CTRL_TAB = { key: "Tab", ctrlKey: true };
const RELEASE = { key: "Control" };

describe("attachTabSwitcherKeys", () => {
  it("switches on a press and release that happen before anything renders", () => {
    const keys = setup();

    const press = keys.send("keydown", CTRL_TAB);
    keys.send("keyup", RELEASE);

    expect(press.defaultPrevented).toBe(true);
    expect(keys.stepTabSwitcher).toHaveBeenCalledWith(false);
    expect(keys.commit).toHaveBeenCalledOnce();
  });

  it("steps backwards with Shift", () => {
    const keys = setup();

    keys.send("keydown", { ...CTRL_TAB, shiftKey: true });

    expect(keys.stepTabSwitcher).toHaveBeenCalledWith(true);
  });

  it.each([
    ["plain Tab", { key: "Tab" }],
    ["Cmd+Tab", { key: "Tab", metaKey: true }],
    ["Ctrl+Alt+Tab", { ...CTRL_TAB, altKey: true }],
    ["Ctrl+Cmd+Tab", { ...CTRL_TAB, metaKey: true }],
  ])("ignores %s", (_, init) => {
    const keys = setup();

    const press = keys.send("keydown", init);

    expect(press.defaultPrevented).toBe(false);
    expect(keys.stepTabSwitcher).not.toHaveBeenCalled();
  });

  it.each([
    ["a dialog", setup.bind(null, "search", false)],
    ["a popup", setup.bind(null, null, true)],
  ])("leaves Ctrl+Tab alone while %s is open", (_, create) => {
    const keys = create();

    const press = keys.send("keydown", CTRL_TAB);

    expect(press.defaultPrevented).toBe(false);
    expect(keys.stepTabSwitcher).not.toHaveBeenCalled();
  });

  it("keeps stepping while its own popup counts as a popup", () => {
    const keys = setup("tab-switcher", true);

    keys.send("keydown", CTRL_TAB);

    expect(keys.stepTabSwitcher).toHaveBeenCalledOnce();
  });

  it("ignores releasing Ctrl when closed or while the other Ctrl is held", () => {
    const closed = setup();
    closed.send("keyup", RELEASE);
    const held = setup("tab-switcher");
    held.send("keyup", { ...RELEASE, ctrlKey: true });

    expect(closed.commit).not.toHaveBeenCalled();
    expect(held.commit).not.toHaveBeenCalled();
  });

  it("cancels when the window loses focus", () => {
    const keys = setup("tab-switcher");

    keys.send("blur");

    expect(keys.setDialog).toHaveBeenCalledWith(null);
    expect(keys.commit).not.toHaveBeenCalled();
  });

  it("leaves other dialogs open on window blur", () => {
    const keys = setup("settings");

    keys.send("blur");

    expect(keys.setDialog).not.toHaveBeenCalled();
  });

  it("stops listening once detached", () => {
    const keys = setup();
    keys.detach();

    keys.send("keydown", CTRL_TAB);

    expect(keys.stepTabSwitcher).not.toHaveBeenCalled();
  });
});
