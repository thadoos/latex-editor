import { app, Menu, type MenuItemConstructorOptions } from "electron";
import { basename } from "node:path";
import type { MenuCommand } from "../shared/api";

export interface MenuOptions {
  readonly recentProjects: readonly string[];
  readonly send: (command: MenuCommand) => void;
  readonly openRecent: (root: string) => void;
}

export function installApplicationMenu({ recentProjects, send, openRecent }: MenuOptions): void {
  const isMac = process.platform === "darwin";
  const command = (
    label: string,
    id: MenuCommand,
    accelerator?: string,
  ): MenuItemConstructorOptions =>
    accelerator === undefined
      ? {
          label,
          click: () => {
            send(id);
          },
        }
      : {
          label,
          accelerator,
          click: () => {
            send(id);
          },
        };
  const settings = command(isMac ? "Settings…" : "Preferences…", "settings", "CmdOrCtrl+,");

  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about" },
              { type: "separator" },
              settings,
              { type: "separator" },
              { role: "services" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ],
          } satisfies MenuItemConstructorOptions,
        ]
      : []),
    {
      label: "File",
      submenu: [
        command("New Project…", "new-project", "CmdOrCtrl+N"),
        command("Open Folder…", "open-project", "CmdOrCtrl+O"),
        command("Switch Project…", "switch-project", "CmdOrCtrl+Shift+O"),
        {
          label: "Open Recent",
          enabled: recentProjects.length > 0,
          submenu: recentProjects.map((root) => ({
            label: basename(root),
            sublabel: root,
            click: () => {
              openRecent(root);
            },
          })),
        },
        { type: "separator" },
        command("Compile", "compile", "CmdOrCtrl+Enter"),
        command("Save PDF As…", "save-pdf", "CmdOrCtrl+Shift+E"),
        command("Clean Build Folder", "clean-build"),
        command(isMac ? "Reveal in Finder" : "Show in Folder", "reveal-project"),
        ...(isMac ? [] : [{ type: "separator" as const }, settings, { role: "quit" as const }]),
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "pasteAndMatchStyle" },
        { role: "delete" },
        { role: "selectAll" },
        { type: "separator" },
        command("Find…", "find", "CmdOrCtrl+F"),
        command("Find in Project…", "find-in-project", "CmdOrCtrl+Shift+F"),
      ],
    },
    {
      label: "View",
      submenu: [
        command("Toggle Sidebar", "toggle-sidebar", "CmdOrCtrl+B"),
        { type: "separator" },
        command("Source Only", "view-source", "CmdOrCtrl+Alt+1"),
        command("Source and Preview", "view-split", "CmdOrCtrl+Alt+2"),
        command("Preview Only", "view-preview", "CmdOrCtrl+Alt+3"),
        { type: "separator" },
        command("Show Position in PDF", "sync-to-pdf", "CmdOrCtrl+Alt+J"),
        { type: "separator" },
        { role: "togglefullscreen" },
        ...(app.isPackaged ? [] : [{ role: "toggleDevTools" as const }]),
      ],
    },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
