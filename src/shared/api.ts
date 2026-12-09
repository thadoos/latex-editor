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

export interface LabelEntry {
  readonly name: string;
  readonly file: string;
  readonly line: number;
}

export interface BibEntry {
  readonly key: string;
  readonly type: string;
  readonly title: string;
  readonly author: string;
  readonly year: string;
  readonly file: string;
}

export interface OutlineEntry {
  readonly level: number;
  readonly title: string;
  readonly file: string;
  readonly line: number;
}

export interface ProjectIndexData {
  readonly labels: readonly LabelEntry[];
  readonly bibEntries: readonly BibEntry[];
  readonly outline: readonly OutlineEntry[];
  readonly commands: readonly string[];
  readonly environments: readonly string[];
  readonly packages: readonly string[];
  readonly files: readonly string[];
  readonly installedPackages: readonly string[];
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
  readIndex(): Promise<ProjectIndexData | null>;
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
  readIndex: "project:read-index",
  compileState: "compile:state",
  treeChanged: "project:tree-changed",
  fileChanged: "file:changed",
} as const;
