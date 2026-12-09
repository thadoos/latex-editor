import {
  BrowserWindow,
  dialog,
  ipcMain,
  type IpcMainInvokeEvent,
  type WebContents,
} from "electron";
import { IpcChannel, type ProjectInfo } from "../shared/api";
import { ProjectSession } from "./project/session";
import { sanitiseSettingsPatch, type AppSettingsStore } from "./settings/app-settings";
import type { TexManager } from "./tex/tex-manager";
import type { Updater } from "./updater";

function requireNumber(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number`);
  }
  return value;
}

function requireString(value: unknown, name: string): string {
  if (typeof value !== "string") {
    throw new TypeError(`${name} must be a string`);
  }
  return value;
}

export interface IpcDependencies {
  readonly isTrustedSender: (contents: WebContents) => boolean;
  readonly texManager: TexManager;
  readonly settings: AppSettingsStore;
  readonly updater: () => Updater;
}

export interface IpcHandle {
  readonly broadcast: (channel: string, payload: unknown) => void;
}

export function registerIpc({
  isTrustedSender,
  texManager,
  settings,
  updater,
}: IpcDependencies): IpcHandle {
  let session: ProjectSession | null = null;

  const broadcast = (channel: string, payload: unknown) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.webContents.isDestroyed()) {
        window.webContents.send(channel, payload);
      }
    }
  };

  const requireSession = (): ProjectSession => {
    if (session === null) {
      throw new Error("No project is open");
    }
    return session;
  };

  const handle = (
    channel: string,
    listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
  ) => {
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      if (!isTrustedSender(event.sender)) {
        throw new Error("Untrusted IPC sender");
      }
      return listener(event, ...args);
    });
  };

  const on = (channel: string, listener: (...args: unknown[]) => void) => {
    ipcMain.on(channel, (event, ...args: unknown[]) => {
      if (isTrustedSender(event.sender)) {
        listener(...args);
      }
    });
  };

  const openSession = async (root: string): Promise<ProjectInfo> => {
    session?.close();
    session = await ProjectSession.open(root, () => texManager.install, {
      compileState: (state) => {
        broadcast(IpcChannel.compileState, state);
      },
      treeChanged: (tree) => {
        broadcast(IpcChannel.treeChanged, tree);
      },
      fileChanged: (path) => {
        broadcast(IpcChannel.fileChanged, path);
      },
    });
    await settings.addRecentProject(root);
    return session.info();
  };

  const chooseDirectory = async (sender: WebContents, title: string): Promise<string | null> => {
    const window = BrowserWindow.fromWebContents(sender);
    const options = { title, properties: ["openDirectory" as const, "createDirectory" as const] };
    const result =
      window === null
        ? await dialog.showOpenDialog(options)
        : await dialog.showOpenDialog(window, options);
    return result.canceled ? null : (result.filePaths[0] ?? null);
  };

  handle(IpcChannel.openProject, async (event, requestedRoot) => {
    if (typeof requestedRoot === "string") {
      if (!settings.current.recentProjects.includes(requestedRoot)) {
        throw new Error("Only recent projects can be reopened directly");
      }
      return openSession(requestedRoot);
    }
    const root = await chooseDirectory(event.sender, "Open Project Folder");
    return root === null ? null : openSession(root);
  });

  handle(IpcChannel.readFile, (_event, path) =>
    requireSession().readFile(requireString(path, "path")),
  );

  handle(IpcChannel.writeFile, (_event, path, content) =>
    requireSession().writeFile(requireString(path, "path"), requireString(content, "content")),
  );

  handle(IpcChannel.readPdf, () => session?.lastGoodPdf ?? null);

  handle(IpcChannel.readLog, () => session?.lastLog ?? "");

  handle(IpcChannel.readIndex, () => session?.readIndex() ?? null);

  handle(IpcChannel.syncToPdf, (_event, path, line, column) =>
    requireSession().syncToPdf(
      requireString(path, "path"),
      Math.max(1, Math.trunc(requireNumber(line, "line"))),
      Math.max(0, Math.trunc(requireNumber(column, "column"))),
    ),
  );

  handle(IpcChannel.syncToSource, (_event, page, x, y) =>
    requireSession().syncToSource(
      Math.max(1, Math.trunc(requireNumber(page, "page"))),
      requireNumber(x, "x"),
      requireNumber(y, "y"),
    ),
  );

  handle(IpcChannel.getTexStatus, () => texManager.status);

  handle(IpcChannel.getUpdateStatus, () => updater().status);

  on(IpcChannel.checkForUpdates, () => {
    void updater().check();
  });

  on(IpcChannel.installUpdate, () => {
    updater().install();
  });

  handle(IpcChannel.chooseCustomTex, async (event) => {
    const binDir = await chooseDirectory(event.sender, "Choose the folder that contains latexmk");
    if (binDir !== null) {
      await settings.update({ texSource: "custom", customTexPath: binDir });
      await texManager.resolve();
    }
  });

  handle(IpcChannel.getSettings, () => settings.current);

  handle(IpcChannel.updateSettings, async (_event, patch) => {
    const sanitised = sanitiseSettingsPatch(patch);
    const updated = await settings.update(sanitised);
    if ("texSource" in sanitised) {
      void texManager.resolve();
    }
    if ("updateChannel" in sanitised) {
      void updater().check();
    }
    return updated;
  });

  on(IpcChannel.installManagedTex, () => {
    void texManager.installManaged();
  });

  on(IpcChannel.setActiveFile, (path) => {
    session?.setActiveFile(path === null ? null : requireString(path, "path"));
  });

  on(IpcChannel.requestCompile, (force) => {
    session?.requestCompile(force === true);
  });

  return { broadcast };
}
