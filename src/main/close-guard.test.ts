import { describe, expect, it, vi } from "vitest";
import { guardWindowClose } from "./close-guard";

function setup({
  unsaved = [] as readonly string[] | null,
  discard = false,
  quitting = false,
} = {}) {
  let onClose: (event: { preventDefault(): void }) => void = () => undefined;
  let closed = false;
  const attemptClose = () => {
    const preventDefault = vi.fn();
    onClose({ preventDefault });
    closed = preventDefault.mock.calls.length === 0;
  };
  const window = {
    on: (_event: "close", listener: typeof onClose) => {
      onClose = listener;
    },
    close: vi.fn(attemptClose),
  };
  const options = {
    window,
    flush: vi.fn(() => Promise.resolve(unsaved)),
    confirmDiscard: vi.fn(() => Promise.resolve(discard)),
    isQuitting: () => quitting,
    quit: vi.fn(attemptClose),
    cancelQuit: vi.fn(),
  };
  guardWindowClose(options);
  const requestClose = async () => {
    attemptClose();
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { ...options, requestClose, isClosed: () => closed };
}

describe("guardWindowClose", () => {
  it("flushes before letting the window close", async () => {
    const guard = setup();

    await guard.requestClose();

    expect(guard.flush).toHaveBeenCalledTimes(1);
    expect(guard.confirmDiscard).not.toHaveBeenCalled();
    expect(guard.isClosed()).toBe(true);
  });

  it("resumes a quit that it interrupted", async () => {
    const guard = setup({ quitting: true });

    await guard.requestClose();

    expect(guard.quit).toHaveBeenCalled();
    expect(guard.window.close).not.toHaveBeenCalled();
    expect(guard.isClosed()).toBe(true);
  });

  it("stays open when edits cannot be saved and the user cancels", async () => {
    const guard = setup({ unsaved: ["main.tex"] });

    await guard.requestClose();

    expect(guard.confirmDiscard).toHaveBeenCalledWith(["main.tex"]);
    expect(guard.cancelQuit).toHaveBeenCalled();
    expect(guard.isClosed()).toBe(false);
  });

  it("closes when the user accepts losing the edits", async () => {
    const guard = setup({ unsaved: ["main.tex"], discard: true });

    await guard.requestClose();

    expect(guard.isClosed()).toBe(true);
  });

  it("asks before closing when the editor does not answer", async () => {
    const guard = setup({ unsaved: null });

    await guard.requestClose();

    expect(guard.confirmDiscard).toHaveBeenCalledWith(null);
    expect(guard.isClosed()).toBe(false);
  });

  it("ignores repeated close requests while flushing", async () => {
    const guard = setup();

    void guard.requestClose();
    await guard.requestClose();

    expect(guard.flush).toHaveBeenCalledTimes(1);
  });
});
