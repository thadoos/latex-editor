import { describe, expect, it } from "vitest";
import { commandDefinitions, formatAccelerator, shortcutGroups } from "./commands";

const PLATFORMS = ["darwin", "win32", "linux"] as const;
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

const menuKeys = (platform: string) =>
  Object.values(commandDefinitions(platform)).flatMap(({ accelerator }) =>
    accelerator === undefined ? [] : [formatAccelerator(accelerator, platform)],
  );

const listedKeys = (platform: string) =>
  shortcutGroups(platform).flatMap((group) => group.shortcuts.map((shortcut) => shortcut.keys));

describe("commandDefinitions", () => {
  it.each(PLATFORMS)("opens the command palette with CmdOrCtrl+K on %s", (platform) => {
    expect(commandDefinitions(platform)["command-palette"].accelerator).toBe("CmdOrCtrl+K");
  });

  it.each(PLATFORMS)("opens source control with CmdOrCtrl+Alt+G on %s", (platform) => {
    expect(commandDefinitions(platform)["show-source-control"]).toEqual({
      label: "Source Control",
      accelerator: "CmdOrCtrl+Alt+G",
    });
  });

  it.each(PLATFORMS)("gives no two menu commands the same accelerator on %s", (platform) => {
    const keys = menuKeys(platform);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it.each(PLATFORMS)("keeps menu commands off the tab digits on %s", (platform) => {
    const prefix = platform === "darwin" ? "⌘" : "Ctrl+";
    const digits = DIGITS.map((digit) => `${prefix}${String(digit)}`);

    expect(menuKeys(platform).filter((keys) => digits.includes(keys))).toEqual([]);
  });
});

describe("formatAccelerator", () => {
  it.each([
    ["CmdOrCtrl+K", "⌘K"],
    ["CmdOrCtrl+Shift+F", "⇧⌘F"],
    ["CmdOrCtrl+Alt+J", "⌥⌘J"],
    ["CmdOrCtrl+Shift+Alt+Ctrl+K", "⌃⌥⇧⌘K"],
    ["CmdOrCtrl+Enter", "⌘↩"],
    ["CmdOrCtrl+,", "⌘,"],
    ["Enter", "↩"],
  ])("writes %s as %s on macOS", (accelerator, expected) => {
    expect(formatAccelerator(accelerator, "darwin")).toBe(expected);
  });

  it.each([
    ["CmdOrCtrl+K", "Ctrl+K"],
    ["CmdOrCtrl+Shift+F", "Ctrl+Shift+F"],
    ["CmdOrCtrl+Alt+1", "Ctrl+Alt+1"],
  ])("writes %s as %s elsewhere", (accelerator, expected) => {
    expect(formatAccelerator(accelerator, "win32")).toBe(expected);
    expect(formatAccelerator(accelerator, "linux")).toBe(expected);
  });
});

describe("shortcutGroups", () => {
  it.each(PLATFORMS)("groups the shortcuts by area on %s", (platform) => {
    expect(shortcutGroups(platform).map((group) => group.title)).toEqual([
      "File",
      "Edit",
      "View",
      "Build",
      "Tabs",
    ]);
  });

  it.each(PLATFORMS)("lists every menu accelerator on %s", (platform) => {
    expect(listedKeys(platform)).toEqual(expect.arrayContaining(menuKeys(platform)));
  });

  it("includes the shortcuts that are not menu items on macOS", () => {
    expect(listedKeys("darwin")).toEqual(expect.arrayContaining(["⌘S", "⌘G", "⇧⌘G", "⌘1–9"]));
  });

  it.each(["win32", "linux"] as const)(
    "includes the shortcuts that are not menu items on %s",
    (platform) => {
      expect(listedKeys(platform)).toEqual(
        expect.arrayContaining(["Ctrl+S", "Ctrl+G", "Ctrl+Shift+G", "Ctrl+1–9"]),
      );
    },
  );

  it.each([
    ["darwin", ["⌃Tab", "⌃⇧Tab"]],
    ["win32", ["Ctrl+Tab", "Ctrl+Shift+Tab"]],
    ["linux", ["Ctrl+Tab", "Ctrl+Shift+Tab"]],
  ])("lists the tab switcher with the physical Ctrl key on %s", (platform, keys) => {
    const tabs = shortcutGroups(platform).find((group) => group.title === "Tabs");

    expect(tabs?.shortcuts.map((shortcut) => shortcut.keys)).toEqual(expect.arrayContaining(keys));
  });

  it("lists the zoom shortcuts", () => {
    expect(listedKeys("darwin")).toEqual(expect.arrayContaining(["⌘=", "⌘-", "⌘0"]));
  });

  it.each(PLATFORMS)("toggles hidden files with CmdOrCtrl+Shift+. on %s", (platform) => {
    expect(commandDefinitions(platform)["toggle-hidden-files"]).toEqual({
      label: "Toggle Hidden Files",
      accelerator: "CmdOrCtrl+Shift+.",
    });
  });

  it.each(PLATFORMS)("saves a PDF with CmdOrCtrl+Shift+S on %s", (platform) => {
    expect(commandDefinitions(platform)["save-pdf"]).toEqual({
      label: "Save PDF As…",
      accelerator: "CmdOrCtrl+Shift+S",
    });
  });

  it.each(PLATFORMS)("never reuses a shortcut on %s", (platform) => {
    const keys = listedKeys(platform);

    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("the reading view shortcut", () => {
  it.each([
    ["darwin", "CmdOrCtrl+E"],
    ["win32", "CmdOrCtrl+Shift+E"],
    ["linux", "CmdOrCtrl+Shift+E"],
  ])("on %s avoids Vim's Ctrl+E", (platform, accelerator) => {
    expect(commandDefinitions(platform)["toggle-markdown-reading"].accelerator).toBe(accelerator);
  });
});
