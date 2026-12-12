import { homedir } from "node:os";
import { join } from "node:path";
import {
  app,
  BrowserWindow,
  dialog,
  nativeTheme,
  screen,
  session,
  type WebContents,
} from "electron";
import bracesIconPath from "../../resources/icons/braces.png?asset";
import xlIconPath from "../../resources/icons/xl.png?asset";
import { applyAppIcon } from "./app-icon";
import { APP_ORIGIN } from "./app-path";
import { handleAppProtocol, registerAppScheme } from "./app-protocol";
import { guardWindowClose } from "./close-guard";
import { buildContentSecurityPolicy } from "./csp";
import { registerIpc, type IpcHandle } from "./ipc";
import { installApplicationMenu } from "./menu";
import { hasSameOrigin } from "./navigation";
import { AppSettingsStore } from "./settings/app-settings";
import { TexManager } from "./tex/tex-manager";
import { Updater } from "./updater";
import { revealWindowButtonsOnHover } from "./window-buttons";
import { IpcChannel, type AppIcon, type SidebarStyle } from "../shared/api";

const APP_ICON_PATHS: Readonly<Record<AppIcon, string>> = {
  xl: xlIconPath,
  braces: bracesIconPath,
};
const devServerUrl = process.env.ELECTRON_RENDERER_URL;
const rendererUrl = devServerUrl ?? `${APP_ORIGIN}/index.html`;
let isQuitting = false;

function applyDevServerContentSecurityPolicy(): void {
  const contentSecurityPolicy = buildContentSecurityPolicy({ devServer: true });
  session.defaultSession.webRequest.onHeadersReceived((details, respond) => {
    respond({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [contentSecurityPolicy],
      },
    });
  });
}

function isTrustedSender(contents: WebContents): boolean {
  return hasSameOrigin(contents.getURL(), rendererUrl);
}

function vibrancyFor(style: SidebarStyle): "under-window" | null {
  return style === "translucent" ? "under-window" : null;
}

function windowChrome(style: SidebarStyle): Electron.BrowserWindowConstructorOptions {
  if (process.platform === "darwin") {
    const vibrancy = vibrancyFor(style);
    return {
      titleBarStyle: "hiddenInset",
      trafficLightPosition: { x: 16, y: 13 },
      ...(vibrancy === null ? {} : { vibrancy }),
      visualEffectState: "active",
      backgroundColor: "#00000000",
    };
  }
  return { backgroundColor: nativeTheme.shouldUseDarkColors ? "#1d1d20" : "#f6f6f4" };
}

async function confirmDiscard(
  window: BrowserWindow,
  unsaved: readonly string[] | null,
): Promise<boolean> {
  const { response } = await dialog.showMessageBox(window, {
    type: "warning",
    buttons: ["Cancel", "Discard edits"],
    defaultId: 0,
    cancelId: 0,
    message: "Some edits could not be saved.",
    detail:
      unsaved === null
        ? "The editor is not responding, so recent edits may be lost."
        : unsaved.join("\n"),
  });
  return response === 1;
}

function createMainWindow(sidebarStyle: SidebarStyle, icon: string, ipc: IpcHandle): void {
  const window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 480,
    minHeight: 480,
    show: false,
    icon,
    ...windowChrome(sidebarStyle),
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/index.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  if (process.platform === "darwin") {
    revealWindowButtonsOnHover(
      window,
      () => screen.getCursorScreenPoint(),
      (taken) => {
        window.webContents.send(IpcChannel.windowButtons, taken);
      },
    );
  }
  window.once("ready-to-show", () => {
    window.show();
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, url) => {
    if (!hasSameOrigin(url, rendererUrl)) {
      event.preventDefault();
    }
  });
  guardWindowClose({
    window,
    flush: () => ipc.requestFlush(window.webContents),
    confirmDiscard: (unsaved) => confirmDiscard(window, unsaved),
    isQuitting: () => isQuitting,
    quit: () => {
      app.quit();
    },
    cancelQuit: () => {
      isQuitting = false;
    },
  });
  void window.loadURL(rendererUrl);
}

registerAppScheme();

app.on("web-contents-created", (_event, contents) => {
  contents.on("will-attach-webview", (event) => {
    event.preventDefault();
  });
});

app.on("before-quit", () => {
  isQuitting = true;
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

void app.whenReady().then(async () => {
  const settings = new AppSettingsStore(join(app.getPath("userData"), "settings.json"));
  await settings.load();
  let ipc: IpcHandle | null = null;
  const texManager = new TexManager({
    installRoot: join(app.getPath("userData"), "tex"),
    environment: { platform: process.platform, pathVariable: process.env.PATH, home: homedir() },
    arch: process.arch,
    settings: () => settings.current,
    onStatus: (status) => {
      ipc?.broadcast(IpcChannel.texStatus, status);
    },
  });
  const updater = new Updater({
    channel: () => settings.current.updateChannel,
    onStatus: (status) => {
      ipc?.broadcast(IpcChannel.updateStatus, status);
    },
  });
  const applySettings = () => {
    nativeTheme.themeSource = settings.current.theme;
    if (process.platform === "darwin") {
      for (const window of BrowserWindow.getAllWindows()) {
        window.setVibrancy(vibrancyFor(settings.current.sidebarStyle));
      }
    }
    applyAppIcon(APP_ICON_PATHS[settings.current.appIcon], {
      dock: app.dock,
      windows: BrowserWindow.getAllWindows(),
    });
    installApplicationMenu({
      recentProjects: settings.current.recentProjects,
      showHiddenFiles: settings.current.showHiddenFiles,
      send: (command) => {
        BrowserWindow.getFocusedWindow()?.webContents.send(IpcChannel.menuCommand, command);
      },
      openRecent: (root) => {
        ipc?.openRecent(root);
      },
    });
  };
  ipc = registerIpc({
    isTrustedSender,
    texManager,
    settings,
    updater: () => updater,
    onSettingsChanged: applySettings,
    backupRoot: join(app.getPath("userData"), "backups"),
  });
  applySettings();
  updater.start();
  void texManager.resolve();
  if (devServerUrl === undefined) {
    handleAppProtocol(join(import.meta.dirname, "../renderer"));
  } else {
    applyDevServerContentSecurityPolicy();
  }
  const openMainWindow = (handle: IpcHandle) => {
    createMainWindow(
      settings.current.sidebarStyle,
      APP_ICON_PATHS[settings.current.appIcon],
      handle,
    );
  };
  openMainWindow(ipc);
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      openMainWindow(ipc);
    }
  });
});
