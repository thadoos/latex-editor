import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import {
  IpcChannel,
  type CompileState,
  type FileNode,
  type LatexAppApi,
  type ProjectIndexData,
  type ProjectInfo,
  type Unsubscribe,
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
  openProject: () => ipcRenderer.invoke(IpcChannel.openProject) as Promise<ProjectInfo | null>,
  readFile: (path) => ipcRenderer.invoke(IpcChannel.readFile, path) as Promise<string>,
  writeFile: (path, content) =>
    ipcRenderer.invoke(IpcChannel.writeFile, path, content) as Promise<void>,
  setActiveFile: (path) => {
    ipcRenderer.send(IpcChannel.setActiveFile, path);
  },
  requestCompile: (options) => {
    ipcRenderer.send(IpcChannel.requestCompile, options?.force === true);
  },
  readPdf: () => ipcRenderer.invoke(IpcChannel.readPdf) as Promise<Uint8Array | null>,
  readLog: () => ipcRenderer.invoke(IpcChannel.readLog) as Promise<string>,
  readIndex: () => ipcRenderer.invoke(IpcChannel.readIndex) as Promise<ProjectIndexData | null>,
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
};

contextBridge.exposeInMainWorld("latexApp", api);
