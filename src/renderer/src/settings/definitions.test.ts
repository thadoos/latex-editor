import { describe, expect, it, vi } from "vitest";
import type { AppSettings } from "../../../shared/api";
import { settingDefinitions } from "./definitions";

const SETTINGS: AppSettings = {
  texSource: "managed",
  customTexPath: null,
  theme: "dark",
  sidebarStyle: "opaque",
  interfaceStyle: "flat",
  sidebarCollapsed: false,
  scrollSync: true,
  vimMode: false,
  showHiddenFiles: true,
  editorFontSize: 13,
  updateChannel: "beta",
  appIcon: "xl",
  recentProjects: [],
  trustedFolders: [],
  projectLayouts: {},
};

function definition(id: string) {
  const found = settingDefinitions("darwin").find((setting) => setting.id === id);
  if (found === undefined) {
    throw new Error(`Missing setting ${id}`);
  }
  return found;
}

function apply(id: string, value: string) {
  const actions = { updateSettings: vi.fn(), chooseCustomTex: vi.fn() };
  definition(id).apply(value, actions);
  return actions;
}

describe("settingDefinitions", () => {
  it("lists every setting on macOS", () => {
    expect(settingDefinitions("darwin").map((setting) => setting.id)).toEqual([
      "theme",
      "interface-style",
      "sidebar-style",
      "app-icon",
      "scroll-sync",
      "show-hidden-files",
      "vim-mode",
      "tex-source",
      "update-channel",
    ]);
  });

  it.each(["win32", "linux"] as const)("leaves out the sidebar style on %s", (platform) => {
    expect(settingDefinitions(platform).map((setting) => setting.id)).toEqual([
      "theme",
      "interface-style",
      "app-icon",
      "scroll-sync",
      "show-hidden-files",
      "vim-mode",
      "tex-source",
      "update-channel",
    ]);
  });

  it.each([
    ["theme", ["dark", "light", "system"]],
    ["interface-style", ["cards", "flat"]],
    ["sidebar-style", ["opaque", "translucent"]],
    ["app-icon", ["braces", "xl"]],
    ["tex-source", ["auto", "custom", "managed"]],
    ["update-channel", ["beta", "stable"]],
    ["scroll-sync", ["off", "on"]],
    ["show-hidden-files", ["off", "on"]],
    ["vim-mode", ["off", "on"]],
  ])("offers the choices for %s", (id, values) => {
    expect(
      definition(id)
        .options.map((option) => option.value)
        .sort(),
    ).toEqual(values);
  });

  it.each([
    ["theme", "dark"],
    ["interface-style", "flat"],
    ["sidebar-style", "opaque"],
    ["app-icon", "xl"],
    ["tex-source", "managed"],
    ["update-channel", "beta"],
    ["vim-mode", "off"],
  ])("reads the current value of %s", (id, value) => {
    expect(definition(id).value(SETTINGS)).toBe(value);
  });

  it.each([
    ["theme", "light", { theme: "light" }],
    ["interface-style", "cards", { interfaceStyle: "cards" }],
    ["interface-style", "flat", { interfaceStyle: "flat" }],
    ["sidebar-style", "translucent", { sidebarStyle: "translucent" }],
    ["app-icon", "braces", { appIcon: "braces" }],
    ["tex-source", "auto", { texSource: "auto" }],
    ["tex-source", "managed", { texSource: "managed" }],
    ["update-channel", "stable", { updateChannel: "stable" }],
    ["scroll-sync", "off", { scrollSync: false }],
    ["scroll-sync", "on", { scrollSync: true }],
    ["show-hidden-files", "on", { showHiddenFiles: true }],
    ["show-hidden-files", "off", { showHiddenFiles: false }],
    ["vim-mode", "on", { vimMode: true }],
    ["vim-mode", "off", { vimMode: false }],
  ])("saves %s set to %s", (id, value, patch) => {
    const actions = apply(id, value);

    expect(actions.updateSettings).toHaveBeenCalledExactlyOnceWith(patch);
    expect(actions.chooseCustomTex).not.toHaveBeenCalled();
  });

  it("asks for a folder when the custom TeX installation is chosen", () => {
    const actions = apply("tex-source", "custom");

    expect(actions.chooseCustomTex).toHaveBeenCalledOnce();
    expect(actions.updateSettings).not.toHaveBeenCalled();
  });
});
