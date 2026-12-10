import { beforeEach, describe, expect, it } from "vitest";
import { QUIET_MS, ScrollSync, type SyncSurfaces } from "./scroll-sync";

let time = 0;
let frames: (() => void)[] = [];
const flush = () => {
  while (frames.length > 0) {
    frames.shift()?.();
  }
};
const box = () => ({ scrollTop: 0, scrollHeight: 1300, clientHeight: 300 });
let editor = box();
let preview = box();
let points: ReturnType<SyncSurfaces["points"]> = null;
const make = () =>
  new ScrollSync(
    { box: (side) => (side === "editor" ? editor : preview), points: () => points },
    (run) => frames.push(run),
    () => time,
  );

describe("ScrollSync", () => {
  beforeEach(() => {
    time = 0;
    frames = [];
    editor = box();
    preview = box();
    points = { points: [[500, 700]], pinEnds: true };
  });

  it("moves the follower and ignores its echo", () => {
    const sync = make();
    editor.scrollTop = 200;
    sync.scrolled("editor");
    flush();
    expect(preview.scrollTop).toBe(300);
    preview.scrollTop = 310;
    sync.scrolled("preview");
    flush();
    expect(editor.scrollTop).toBe(200);
    time = QUIET_MS + 1;
    preview.scrollTop = 600;
    sync.scrolled("preview");
    flush();
    expect(editor.scrollTop).toBe(400);
  });

  it("ignores scrolls from a quiet side but still follows a jump", () => {
    const sync = make();
    sync.quiet("editor");
    editor.scrollTop = 200;
    sync.scrolled("editor");
    flush();
    expect(preview.scrollTop).toBe(0);
    sync.jump();
    flush();
    expect(preview.scrollTop).toBe(300);
  });

  it("does nothing without anchors or after destroy", () => {
    points = null;
    const sync = make();
    editor.scrollTop = 200;
    sync.scrolled("editor");
    flush();
    expect(preview.scrollTop).toBe(0);
    points = { points: [[500, 700]], pinEnds: true };
    sync.destroy();
    sync.jump();
    flush();
    expect(preview.scrollTop).toBe(0);
  });
});
