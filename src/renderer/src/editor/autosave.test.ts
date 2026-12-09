import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DebouncedSaver } from "./autosave";

describe("DebouncedSaver", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("saves once, delay after the last edit, per file", async () => {
    const save = vi.fn(() => Promise.resolve());
    const saver = new DebouncedSaver(1000, save);
    saver.schedule("a.tex");
    await vi.advanceTimersByTimeAsync(600);
    saver.schedule("a.tex");
    saver.schedule("b.tex");
    await vi.advanceTimersByTimeAsync(999);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save.mock.calls).toEqual([["a.tex"], ["b.tex"]]);
  });

  it("flushAll saves pending files immediately and waits for in-flight saves", async () => {
    let finishSlowSave: () => void = () => undefined;
    const save = vi.fn(
      (path: string) =>
        new Promise<void>((resolve) => {
          if (path === "slow.tex") {
            finishSlowSave = resolve;
          } else {
            resolve();
          }
        }),
    );
    const saver = new DebouncedSaver(1000, save);
    saver.schedule("slow.tex");
    await vi.advanceTimersByTimeAsync(1000);
    saver.schedule("fast.tex");
    let flushed = false;
    const flush = saver.flushAll().then(() => {
      flushed = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledWith("fast.tex");
    expect(flushed).toBe(false);
    finishSlowSave();
    await flush;
    expect(flushed).toBe(true);
  });

  it("cancel drops a pending save", async () => {
    const save = vi.fn(() => Promise.resolve());
    const saver = new DebouncedSaver(1000, save);
    saver.schedule("a.tex");
    saver.cancel("a.tex");
    await vi.advanceTimersByTimeAsync(2000);
    expect(save).not.toHaveBeenCalled();
  });
});
