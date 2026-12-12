import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revealWindowButtonsOnHover } from "./window-buttons";

function setup() {
  let cursor = { x: 900, y: 600 };
  let fullScreen = false;
  let destroyed = false;
  let close: () => void = vi.fn();
  const setWindowButtonVisibility = vi.fn();
  const onSpaceTaken = vi.fn();
  revealWindowButtonsOnHover(
    {
      getContentBounds: () => ({ x: 200, y: 100, width: 1000, height: 700 }),
      isFullScreen: () => fullScreen,
      isDestroyed: () => destroyed,
      setWindowButtonVisibility,
      once: (_event, listener) => {
        close = listener;
      },
    },
    () => cursor,
    onSpaceTaken,
  );
  return {
    setWindowButtonVisibility,
    onSpaceTaken,
    moveTo: (x: number, y: number) => {
      cursor = { x, y };
      vi.advanceTimersByTime(100);
    },
    enterFullScreen: () => {
      fullScreen = true;
      vi.advanceTimersByTime(100);
    },
    close: () => {
      destroyed = true;
      close();
    },
  };
}

describe("revealWindowButtonsOnHover", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("hides the buttons at once while the cursor is elsewhere", () => {
    const { setWindowButtonVisibility } = setup();
    expect(setWindowButtonVisibility).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("shows the buttons only while the cursor is in the top left corner", () => {
    const { setWindowButtonVisibility, moveTo } = setup();
    moveTo(216, 113);
    expect(setWindowButtonVisibility).toHaveBeenLastCalledWith(true);
    moveTo(216, 147);
    expect(setWindowButtonVisibility).toHaveBeenLastCalledWith(false);
  });

  it.each([
    ["left of the window", 199, 113],
    ["above the window", 216, 99],
    ["right of the corner", 291, 113],
    ["below the corner", 216, 146],
  ])("keeps the buttons hidden %s", (_place, x, y) => {
    const { setWindowButtonVisibility, moveTo } = setup();
    moveTo(x, y);
    expect(setWindowButtonVisibility).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("only updates the window when the visibility changes", () => {
    const { setWindowButtonVisibility, moveTo } = setup();
    moveTo(216, 113);
    moveTo(230, 113);
    expect(setWindowButtonVisibility).toHaveBeenCalledTimes(2);
  });

  it("leaves the buttons visible in full screen, where macOS manages them", () => {
    const { setWindowButtonVisibility, enterFullScreen } = setup();
    enterFullScreen();
    expect(setWindowButtonVisibility).toHaveBeenLastCalledWith(true);
  });

  it("reports when the buttons take up the corner of the page", () => {
    const { onSpaceTaken, moveTo } = setup();
    moveTo(216, 113);
    expect(onSpaceTaken).toHaveBeenLastCalledWith(true);
    moveTo(900, 600);
    expect(onSpaceTaken).toHaveBeenLastCalledWith(false);
  });

  it("reports the corner as free in full screen, where the buttons leave the page", () => {
    const { onSpaceTaken, moveTo, enterFullScreen } = setup();
    moveTo(216, 113);
    enterFullScreen();
    expect(onSpaceTaken).toHaveBeenLastCalledWith(false);
  });

  it("stops watching once the window closes", () => {
    const { setWindowButtonVisibility, moveTo, close } = setup();
    close();
    moveTo(216, 113);
    expect(setWindowButtonVisibility).toHaveBeenCalledExactlyOnceWith(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
