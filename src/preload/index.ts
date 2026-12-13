import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from "electron";
import type {
  GitAbortResult,
  GitActionResult,
  GitBranches,
  GitCommit,
  GitCommitFile,
  GitDiffSides,
  GitLineChange,
  GitMergeResult,
  GitRemote,
  GitState,
} from "../shared/git";
import {
  IpcChannel,
  type AddBibEntryResult,
  type AppSettings,
  type CompileState,
  type MenuCommand,
  type FileNode,
  type LatexAppApi,
  type ProjectIndexData,
  type ProjectInfo,
  type ResolveBibResult,
  type SaveResult,
  type SyncTexBox,
  type TextSearchResults,
  type TexStatus,
  type UpdateStatus,
  type Unsubscribe,
  type PreviewDocument,
} from "../shared/api";

function subscribe(channel: string, listener: (payload: unknown) => void): Unsubscribe {
  const wrapped = (_event: IpcRendererEvent, payload: unknown) => {
    listener(payload);
  };
  ipcRenderer.on(channel, wrapped);
  return () => {
    ipcRenderer.removeListener(channel, wrapped);
  };
}

const api: LatexAppApi = {
  platform: process.platform,
  openProject: (root) =>
    ipcRenderer.invoke(IpcChannel.openProject, root) as Promise<ProjectInfo | null>,
  showRecentProjectMenu: (root) =>
    ipcRenderer.invoke(IpcChannel.showRecentProjectMenu, root) as Promise<void>,
  onRecentProjectsChanged: (listener) =>
    subscribe(IpcChannel.recentProjectsChanged, () => {
      listener();
    }),
  showProjectMenu: () => ipcRenderer.invoke(IpcChannel.showProjectMenu) as Promise<void>,
  onProjectRenameRequested: (listener) =>
    subscribe(IpcChannel.projectRenameRequested, (payload) => {
      listener(payload as string);
    }),
  renameProject: (root, name) =>
    ipcRenderer.invoke(IpcChannel.renameProject, root, name) as Promise<void>,
  onProjectNameChanged: (listener) =>
    subscribe(IpcChannel.projectNameChanged, (payload) => {
      listener(payload as string);
    }),
  getRecentProjectNames: () =>
    ipcRenderer.invoke(IpcChannel.recentProjectNames) as Promise<Record<string, string>>,
  showFileMenu: (path) => ipcRenderer.invoke(IpcChannel.showFileMenu, path) as Promise<void>,
  onFileHistoryRequested: (listener) =>
    subscribe(IpcChannel.fileHistoryRequested, (payload) => {
      listener(payload as string);
    }),
  readFile: (path) => ipcRenderer.invoke(IpcChannel.readFile, path) as Promise<string>,
  writeFile: (path, content, baseText) =>
    ipcRenderer.invoke(IpcChannel.writeFile, path, content, baseText) as Promise<SaveResult>,
  backupFile: (path) => ipcRenderer.invoke(IpcChannel.backupFile, path) as Promise<string | null>,
  setActiveFile: (path) => {
    ipcRenderer.send(IpcChannel.setActiveFile, path);
  },
  requestCompile: (options) => {
    ipcRenderer.send(IpcChannel.requestCompile, options?.force === true);
  },
  readPdf: () => ipcRenderer.invoke(IpcChannel.readPdf) as Promise<PreviewDocument | null>,
  readPdfFile: (path) => ipcRenderer.invoke(IpcChannel.readPdfFile, path) as Promise<Uint8Array>,
  readImageFile: (path) =>
    ipcRenderer.invoke(IpcChannel.readImageFile, path) as Promise<Uint8Array>,
  openExternal: (url) => ipcRenderer.invoke(IpcChannel.openExternal, url) as Promise<void>,
  createEntry: (parentDir, name, kind) =>
    ipcRenderer.invoke(IpcChannel.createEntry, parentDir, name, kind) as Promise<string>,
  importFiles: (files, targetDir) =>
    ipcRenderer.invoke(
      IpcChannel.importFiles,
      files.map((file) => webUtils.getPathForFile(file)).filter((path) => path !== ""),
      targetDir,
    ) as Promise<string[]>,
  readLog: () => ipcRenderer.invoke(IpcChannel.readLog) as Promise<string>,
  readIndex: () => ipcRenderer.invoke(IpcChannel.readIndex) as Promise<ProjectIndexData | null>,
  searchText: (query, buffers) =>
    ipcRenderer.invoke(IpcChannel.searchText, query, buffers) as Promise<TextSearchResults>,
  resolveBibEntry: (input) =>
    ipcRenderer.invoke(IpcChannel.resolveBibEntry, input) as Promise<ResolveBibResult>,
  addBibEntry: (request) =>
    ipcRenderer.invoke(IpcChannel.addBibEntry, request) as Promise<AddBibEntryResult>,
  onCompileState: (listener) =>
    subscribe(IpcChannel.compileState, (payload) => {
      listener(payload as CompileState);
    }),
  onTreeChanged: (listener) =>
    subscribe(IpcChannel.treeChanged, (payload) => {
      listener(payload as readonly FileNode[]);
    }),
  onFileChanged: (listener) =>
    subscribe(IpcChannel.fileChanged, (payload) => {
      listener(payload as string);
    }),
  onSourcesChanged: (listener) =>
    subscribe(IpcChannel.sourcesChanged, () => {
      listener();
    }),
  syncToPdf: (path, line, column) =>
    ipcRenderer.invoke(IpcChannel.syncToPdf, path, line, column) as Promise<SyncTexBox[]>,
  syncToSource: (page, x, y) =>
    ipcRenderer.invoke(IpcChannel.syncToSource, page, x, y) as Promise<{
      readonly file: string;
      readonly line: number;
    } | null>,
  createProject: (templateId) =>
    ipcRenderer.invoke(IpcChannel.createProject, templateId) as Promise<ProjectInfo | null>,
  savePdfAs: () => ipcRenderer.invoke(IpcChannel.savePdfAs) as Promise<void>,
  cleanBuild: () => ipcRenderer.invoke(IpcChannel.cleanBuild) as Promise<void>,
  revealProject: () => {
    ipcRenderer.send(IpcChannel.revealProject);
  },
  onMenuCommand: (listener) =>
    subscribe(IpcChannel.menuCommand, (payload) => {
      listener(payload as MenuCommand);
    }),
  onProjectOpened: (listener) =>
    subscribe(IpcChannel.projectOpened, (payload) => {
      listener(payload as ProjectInfo);
    }),
  getUpdateStatus: () => ipcRenderer.invoke(IpcChannel.getUpdateStatus) as Promise<UpdateStatus>,
  checkForUpdates: () => {
    ipcRenderer.send(IpcChannel.checkForUpdates);
  },
  installUpdate: () => {
    ipcRenderer.send(IpcChannel.installUpdate);
  },
  onFlushRequest: (flush) =>
    subscribe(IpcChannel.flushRequest, () => {
      void flush().then((unsaved) => {
        ipcRenderer.send(IpcChannel.flushDone, unsaved);
      });
    }),
  onUpdateStatus: (listener) =>
    subscribe(IpcChannel.updateStatus, (payload) => {
      listener(payload as UpdateStatus);
    }),
  getTexStatus: () => ipcRenderer.invoke(IpcChannel.getTexStatus) as Promise<TexStatus>,
  installManagedTex: () => {
    ipcRenderer.send(IpcChannel.installManagedTex);
  },
  chooseCustomTex: () => ipcRenderer.invoke(IpcChannel.chooseCustomTex) as Promise<void>,
  onTexStatus: (listener) =>
    subscribe(IpcChannel.texStatus, (payload) => {
      listener(payload as TexStatus);
    }),
  onWindowButtons: (listener) =>
    subscribe(IpcChannel.windowButtons, (payload) => {
      listener(payload as boolean);
    }),
  gitState: () => ipcRenderer.invoke(IpcChannel.gitState) as Promise<GitState>,
  gitInit: () => ipcRenderer.invoke(IpcChannel.gitInit) as Promise<GitActionResult>,
  gitTrust: () => ipcRenderer.invoke(IpcChannel.gitTrust) as Promise<GitActionResult>,
  gitStage: (paths) => ipcRenderer.invoke(IpcChannel.gitStage, paths) as Promise<GitActionResult>,
  gitUnstage: (paths) =>
    ipcRenderer.invoke(IpcChannel.gitUnstage, paths) as Promise<GitActionResult>,
  gitDiscard: (paths) =>
    ipcRenderer.invoke(IpcChannel.gitDiscard, paths) as Promise<GitActionResult>,
  gitStageAll: () => ipcRenderer.invoke(IpcChannel.gitStageAll) as Promise<GitActionResult>,
  gitUnstageAll: () => ipcRenderer.invoke(IpcChannel.gitUnstageAll) as Promise<GitActionResult>,
  gitCommit: (message) =>
    ipcRenderer.invoke(IpcChannel.gitCommit, message) as Promise<GitActionResult>,
  gitFinishMerge: () => ipcRenderer.invoke(IpcChannel.gitFinishMerge) as Promise<GitActionResult>,
  gitAbortMerge: () => ipcRenderer.invoke(IpcChannel.gitAbortMerge) as Promise<GitAbortResult>,
  gitShowBackup: () => ipcRenderer.invoke(IpcChannel.gitShowBackup) as Promise<void>,
  gitResolveConflict: (path, choice) =>
    ipcRenderer.invoke(IpcChannel.gitResolveConflict, path, choice) as Promise<GitActionResult>,
  gitLog: (request) => ipcRenderer.invoke(IpcChannel.gitLog, request) as Promise<GitCommit[]>,
  gitCommitFiles: (hash) =>
    ipcRenderer.invoke(IpcChannel.gitCommitFiles, hash) as Promise<GitCommitFile[]>,
  gitDiffSides: (target) =>
    ipcRenderer.invoke(IpcChannel.gitDiffSides, target) as Promise<GitDiffSides>,
  gitFetch: () => ipcRenderer.invoke(IpcChannel.gitFetch) as Promise<GitActionResult>,
  gitFetchUpstream: () =>
    ipcRenderer.invoke(IpcChannel.gitFetchUpstream) as Promise<GitActionResult>,
  gitMerge: (root) => ipcRenderer.invoke(IpcChannel.gitMerge, root) as Promise<GitMergeResult>,
  gitPush: (root) => ipcRenderer.invoke(IpcChannel.gitPush, root) as Promise<GitActionResult>,
  gitSwitchBranch: (name) =>
    ipcRenderer.invoke(IpcChannel.gitSwitchBranch, name) as Promise<GitActionResult>,
  gitCreateBranch: (name) =>
    ipcRenderer.invoke(IpcChannel.gitCreateBranch, name) as Promise<GitActionResult>,
  gitAddRemote: (name, url) =>
    ipcRenderer.invoke(IpcChannel.gitAddRemote, name, url) as Promise<GitActionResult>,
  gitBranches: () => ipcRenderer.invoke(IpcChannel.gitBranches) as Promise<GitBranches>,
  gitRemotes: () => ipcRenderer.invoke(IpcChannel.gitRemotes) as Promise<GitRemote[]>,
  gitLineChanges: (path) =>
    ipcRenderer.invoke(IpcChannel.gitLineChanges, path) as Promise<GitLineChange[]>,
  onGitChanged: (listener) =>
    subscribe(IpcChannel.gitChanged, () => {
      listener();
    }),
  getSettings: () => ipcRenderer.invoke(IpcChannel.getSettings) as Promise<AppSettings>,
  updateSettings: (patch) =>
    ipcRenderer.invoke(IpcChannel.updateSettings, patch) as Promise<AppSettings>,
};

contextBridge.exposeInMainWorld("latexApp", api);
