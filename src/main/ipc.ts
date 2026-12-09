import { homedir } from "node:os";
import {
  BrowserWindow,
  dialog,
  ipcMain,
  type IpcMainInvokeEvent,
  type WebContents,
} from "electron";
import { IpcChannel } from "../shared/api";
import { ProjectSession } from "./project/session";
import { locateTexInstall } from "./tex/locate";

function requireString(value: unknown, name: string): string {
  if (typeof value !== "string") {
    throw new TypeError(`${name} must be a string`);
  }
  return value;
}

export function registerIpc(isTrustedSender: (contents: WebContents) => boolean): void {
  let session: ProjectSession | null = null;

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

  handle(IpcChannel.openProject, async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    const options = { properties: ["openDirectory" as const] };
    const result =
      window === null
        ? await dialog.showOpenDialog(options)
        : await dialog.showOpenDialog(window, options);
    const root = result.filePaths[0];
    if (result.canceled || root === undefined) {
      return null;
    }
    const tex = await locateTexInstall({
      platform: process.platform,
      pathVariable: process.env.PATH,
      home: homedir(),
    });
    const sender = event.sender;
    const send = (channel: string, payload: unknown) => {
      if (!sender.isDestroyed()) {
        sender.send(channel, payload);
      }
    };
    session?.close();
    session = await ProjectSession.open(root, tex, {
      compileState: (state) => {
        send(IpcChannel.compileState, state);
      },
      treeChanged: (tree) => {
        send(IpcChannel.treeChanged, tree);
      },
      fileChanged: (path) => {
        send(IpcChannel.fileChanged, path);
      },
    });
    return session.info();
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

  on(IpcChannel.setActiveFile, (path) => {
    session?.setActiveFile(path === null ? null : requireString(path, "path"));
  });

  on(IpcChannel.requestCompile, (force) => {
    session?.requestCompile(force === true);
  });
}
