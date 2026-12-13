import { writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  shell,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type WebContents,
} from "electron";
import { isExternalUrl } from "../shared/external-url";
import { IpcChannel, type ProjectInfo } from "../shared/api";
import { parseDiffTarget, type GitConflictChoice, type GitLogRequest } from "../shared/git";
import { addBibEntry, resolveBibEntry } from "./bib/bib-add";
import { canTrustNewProject } from "./git/folder-trust";
import type { GitService } from "./git/git-service";
import { ProjectGit } from "./git/project-git";
import { ProjectSession } from "./project/session";
import { readProjectNameSync, writeProjectName } from "./project/settings";
import { writeTemplate } from "./project/templates";
import { sanitiseSettingsPatch, type AppSettingsStore } from "./settings/app-settings";
import { switchOnceSaved } from "./switch-guard";
import type { TexManager } from "./tex/tex-manager";
import type { Updater } from "./updater";

const FLUSH_TIMEOUT_MS = 5000;

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function requireNumber(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number`);
  }
  return value;
}

function requireStringArray(value: unknown, name: string): readonly string[] {
  if (!isStringArray(value)) {
    throw new TypeError(`${name} must be an array of strings`);
  }
  return value;
}

function requireNonNegativeInteger(value: unknown, name: string): number {
  const number = requireNumber(value, name);
  if (!Number.isInteger(number) || number < 0) {
    throw new TypeError(`${name} must be a non-negative integer`);
  }
  return number;
}

function requireConflictChoice(value: unknown): GitConflictChoice {
  if (value === "ours" || value === "theirs" || value === "delete") return value;
  throw new TypeError("Invalid conflict choice");
}

function requireLogRequest(value: unknown): GitLogRequest {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("request must be an object");
  }
  const { skip, limit, path } = value as Record<string, unknown>;
  return {
    skip: requireNonNegativeInteger(skip, "skip"),
    limit: Math.min(1000, Math.max(1, requireNonNegativeInteger(limit, "limit"))),
    path: path === null ? null : requireString(path, "path"),
  };
}

function requireString(value: unknown, name: string): string {
  if (typeof value !== "string") {
    throw new TypeError(`${name} must be a string`);
  }
  return value;
}

function requireStringRecord(value: unknown, name: string): Record<string, string> {
  if (typeof value !== "object" || value === null || !isStringArray(Object.values(value))) {
    throw new TypeError(`${name} must map names to strings`);
  }
  return value as Record<string, string>;
}

function requireAbsolutePath(value: unknown): string {
  const path = requireString(value, "path");
  if (!isAbsolute(path) || path.includes("\0")) {
    throw new TypeError("Imported paths must be absolute");
  }
  return path;
}

export interface IpcDependencies {
  readonly isTrustedSender: (contents: WebContents) => boolean;
  readonly texManager: TexManager;
  readonly settings: AppSettingsStore;
  readonly updater: () => Updater;
  readonly onSettingsChanged: () => void;
  readonly backupRoot: string;
}

export interface IpcHandle {
  readonly broadcast: (channel: string, payload: unknown) => void;
  readonly openRecent: (root: string) => void;
  readonly requestFlush: (contents: WebContents) => Promise<readonly string[] | null>;
}

export function registerIpc({
  isTrustedSender,
  texManager,
  settings,
  updater,
  onSettingsChanged,
  backupRoot,
}: IpcDependencies): IpcHandle {
  let session: ProjectSession | null = null;
  let git: ProjectGit | null = null;
  let lastBackup: string | null = null;

  const refreshGit = () => {
    git?.refresh();
  };

  const requireProjectGit = (): ProjectGit => {
    if (git === null) {
      throw new Error("No project is open");
    }
    return git;
  };

  const requireGit = (): GitService => requireProjectGit().service;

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

  const requestFlush = (contents: WebContents): Promise<readonly string[] | null> => {
    if (contents.isDestroyed() || contents.isCrashed() || contents.isLoading()) {
      return Promise.resolve([]);
    }
    return new Promise((resolve) => {
      const finish = (unsaved: readonly string[] | null) => {
        clearTimeout(timer);
        ipcMain.removeListener(IpcChannel.flushDone, listener);
        resolve(unsaved);
      };
      const listener = (event: IpcMainEvent, payload: unknown) => {
        if (event.sender === contents && isTrustedSender(event.sender)) {
          finish(isStringArray(payload) ? payload : null);
        }
      };
      const timer = setTimeout(() => {
        finish(null);
      }, FLUSH_TIMEOUT_MS);
      ipcMain.on(IpcChannel.flushDone, listener);
      contents.send(IpcChannel.flushRequest);
    });
  };

  const openSession = async (root: string): Promise<ProjectInfo> => {
    git?.close();
    git = null;
    session?.close();
    session = await ProjectSession.open(
      root,
      () => texManager.current(),
      {
        compileState: (state) => {
          broadcast(IpcChannel.compileState, state);
          if (state.status !== "compiling") {
            refreshGit();
          }
        },
        treeChanged: (tree) => {
          broadcast(IpcChannel.treeChanged, tree);
          refreshGit();
        },
        fileChanged: (path) => {
          broadcast(IpcChannel.fileChanged, path);
          refreshGit();
        },
        sourcesChanged: () => {
          broadcast(IpcChannel.sourcesChanged, null);
          refreshGit();
        },
        nameChanged: (name) => {
          broadcast(IpcChannel.projectNameChanged, name);
          refreshGit();
          onSettingsChanged();
        },
      },
      settings.current.showHiddenFiles,
    );
    git = await ProjectGit.open(
      root,
      settings,
      () => {
        broadcast(IpcChannel.gitChanged, null);
      },
      { backupRoot },
    );
    await settings.addRecentProject(root);
    onSettingsChanged();
    return session.info();
  };

  const openRecent = async (root: string): Promise<ProjectInfo> => {
    try {
      return await openSession(root);
    } catch (error) {
      await settings.removeRecentProject(root);
      onSettingsChanged();
      throw error;
    }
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
      return openRecent(requestedRoot);
    }
    const root = await chooseDirectory(event.sender, "Open Project Folder");
    return root === null ? null : openSession(root);
  });

  handle(IpcChannel.showRecentProjectMenu, (event, requestedRoot) => {
    const root = requireString(requestedRoot, "root");
    const window = BrowserWindow.fromWebContents(event.sender);
    if (
      window === null ||
      session?.root === root ||
      !settings.current.recentProjects.includes(root)
    ) {
      return;
    }
    const forget = async () => {
      await settings.forgetProject(root);
      onSettingsChanged();
      if (!event.sender.isDestroyed()) {
        event.sender.send(IpcChannel.recentProjectsChanged);
      }
    };
    const menu = Menu.buildFromTemplate([
      {
        label: "Rename Project…",
        click: () => {
          if (!event.sender.isDestroyed()) {
            event.sender.send(IpcChannel.projectRenameRequested, root);
          }
        },
      },
      {
        label: "Remove from List",
        click: () => {
          void forget();
        },
      },
    ]);
    menu.popup({ window });
  });

  handle(IpcChannel.showProjectMenu, (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (window === null || session === null) {
      return;
    }
    const { root } = session;
    const menu = Menu.buildFromTemplate([
      {
        label: "Rename Project…",
        click: () => {
          if (!event.sender.isDestroyed()) {
            event.sender.send(IpcChannel.projectRenameRequested, root);
          }
        },
      },
    ]);
    menu.popup({ window });
  });

  handle(IpcChannel.renameProject, async (event, requestedRoot, requestedName) => {
    const root = requireString(requestedRoot, "root");
    const name = requireString(requestedName, "name");
    if (session?.root === root) {
      await session.rename(name);
      return;
    }
    if (!settings.current.recentProjects.includes(root)) {
      throw new Error("Only open or recent projects can be renamed");
    }
    await writeProjectName(root, name);
    onSettingsChanged();
    if (!event.sender.isDestroyed()) {
      event.sender.send(IpcChannel.recentProjectsChanged);
    }
  });

  handle(IpcChannel.recentProjectNames, () =>
    Object.fromEntries(
      settings.current.recentProjects.flatMap((root) => {
        const name = readProjectNameSync(root);
        return name === null ? [] : [[root, name]];
      }),
    ),
  );

  handle(IpcChannel.showFileMenu, (event, requestedPath) => {
    const path = requireString(requestedPath, "path");
    const window = BrowserWindow.fromWebContents(event.sender);
    if (window === null || session === null) {
      return;
    }
    const menu = Menu.buildFromTemplate([
      {
        label: "Show File History",
        click: () => {
          if (!event.sender.isDestroyed()) {
            event.sender.send(IpcChannel.fileHistoryRequested, path);
          }
        },
      },
    ]);
    menu.popup({ window });
  });

  handle(IpcChannel.createProject, async (event, templateId) => {
    const id = requireString(templateId, "templateId");
    const root = await chooseDirectory(event.sender, "Choose an Empty Folder for the New Project");
    if (root === null) {
      return null;
    }
    const trusted = await canTrustNewProject(root);
    await writeTemplate(root, id);
    if (trusted) await settings.trustFolder(root);
    return openSession(root);
  });

  handle(IpcChannel.savePdfAs, async (event) => {
    const current = requireSession();
    const pdf = current.lastGoodPdf;
    if (pdf === null) {
      throw new Error("There is no compiled PDF to save yet.");
    }
    const window = BrowserWindow.fromWebContents(event.sender);
    const options = {
      title: "Save PDF",
      defaultPath: join(current.root, current.pdfFileName),
      filters: [{ name: "PDF", extensions: ["pdf"] }],
    };
    const result =
      window === null
        ? await dialog.showSaveDialog(options)
        : await dialog.showSaveDialog(window, options);
    if (!result.canceled && result.filePath !== "") {
      await writeFile(result.filePath, pdf);
    }
  });

  handle(IpcChannel.cleanBuild, () => requireSession().cleanBuild());

  on(IpcChannel.revealProject, () => {
    if (session !== null) {
      void shell.openPath(session.root);
    }
  });

  handle(IpcChannel.readFile, (_event, path) =>
    requireSession().readFile(requireString(path, "path")),
  );

  handle(IpcChannel.readPdfFile, (_event, path) =>
    requireSession().readPdfFile(requireString(path, "path")),
  );

  handle(IpcChannel.readImageFile, (_event, path) =>
    requireSession().readImageFile(requireString(path, "path")),
  );

  handle(IpcChannel.openExternal, (_event, value) => {
    const url = requireString(value, "url");
    if (!isExternalUrl(url)) {
      throw new Error("Only web and mail links can be opened");
    }
    return shell.openExternal(url);
  });

  handle(IpcChannel.createEntry, (_event, parentDir, name, kind) =>
    requireSession().createEntry(
      requireString(parentDir, "parentDir"),
      requireString(name, "name"),
      kind === "directory" ? "directory" : "file",
    ),
  );

  handle(IpcChannel.importFiles, (_event, sources, targetDir) => {
    if (!Array.isArray(sources) || sources.length === 0) {
      throw new Error("Nothing to import.");
    }
    return requireSession().importEntries(
      sources.map((source) => requireAbsolutePath(source)),
      requireString(targetDir, "targetDir"),
    );
  });

  handle(IpcChannel.writeFile, (_event, path, content, baseText) =>
    requireSession().writeFile(
      requireString(path, "path"),
      requireString(content, "content"),
      baseText === null ? null : requireString(baseText, "baseText"),
    ),
  );

  handle(IpcChannel.backupFile, (_event, path) =>
    requireSession().backupFile(requireString(path, "path"), backupRoot),
  );

  handle(IpcChannel.resolveBibEntry, async (_event, input) => {
    const text = requireString(input, "input");
    const current = requireSession();
    return resolveBibEntry(text, await current.readBibEntries(), fetch, {
      version: app.getVersion(),
    });
  });

  handle(IpcChannel.addBibEntry, (_event, request) => {
    if (typeof request !== "object" || request === null) {
      throw new TypeError("request must be an object");
    }
    const { file, bibtex } = request as Record<string, unknown>;
    return addBibEntry(requireSession(), {
      file: requireString(file, "file"),
      bibtex: requireString(bibtex, "bibtex"),
    });
  });

  handle(IpcChannel.readPdf, () => session?.preview ?? null);

  handle(IpcChannel.readLog, () => session?.lastLog ?? "");

  handle(IpcChannel.readIndex, () => session?.readIndex() ?? null);

  handle(IpcChannel.searchText, (_event, query, buffers) =>
    requireSession().searchText(
      requireString(query, "query"),
      requireStringRecord(buffers, "buffers"),
    ),
  );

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

  handle(IpcChannel.gitState, () => requireProjectGit().state());

  handle(IpcChannel.gitInit, () => requireProjectGit().init());

  handle(IpcChannel.gitTrust, () => requireProjectGit().trust());

  handle(IpcChannel.gitStage, (_event, paths) =>
    requireGit().stage(requireStringArray(paths, "paths")),
  );

  handle(IpcChannel.gitUnstage, (_event, paths) =>
    requireGit().unstage(requireStringArray(paths, "paths")),
  );

  handle(IpcChannel.gitDiscard, (_event, paths) =>
    requireGit().discard(requireStringArray(paths, "paths")),
  );

  handle(IpcChannel.gitStageAll, () => requireGit().stageAll());

  handle(IpcChannel.gitUnstageAll, () => requireGit().unstageAll());

  handle(IpcChannel.gitCommit, (_event, message) =>
    requireGit().commit(requireString(message, "message")),
  );

  handle(IpcChannel.gitFinishMerge, () => requireGit().finishMerge());

  handle(IpcChannel.gitAbortMerge, async () => {
    const { backup, message } = await requireGit().abortMerge();
    lastBackup = backup ?? lastBackup;
    return { ok: message === null, message, backedUp: backup !== null };
  });

  handle(IpcChannel.gitShowBackup, async () => {
    if (lastBackup !== null) await shell.openPath(lastBackup);
  });

  handle(IpcChannel.gitResolveConflict, (_event, path, choice) =>
    requireGit().resolveConflict(requireString(path, "path"), requireConflictChoice(choice)),
  );

  handle(IpcChannel.gitLog, (_event, request) => requireGit().log(requireLogRequest(request)));

  handle(IpcChannel.gitCommitFiles, (_event, hash) =>
    requireGit().commitFiles(requireString(hash, "hash")),
  );

  handle(IpcChannel.gitDiffSides, (_event, target) => {
    const parsed = parseDiffTarget(target);
    if (parsed === null) {
      throw new TypeError("target is not a valid diff target");
    }
    return requireGit().diffSides(parsed);
  });

  handle(IpcChannel.gitFetch, () => requireGit().fetch());

  handle(IpcChannel.gitFetchUpstream, () => requireGit().fetchUpstream());
  handle(IpcChannel.gitMerge, (_event, root) => requireGit().merge(requireString(root, "root")));

  handle(IpcChannel.gitPush, (_event, root) => requireGit().push(requireString(root, "root")));

  handle(IpcChannel.gitSwitchBranch, (_event, name) =>
    requireGit().switchBranch(requireString(name, "name")),
  );

  handle(IpcChannel.gitCreateBranch, (_event, name) =>
    requireGit().createBranch(requireString(name, "name")),
  );

  handle(IpcChannel.gitAddRemote, (_event, name, url) =>
    requireGit().addRemote(requireString(name, "name"), requireString(url, "url")),
  );

  handle(IpcChannel.gitBranches, () => requireGit().branches());

  handle(IpcChannel.gitRemotes, () => requireGit().remotes());

  handle(IpcChannel.gitLineChanges, (_event, path) =>
    requireGit().lineChanges(requireString(path, "path")),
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
    const updated = await settings.applyRendererPatch(sanitised);
    onSettingsChanged();
    if ("showHiddenFiles" in sanitised) {
      session?.setShowHiddenFiles(updated.showHiddenFiles);
    }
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

  return {
    broadcast,
    requestFlush,
    openRecent: (root) => {
      const warn = (detail: string) => {
        void dialog.showMessageBox({
          type: "warning",
          message: "The project could not be opened.",
          detail,
        });
      };
      const window = BrowserWindow.getAllWindows().at(0);
      void switchOnceSaved(
        () => (window === undefined ? Promise.resolve([]) : requestFlush(window.webContents)),
        async () => {
          broadcast(IpcChannel.projectOpened, await openRecent(root));
        },
        warn,
      ).catch((error: unknown) => {
        warn(error instanceof Error ? error.message : String(error));
      });
    },
  };
}
