import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeProject } from "../test-support";
import {
  AppSettingsStore,
  DEFAULT_APP_SETTINGS,
  parseAppSettings,
  sanitiseSettingsPatch,
} from "./app-settings";

describe("parseAppSettings", () => {
  it("parses the editor font size", () => {
    expect(parseAppSettings("{}").editorFontSize).toBe(13);
    expect(parseAppSettings('{"editorFontSize":99}').editorFontSize).toBe(32);
    expect(sanitiseSettingsPatch({ editorFontSize: 16 })).toEqual({ editorFontSize: 16 });
  });

  it("turns scroll sync on unless explicitly disabled", () => {
    expect(parseAppSettings("{}").scrollSync).toBe(true);
    expect(parseAppSettings('{"scrollSync":false}').scrollSync).toBe(false);
    expect(sanitiseSettingsPatch({ scrollSync: false })).toEqual({ scrollSync: false });
  });

  it("turns vim mode on only when explicitly enabled", () => {
    expect(parseAppSettings("{}").vimMode).toBe(false);
    expect(parseAppSettings('{"vimMode":true}').vimMode).toBe(true);
    expect(sanitiseSettingsPatch({ vimMode: true })).toEqual({ vimMode: true });
  });

  it("shows hidden files unless explicitly disabled", () => {
    expect(DEFAULT_APP_SETTINGS.showHiddenFiles).toBe(true);
    expect(parseAppSettings("{}").showHiddenFiles).toBe(true);
    expect(parseAppSettings('{"showHiddenFiles":false}').showHiddenFiles).toBe(false);
    expect(parseAppSettings('{"showHiddenFiles":"no"}').showHiddenFiles).toBe(true);
    expect(sanitiseSettingsPatch({ showHiddenFiles: false })).toEqual({ showHiddenFiles: false });
  });

  it("uses the cards interface style unless flat is chosen", () => {
    expect(parseAppSettings("{}").interfaceStyle).toBe("cards");
    expect(parseAppSettings('{"interfaceStyle":"flat"}').interfaceStyle).toBe("flat");
    expect(sanitiseSettingsPatch({ interfaceStyle: "flat" })).toEqual({ interfaceStyle: "flat" });
    expect(sanitiseSettingsPatch({ interfaceStyle: "boxes" })).toEqual({
      interfaceStyle: "cards",
    });
  });

  it("uses the xl app icon unless braces is chosen", () => {
    expect(parseAppSettings("{}").appIcon).toBe("xl");
    expect(parseAppSettings('{"appIcon":"braces"}').appIcon).toBe("braces");
    expect(sanitiseSettingsPatch({ appIcon: "braces" })).toEqual({ appIcon: "braces" });
    expect(sanitiseSettingsPatch({ appIcon: "star" })).toEqual({ appIcon: "xl" });
  });

  it("keeps valid values and replaces invalid ones with defaults", () => {
    const parsed = parseAppSettings(
      JSON.stringify({
        texSource: "custom",
        customTexPath: "/opt/tex/bin",
        theme: "neon",
        sidebarStyle: "glass",
        interfaceStyle: "boxes",
        sidebarCollapsed: "yes",
        updateChannel: "beta",
        recentProjects: ["/a", 3, "/b"],
        projectLayouts: {
          "/a": {
            sidebarWidth: 9999,
            editorFraction: 0.3,
            viewMode: "preview",
            markdownMode: "live" as const,
            markdownEditMode: "live" as const,
            openPaths: ["main.tex", 1],
          },
          "/b": "broken",
        },
      }),
    );
    expect(parsed).toEqual({
      texSource: "custom",
      customTexPath: "/opt/tex/bin",
      theme: "system",
      sidebarStyle: "translucent",
      interfaceStyle: "cards",
      appIcon: "xl",
      sidebarCollapsed: false,
      scrollSync: true,
      vimMode: false,
      showHiddenFiles: true,
      editorFontSize: 13,
      updateChannel: "beta",
      recentProjects: ["/a", "/b"],
      trustedFolders: [],
      projectLayouts: {
        "/a": {
          sidebarWidth: 480,
          editorFraction: 0.3,
          viewMode: "preview",
          markdownMode: "live" as const,
          markdownEditMode: "live" as const,
          openPaths: ["main.tex"],
          activePath: null,
        },
      },
    });
  });

  it("falls back to defaults for unreadable JSON", () => {
    expect(parseAppSettings("{")).toEqual(DEFAULT_APP_SETTINGS);
  });
});

