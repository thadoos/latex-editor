import type { MenuCommand } from "./api";

export interface CommandDefinition {
  readonly label: string;
  readonly accelerator?: string;
}

export type AppShortcutId =
  | "bold"
  | "italic"
  | "save-and-compile"
  | "find-next"
  | "find-previous"
  | "go-to-tab"
  | "switch-tab"
  | "switch-tab-backwards";

export interface Shortcut {
  readonly label: string;
  readonly keys: string;
}

export interface ShortcutGroup {
  readonly title: string;
  readonly shortcuts: readonly Shortcut[];
}

export const appShortcuts: Readonly<Record<AppShortcutId, CommandDefinition>> = {
  bold: { label: "Bold", accelerator: "CmdOrCtrl+B" },
  italic: { label: "Italic", accelerator: "CmdOrCtrl+I" },
  "save-and-compile": { label: "Save All and Compile", accelerator: "CmdOrCtrl+S" },
  "find-next": { label: "Find Next", accelerator: "CmdOrCtrl+G" },
  "find-previous": { label: "Find Previous", accelerator: "CmdOrCtrl+Shift+G" },
  "go-to-tab": { label: "Go to Tab", accelerator: "CmdOrCtrl+1–9" },
  "switch-tab": { label: "Switch to Recent Tab", accelerator: "Ctrl+Tab" },
  "switch-tab-backwards": { label: "Switch Tab in Reverse", accelerator: "Ctrl+Shift+Tab" },
};

export function commandDefinitions(
  platform: string,
): Readonly<Record<MenuCommand, CommandDefinition>> {
  const isMac = platform === "darwin";
  return {
    "new-project": { label: "New Project…", accelerator: "CmdOrCtrl+N" },
    "open-project": { label: "Open Folder…", accelerator: "CmdOrCtrl+O" },
    "switch-project": { label: "Switch Project…", accelerator: "CmdOrCtrl+Shift+O" },
    compile: { label: "Compile", accelerator: "CmdOrCtrl+Enter" },
    "save-pdf": { label: "Save PDF As…", accelerator: "CmdOrCtrl+Shift+S" },
    "clean-build": { label: "Clean Build Folder" },
    "reveal-project": { label: isMac ? "Reveal in Finder" : "Show in Folder" },
    settings: { label: isMac ? "Settings…" : "Preferences…", accelerator: "CmdOrCtrl+," },
    "command-palette": { label: "Command Palette…", accelerator: "CmdOrCtrl+K" },
    "toggle-sidebar": { label: "Toggle Sidebar", accelerator: "CmdOrCtrl+Shift+B" },
    "show-source-control": { label: "Source Control", accelerator: "CmdOrCtrl+Alt+G" },
    "toggle-hidden-files": { label: "Toggle Hidden Files", accelerator: "CmdOrCtrl+Shift+." },
    "view-source": { label: "Source Only", accelerator: "CmdOrCtrl+Alt+1" },
    "view-split": { label: "Source and Preview", accelerator: "CmdOrCtrl+Alt+2" },
    "view-preview": { label: "Preview Only", accelerator: "CmdOrCtrl+Alt+3" },
    "toggle-markdown-reading": {
      label: "Toggle Reading View",
      accelerator: isMac ? "CmdOrCtrl+E" : "CmdOrCtrl+Shift+E",
    },
    "zoom-in": { label: "Zoom In", accelerator: "CmdOrCtrl+=" },
    "zoom-out": { label: "Zoom Out", accelerator: "CmdOrCtrl+-" },
    "zoom-reset": { label: "Reset Zoom", accelerator: "CmdOrCtrl+0" },
    "sync-to-pdf": { label: "Show Position in PDF", accelerator: "CmdOrCtrl+Alt+J" },
    find: { label: "Find…", accelerator: "CmdOrCtrl+F" },
    "find-in-project": { label: "Find in Project…", accelerator: "CmdOrCtrl+Shift+F" },
    "close-tab": { label: "Close Tab", accelerator: "CmdOrCtrl+W" },
  };
}

const MAC_MODIFIERS = [
  ["Ctrl", "⌃"],
  ["Alt", "⌥"],
  ["Shift", "⇧"],
  ["CmdOrCtrl", "⌘"],
] as const;

export function formatAccelerator(accelerator: string, platform: string): string {
  const parts = accelerator.split("+");
  if (platform !== "darwin") {
    return parts.map((part) => (part === "CmdOrCtrl" ? "Ctrl" : part)).join("+");
  }
  const modifiers = parts.slice(0, -1);
  const key = parts.at(-1) ?? "";
  const symbols = MAC_MODIFIERS.filter(([name]) => modifiers.includes(name)).map(
    ([, symbol]) => symbol,
  );
  return [...symbols, key === "Enter" ? "↩" : key].join("");
}

const SHORTCUT_LAYOUT: readonly {
  readonly title: string;
  readonly ids: readonly (MenuCommand | AppShortcutId)[];
}[] = [
  {
    title: "File",
    ids: ["new-project", "open-project", "switch-project", "save-pdf", "settings"],
  },
  {
    title: "Edit",
    ids: ["bold", "italic", "find", "find-next", "find-previous", "find-in-project"],
  },
  {
    title: "View",
    ids: [
      "command-palette",
      "toggle-sidebar",
      "show-source-control",
      "toggle-hidden-files",
      "view-source",
      "view-split",
      "view-preview",
      "toggle-markdown-reading",
      "zoom-in",
      "zoom-out",
      "zoom-reset",
    ],
  },
  { title: "Build", ids: ["compile", "save-and-compile", "sync-to-pdf"] },
  { title: "Tabs", ids: ["close-tab", "go-to-tab", "switch-tab", "switch-tab-backwards"] },
];

export function shortcutGroups(platform: string): ShortcutGroup[] {
  const definitions = { ...commandDefinitions(platform), ...appShortcuts };
  return SHORTCUT_LAYOUT.map(({ title, ids }) => ({
    title,
    shortcuts: ids.flatMap((id) => {
      const { label, accelerator } = definitions[id];
      return accelerator === undefined
        ? []
        : [{ label, keys: formatAccelerator(accelerator, platform) }];
    }),
  }));
}
