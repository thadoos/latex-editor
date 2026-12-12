import type { AppSettings, LatexAppApi } from "../../../shared/api";

export type SettingId =
  | "theme"
  | "interface-style"
  | "sidebar-style"
  | "app-icon"
  | "scroll-sync"
  | "vim-mode"
  | "show-hidden-files"
  | "tex-source"
  | "update-channel";

export interface SettingActions {
  readonly updateSettings: (patch: Parameters<LatexAppApi["updateSettings"]>[0]) => void;
  readonly chooseCustomTex: () => void;
}

export interface SettingOption<Value extends string = string> {
  readonly value: Value;
  readonly label: string;
  readonly hint?: string;
}

export interface SettingDefinition {
  readonly id: SettingId;
  readonly label: string;
  readonly hint: string;
  readonly options: readonly SettingOption[];
  readonly value: (settings: AppSettings) => string;
  readonly apply: (value: string, actions: SettingActions) => void;
}

interface TypedSetting<Value extends string> {
  readonly id: SettingId;
  readonly label: string;
  readonly hint: string;
  readonly options: readonly SettingOption<Value>[];
  readonly value: (settings: AppSettings) => Value;
  readonly apply: (value: Value, actions: SettingActions) => void;
}

function defineSetting<Value extends string>(setting: TypedSetting<Value>): SettingDefinition {
  return {
    ...setting,
    apply: (value, actions) => {
      const option = setting.options.find((candidate) => candidate.value === value);
      if (option !== undefined) {
        setting.apply(option.value, actions);
      }
    },
  };
}

const THEME = defineSetting<AppSettings["theme"]>({
  id: "theme",
  label: "Theme",
  hint: "Follow the system, or always use light or dark.",
  options: [
    { value: "system", label: "System" },
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
  ],
  value: (settings) => settings.theme,
  apply: (theme, actions) => {
    actions.updateSettings({ theme });
  },
});

const INTERFACE_STYLE = defineSetting<AppSettings["interfaceStyle"]>({
  id: "interface-style",
  label: "Interface Style",
  hint: "Separate panels as cards, or lay everything on one flat page.",
  options: [
    { value: "cards", label: "Cards" },
    { value: "flat", label: "Flat" },
  ],
  value: (settings) => settings.interfaceStyle,
  apply: (interfaceStyle, actions) => {
    actions.updateSettings({ interfaceStyle });
  },
});

const SIDEBAR_STYLE = defineSetting<AppSettings["sidebarStyle"]>({
  id: "sidebar-style",
  label: "Sidebar Style",
  hint: "Cards style only. Show the desktop through the sidebar, or keep it solid.",
  options: [
    { value: "translucent", label: "Translucent" },
    { value: "opaque", label: "Opaque" },
  ],
  value: (settings) => settings.sidebarStyle,
  apply: (sidebarStyle, actions) => {
    actions.updateSettings({ sidebarStyle });
  },
});

const APP_ICON = defineSetting<AppSettings["appIcon"]>({
  id: "app-icon",
  label: "App Icon",
  hint: "The icon shown while the app is running.",
  options: [
    { value: "xl", label: "XL" },
    { value: "braces", label: "Braces" },
  ],
  value: (settings) => settings.appIcon,
  apply: (appIcon, actions) => {
    actions.updateSettings({ appIcon });
  },
});

const TEX_SOURCE = defineSetting<AppSettings["texSource"]>({
  id: "tex-source",
  label: "TeX Installation",
  hint: "The TeX used to compile your documents.",
  options: [
    {
      value: "auto",
      label: "Automatic",
      hint: "Use an installed TeX Live or MacTeX, otherwise the app's TinyTeX.",
    },
    { value: "managed", label: "TinyTeX", hint: "Always use the TinyTeX installed by this app." },
    { value: "custom", label: "Custom folder", hint: "Use the latexmk in a folder you choose." },
  ],
  value: (settings) => settings.texSource,
  apply: (texSource, actions) => {
    if (texSource === "custom") {
      actions.chooseCustomTex();
    } else {
      actions.updateSettings({ texSource });
    }
  },
});

const UPDATE_CHANNEL = defineSetting<AppSettings["updateChannel"]>({
  id: "update-channel",
  label: "Update Channel",
  hint: "Beta gets new versions earlier.",
  options: [
    { value: "stable", label: "Stable" },
    { value: "beta", label: "Beta" },
  ],
  value: (settings) => settings.updateChannel,
  apply: (updateChannel, actions) => {
    actions.updateSettings({ updateChannel });
  },
});

const SCROLL_SYNC = defineSetting<"on" | "off">({
  id: "scroll-sync",
  label: "Scroll Sync",
  hint: "Scrolling the editor or the PDF moves the other.",
  options: [
    { value: "on", label: "On" },
    { value: "off", label: "Off" },
  ],
  value: (settings) => (settings.scrollSync ? "on" : "off"),
  apply: (value, actions) => {
    actions.updateSettings({ scrollSync: value === "on" });
  },
});

const VIM_MODE = defineSetting<"on" | "off">({
  id: "vim-mode",
  label: "Vim Mode",
  hint: "Edit with Vim keys. :w saves and compiles, :q closes the tab.",
  options: [
    { value: "on", label: "On" },
    { value: "off", label: "Off" },
  ],
  value: (settings) => (settings.vimMode ? "on" : "off"),
  apply: (value, actions) => {
    actions.updateSettings({ vimMode: value === "on" });
  },
});

const SHOW_HIDDEN_FILES = defineSetting<"on" | "off">({
  id: "show-hidden-files",
  label: "Hidden Files",
  hint: "Show files and folders whose names start with a dot in the file tree.",
  options: [
    { value: "on", label: "Show" },
    { value: "off", label: "Hide" },
  ],
  value: (settings) => (settings.showHiddenFiles ? "on" : "off"),
  apply: (value, actions) => {
    actions.updateSettings({ showHiddenFiles: value === "on" });
  },
});

export function settingDefinitions(platform: string): readonly SettingDefinition[] {
  return platform === "darwin"
    ? [
        THEME,
        INTERFACE_STYLE,
        SIDEBAR_STYLE,
        APP_ICON,
        SCROLL_SYNC,
        SHOW_HIDDEN_FILES,
        VIM_MODE,
        TEX_SOURCE,
        UPDATE_CHANNEL,
      ]
    : [
        THEME,
        INTERFACE_STYLE,
        APP_ICON,
        SCROLL_SYNC,
        SHOW_HIDDEN_FILES,
        VIM_MODE,
        TEX_SOURCE,
        UPDATE_CHANNEL,
      ];
}
