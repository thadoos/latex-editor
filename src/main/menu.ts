import { app, Menu, type MenuItemConstructorOptions } from "electron";
import { basename } from "node:path";
import type { MenuCommand } from "../shared/api";
import { commandDefinitions } from "../shared/commands";
import { readProjectNameSync } from "./project/settings";

export interface MenuOptions {
  readonly recentProjects: readonly string[];
  readonly showHiddenFiles: boolean;
  readonly send: (command: MenuCommand) => void;
  readonly openRecent: (root: string) => void;
}

export function installApplicationMenu({
  recentProjects,
  showHiddenFiles,
  send,
  openRecent,
}: MenuOptions): void {
  const isMac = process.platform === "darwin";
  const definitions = commandDefinitions(process.platform);
  const command = (id: MenuCommand): MenuItemConstructorOptions => ({
    ...definitions[id],
    click: () => {
      send(id);
    },
  });
  const settings = command("settings");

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
        command("new-project"),
        command("open-project"),
        command("switch-project"),
        {
          label: "Open Recent",
          enabled: recentProjects.length > 0,
          submenu: recentProjects.map((root) => ({
            label: readProjectNameSync(root) ?? basename(root),
            sublabel: root,
            click: () => {
              openRecent(root);
            },
          })),
        },
        { type: "separator" },
        command("compile"),
        command("save-pdf"),
        command("clean-build"),
        command("reveal-project"),
        { type: "separator" },
        command("close-tab"),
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
        command("find"),
        command("find-in-project"),
      ],
    },
    {
      label: "View",
      submenu: [
        command("command-palette"),
        { type: "separator" },
        command("toggle-sidebar"),
        command("show-source-control"),
        { ...command("toggle-hidden-files"), type: "checkbox", checked: showHiddenFiles },
        { type: "separator" },
        command("view-source"),
        command("view-split"),
        command("view-preview"),
        { type: "separator" },
        command("toggle-markdown-reading"),
        { type: "separator" },
        command("zoom-in"),
        command("zoom-out"),
        command("zoom-reset"),
        { type: "separator" },
        command("sync-to-pdf"),
        { type: "separator" },
        { role: "togglefullscreen" },
        ...(app.isPackaged ? [] : [{ role: "toggleDevTools" as const }]),
      ],
    },
    isMac
      ? { role: "windowMenu" }
      : { label: "Window", submenu: [{ role: "minimize" }, { role: "zoom" }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