describe("sanitiseSettingsPatch", () => {
  it("returns only renderer-editable keys with validated values", () => {
    expect(
      sanitiseSettingsPatch({
        theme: "light",
        sidebarStyle: "opaque",
        sidebarCollapsed: true,
        updateChannel: "nightly",
        evil: true,
      }),
    ).toEqual({
      theme: "light",
      sidebarStyle: "opaque",
      sidebarCollapsed: true,
      updateChannel: "stable",
    });
    expect(sanitiseSettingsPatch(null)).toEqual({});
  });

  it("never lets the renderer choose executable paths or recent projects", () => {
    expect(
      sanitiseSettingsPatch({
        texSource: "custom",
        customTexPath: "/tmp/evil",
        recentProjects: ["/etc"],
      }),
    ).toEqual({});
    expect(sanitiseSettingsPatch({ texSource: "managed" })).toEqual({ texSource: "managed" });
  });
});

describe("AppSettingsStore", () => {
  it("persists updates and keeps recent projects unique and newest first", async () => {
    const dir = await makeProject({});
    const path = join(dir, "nested", "settings.json");
    const store = new AppSettingsStore(path);
    await store.load();
    await store.addRecentProject("/a");
    await store.addRecentProject("/b");
    await store.addRecentProject("/a");
    expect(store.current.recentProjects).toEqual(["/a", "/b"]);
    const reloaded = parseAppSettings(await readFile(path, "utf8"));
    expect(reloaded.recentProjects).toEqual(["/a", "/b"]);
  });

  it("forgets a project along with its saved layout", async () => {
    const dir = await makeProject({});
    const path = join(dir, "settings.json");
    const store = new AppSettingsStore(path);
    await store.load();
    const layout = {
      sidebarWidth: 220,
      editorFraction: 0.5,
      viewMode: "split" as const,
      markdownMode: "live" as const,
      markdownEditMode: "live" as const,
      openPaths: ["main.tex"],
      activePath: "main.tex",
    };
    await store.addRecentProject("/a");
    await store.addRecentProject("/b");
    await store.saveLayout("/a", layout);
    await store.saveLayout("/b", layout);
    await store.forgetProject("/a");
    const reloaded = parseAppSettings(await readFile(path, "utf8"));
    expect(reloaded.recentProjects).toEqual(["/b"]);
    expect(reloaded.projectLayouts).toEqual({ "/b": layout });
  });

  it("merges renderer layouts per project without restoring forgotten ones", async () => {
    const dir = await makeProject({});
    const store = new AppSettingsStore(join(dir, "settings.json"));
    await store.load();
    const layout = {
      sidebarWidth: 220,
      editorFraction: 0.5,
      viewMode: "split" as const,
      markdownMode: "live" as const,
      markdownEditMode: "live" as const,
      openPaths: [],
      activePath: null,
    };
    await store.saveLayout("/a", layout);
    await store.saveLayout("/b", layout);
    await store.forgetProject("/a");
    await store.applyRendererPatch({ projectLayouts: { "/c": layout } });
    expect(store.current.projectLayouts).toEqual({ "/b": layout, "/c": layout });
  });

  it("keeps the saved layout when only the recent entry is removed", async () => {
    const dir = await makeProject({});
    const store = new AppSettingsStore(join(dir, "settings.json"));
    await store.load();
    const layout = {
      sidebarWidth: 220,
      editorFraction: 0.5,
      viewMode: "split" as const,
      markdownMode: "live" as const,
      markdownEditMode: "live" as const,
      openPaths: [],
      activePath: null,
    };
    await store.addRecentProject("/a");
    await store.saveLayout("/a", layout);
    await store.removeRecentProject("/a");
    expect(store.current.recentProjects).toEqual([]);
    expect(store.current.projectLayouts).toEqual({ "/a": layout });
  });
});

describe("markdown mode in a project layout", () => {
  const parse = (layout: object) =>
    parseAppSettings(JSON.stringify({ projectLayouts: { "/a": layout } })).projectLayouts["/a"];

  it("defaults to live when missing or unknown", () => {
    expect(parse({})).toMatchObject({ markdownMode: "live", markdownEditMode: "live" });
    expect(parse({ markdownMode: "x", markdownEditMode: "reading" })).toMatchObject({
      markdownMode: "live",
      markdownEditMode: "live",
    });
  });

  it("keeps stored modes", () => {
    expect(parse({ markdownMode: "reading", markdownEditMode: "source" })).toMatchObject({
      markdownMode: "reading",
      markdownEditMode: "source",
    });
  });
});
