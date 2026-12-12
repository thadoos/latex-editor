import { describe, expect, it, vi } from "vitest";
import { applyAppIcon } from "./app-icon";

describe("applyAppIcon", () => {
  it("sets only the dock icon when there is a dock", () => {
    const dock = { setIcon: vi.fn() };
    const window = { setIcon: vi.fn() };
    applyAppIcon("/icons/xl.png", { dock, windows: [window] });
    expect(dock.setIcon).toHaveBeenCalledExactlyOnceWith("/icons/xl.png");
    expect(window.setIcon).not.toHaveBeenCalled();
  });

  it("sets every window icon when there is no dock", () => {
    const windows = [{ setIcon: vi.fn() }, { setIcon: vi.fn() }];
    applyAppIcon("/icons/braces.png", { dock: undefined, windows });
    for (const window of windows) {
      expect(window.setIcon).toHaveBeenCalledExactlyOnceWith("/icons/braces.png");
    }
  });
});
