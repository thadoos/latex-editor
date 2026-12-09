export interface FileNode {
  readonly name: string;
  readonly path: string;
  readonly kind: "file" | "directory";
  readonly children?: readonly FileNode[];
}

export interface ProjectInfo {
  readonly root: string;
  readonly name: string;
  readonly tree: readonly FileNode[];
  readonly autoCompile: boolean;
}

export interface Problem {
  readonly severity: "error" | "warning";
  readonly file: string | null;
  readonly line: number | null;
  readonly message: string;
}

export type CompileStatus = "idle" | "compiling" | "success" | "warnings" | "failed";

export interface CompileState {
  readonly status: CompileStatus;
  readonly rootFile: string | null;
  readonly pdfVersion: number;
  readonly durationMs: number | null;
  readonly message: string | null;
  readonly problems: readonly Problem[];
}

export type Unsubscribe = () => void;

export interface LatexAppApi {
  readonly platform: string;
  openProject(): Promise<ProjectInfo | null>;
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  setActiveFile(path: string | null): void;
  requestCompile(options?: { readonly force: boolean }): void;
  readPdf(): Promise<Uint8Array | null>;
  readLog(): Promise<string>;
  onCompileState(listener: (state: CompileState) => void): Unsubscribe;
  onTreeChanged(listener: (tree: readonly FileNode[]) => void): Unsubscribe;
  onFileChanged(listener: (path: string) => void): Unsubscribe;
}

export const IpcChannel = {
  openProject: "project:open",
  readFile: "file:read",
  writeFile: "file:write",
  setActiveFile: "file:set-active",
  requestCompile: "compile:request",
  readPdf: "compile:read-pdf",
  readLog: "compile:read-log",
  compileState: "compile:state",
  treeChanged: "project:tree-changed",
  fileChanged: "file:changed",
} as const;
