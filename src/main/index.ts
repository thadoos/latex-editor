import { join } from "node:path";
import { app, BrowserWindow, session, type WebContents } from "electron";
import { APP_ORIGIN } from "./app-path";
import { handleAppProtocol, registerAppScheme } from "./app-protocol";
import { buildContentSecurityPolicy } from "./csp";
import { registerIpc } from "./ipc";
import { hasSameOrigin } from "./navigation";

const devServerUrl = process.env.ELECTRON_RENDERER_URL;
const rendererUrl = devServerUrl ?? `${APP_ORIGIN}/index.html`;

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

function createMainWindow(): void {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    backgroundColor: "#161618",
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/index.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  window.once("ready-to-show", () => {
    window.show();
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, url) => {
    if (!hasSameOrigin(url, rendererUrl)) {
      event.preventDefault();
    }
  });
  void window.loadURL(rendererUrl);
}

registerAppScheme();

app.on("web-contents-created", (_event, contents) => {
  contents.on("will-attach-webview", (event) => {
    event.preventDefault();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

void app.whenReady().then(() => {
  registerIpc(isTrustedSender);
  if (devServerUrl === undefined) {
    handleAppProtocol(join(import.meta.dirname, "../renderer"));
  } else {
    applyDevServerContentSecurityPolicy();
  }
  createMainWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});
