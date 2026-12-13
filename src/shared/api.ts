import type {
  GitAbortResult,
  GitActionResult,
  GitConflictChoice,
  GitBranches,
  GitCommit,
  GitCommitFile,
  GitDiffSides,
  GitDiffTarget,
  GitLineChange,
  GitMergeResult,
  GitLogRequest,
  GitRemote,
  GitState,
} from "./git";

export interface FileNode {
  readonly name: string;
  readonly path: string;
  readonly kind: "file" | "directory";
  readonly children?: readonly FileNode[];
}

export interface TextMatch {
  readonly path: string;
  readonly line: number;
  readonly column: number;
  readonly length: number;
  readonly preview: string;
  readonly previewColumn: number;
}

export interface TextSearchResults {
  readonly matches: readonly TextMatch[];
  readonly truncated: boolean;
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

export type TexSource = "auto" | "managed" | "custom";
export type ThemePreference = "system" | "dark" | "light";
export type UpdateChannel = "stable" | "beta";
export type SidebarStyle = "translucent" | "opaque";
export type InterfaceStyle = "cards" | "flat";
export type ViewMode = "source" | "split" | "preview";

export type MarkdownMode = "live" | "reading";
export type AppIcon = "xl" | "braces";

export interface ProjectLayout {
  readonly sidebarWidth: number;
  readonly editorFraction: number;
  readonly viewMode: ViewMode;
  readonly markdownMode: MarkdownMode;
  readonly openPaths: readonly string[];
  readonly activePath: string | null;
}

export interface AppSettings {
  readonly texSource: TexSource;
  readonly customTexPath: string | null;
  readonly theme: ThemePreference;
  readonly sidebarStyle: SidebarStyle;
  readonly interfaceStyle: InterfaceStyle;
  readonly appIcon: AppIcon;
  readonly sidebarCollapsed: boolean;
  readonly scrollSync: boolean;
  readonly vimMode: boolean;
  readonly showHiddenFiles: boolean;
  readonly editorFontSize: number;
  readonly updateChannel: UpdateChannel;
  readonly recentProjects: readonly string[];
  readonly trustedFolders: readonly string[];
  readonly projectLayouts: Readonly<Record<string, ProjectLayout>>;
}

export interface TexInstallProgress {
  readonly phase: "downloading" | "extracting" | "packages" | "warming" | "done" | "failed";
  readonly message: string;
  readonly fraction: number | null;
}

export interface TexStatus {
  readonly state: "checking" | "ready" | "missing" | "installing";
  readonly source: "custom" | "system" | "managed" | null;
  readonly description: string | null;
  readonly progress: TexInstallProgress | null;
  readonly error: string | null;
  readonly managedInstallSupported: boolean;
}

export type MenuCommand =
  | "new-project"
  | "open-project"
  | "switch-project"
  | "compile"
  | "save-pdf"
  | "clean-build"
  | "reveal-project"
  | "settings"
  | "command-palette"
  | "toggle-sidebar"
  | "show-source-control"
  | "toggle-hidden-files"
  | "view-source"
  | "view-split"
  | "view-preview"
  | "toggle-markdown-reading"
  | "zoom-in"
  | "zoom-out"
  | "zoom-reset"
  | "sync-to-pdf"
  | "find-in-project"
  | "find"
  | "close-tab";

export interface UpdateStatus {
  readonly state:
    "unsupported" | "idle" | "checking" | "current" | "downloading" | "ready" | "error";
  readonly version: string | null;
  readonly message: string | null;
}

export interface SyncAnchor {
  readonly line: number;
  readonly page: number;
  readonly y: number;
}

export type SyncMap = Readonly<Record<string, readonly SyncAnchor[]>>;

export interface PreviewDocument {
  readonly pdf: Uint8Array;
  readonly syncMap: SyncMap | null;
}

export interface SyncTexBox {
  readonly page: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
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

export type SaveResult = "saved" | "conflict";

export type ResolveBibErrorKind =
  "unrecognized" | "offline" | "notFound" | "rateLimited" | "invalid" | "timeout";

export interface ResolvedBibEntry {
  readonly key: string;
  readonly bibtex: string;
  readonly type: string;
  readonly title: string;
  readonly author: string;
  readonly year: string;
  readonly doi?: string;
  readonly duplicateOf?: string;
}

export type ResolveBibResult =
  | { readonly ok: true; readonly entry: ResolvedBibEntry }
  | { readonly ok: false; readonly kind: ResolveBibErrorKind; readonly message: string };

export interface AddBibEntryRequest {
  readonly file: string;
  readonly bibtex: string;
}

export type AddBibEntryErrorKind = "invalid" | "conflict" | "duplicate" | "dirty" | "error";

export type AddBibEntryResult =
  | { readonly ok: true; readonly key: string }
  | { readonly ok: false; readonly kind: AddBibEntryErrorKind; readonly message: string };

export interface LatexAppApi {
  readonly platform: string;
  openProject(root?: string): Promise<ProjectInfo | null>;
  showRecentProjectMenu(root: string): Promise<void>;
  onRecentProjectsChanged(listener: () => void): Unsubscribe;
  showProjectMenu(): Promise<void>;
  onProjectRenameRequested(listener: (root: string) => void): Unsubscribe;
  renameProject(root: string, name: string): Promise<void>;
  onProjectNameChanged(listener: (name: string) => void): Unsubscribe;
  getRecentProjectNames(): Promise<Readonly<Record<string, string>>>;
  showFileMenu(path: string): Promise<void>;
  onFileHistoryRequested(listener: (path: string) => void): Unsubscribe;
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string, baseText: string | null): Promise<SaveResult>;
  backupFile(path: string): Promise<string | null>;
  setActiveFile(path: string | null): void;
  requestCompile(options?: { readonly force: boolean }): void;
  readPdf(): Promise<PreviewDocument | null>;
  readPdfFile(path: string): Promise<Uint8Array>;
  readImageFile(path: string): Promise<Uint8Array>;
  openExternal(url: string): Promise<void>;
  createEntry(parentDir: string, name: string, kind: "file" | "directory"): Promise<string>;
  importFiles(files: readonly File[], targetDir: string): Promise<string[]>;
  readLog(): Promise<string>;
  readIndex(): Promise<ProjectIndexData | null>;
  searchText(query: string, buffers: Readonly<Record<string, string>>): Promise<TextSearchResults>;
  resolveBibEntry(input: string): Promise<ResolveBibResult>;
  addBibEntry(request: AddBibEntryRequest): Promise<AddBibEntryResult>;
  onCompileState(listener: (state: CompileState) => void): Unsubscribe;
  onTreeChanged(listener: (tree: readonly FileNode[]) => void): Unsubscribe;
  onFileChanged(listener: (path: string) => void): Unsubscribe;
  onSourcesChanged(listener: () => void): Unsubscribe;
  syncToPdf(path: string, line: number, column: number): Promise<SyncTexBox[]>;
  syncToSource(
    page: number,
    x: number,
    y: number,
  ): Promise<{ readonly file: string; readonly line: number } | null>;
  createProject(templateId: string): Promise<ProjectInfo | null>;
  savePdfAs(): Promise<void>;
  cleanBuild(): Promise<void>;
  revealProject(): void;
  onMenuCommand(listener: (command: MenuCommand) => void): Unsubscribe;
  onProjectOpened(listener: (project: ProjectInfo) => void): Unsubscribe;
  getUpdateStatus(): Promise<UpdateStatus>;
  checkForUpdates(): void;
  installUpdate(): void;
  onFlushRequest(flush: () => Promise<readonly string[]>): Unsubscribe;
  onUpdateStatus(listener: (status: UpdateStatus) => void): Unsubscribe;
  getTexStatus(): Promise<TexStatus>;
  installManagedTex(): void;
  chooseCustomTex(): Promise<void>;
  onTexStatus(listener: (status: TexStatus) => void): Unsubscribe;
  onWindowButtons(listener: (spaceTaken: boolean) => void): Unsubscribe;
  gitState(): Promise<GitState>;
  gitInit(): Promise<GitActionResult>;
  gitTrust(): Promise<GitActionResult>;
  gitStage(paths: readonly string[]): Promise<GitActionResult>;
  gitUnstage(paths: readonly string[]): Promise<GitActionResult>;
  gitDiscard(paths: readonly string[]): Promise<GitActionResult>;
  gitStageAll(): Promise<GitActionResult>;
  gitUnstageAll(): Promise<GitActionResult>;
  gitCommit(message: string): Promise<GitActionResult>;
  gitFinishMerge(): Promise<GitActionResult>;
  gitAbortMerge(): Promise<GitAbortResult>;
  gitShowBackup(): Promise<void>;
  gitResolveConflict(path: string, choice: GitConflictChoice): Promise<GitActionResult>;
  gitLog(request: GitLogRequest): Promise<readonly GitCommit[]>;
  gitCommitFiles(hash: string): Promise<readonly GitCommitFile[]>;
  gitDiffSides(target: GitDiffTarget): Promise<GitDiffSides>;
  gitFetch(): Promise<GitActionResult>;
  gitFetchUpstream(): Promise<GitActionResult>;
  gitMerge(root: string): Promise<GitMergeResult>;
  gitPush(root: string): Promise<GitActionResult>;
  gitSwitchBranch(name: string): Promise<GitActionResult>;
  gitCreateBranch(name: string): Promise<GitActionResult>;
  gitAddRemote(name: string, url: string): Promise<GitActionResult>;
  gitBranches(): Promise<GitBranches>;
  gitRemotes(): Promise<readonly GitRemote[]>;
  gitLineChanges(path: string): Promise<readonly GitLineChange[]>;
  onGitChanged(listener: () => void): Unsubscribe;
  getSettings(): Promise<AppSettings>;
  updateSettings(
    patch: Partial<
      Pick<
        AppSettings,
        | "texSource"
        | "theme"
        | "sidebarStyle"
        | "interfaceStyle"
        | "appIcon"
        | "sidebarCollapsed"
        | "scrollSync"
        | "vimMode"
        | "showHiddenFiles"
        | "editorFontSize"
        | "updateChannel"
        | "projectLayouts"
      >
    >,
  ): Promise<AppSettings>;
}

export const IpcChannel = {
  openProject: "project:open",
  showRecentProjectMenu: "project:recent-menu",
  recentProjectsChanged: "project:recents-changed",
  showProjectMenu: "project:menu",
  projectRenameRequested: "project:rename-requested",
  renameProject: "project:rename",
  projectNameChanged: "project:name-changed",
  recentProjectNames: "project:recent-names",
  showFileMenu: "file:menu",
  fileHistoryRequested: "file:history-requested",
  readFile: "file:read",
  readPdfFile: "file:read-pdf",
  readImageFile: "file:read-image",
  openExternal: "shell:open-external",
  createEntry: "file:create",
  importFiles: "file:import",
  writeFile: "file:write",
  backupFile: "file:backup",
  setActiveFile: "file:set-active",
  requestCompile: "compile:request",
  readPdf: "compile:read-pdf",
  readLog: "compile:read-log",
  readIndex: "project:read-index",
  searchText: "project:search-text",
  resolveBibEntry: "bib:resolve",
  addBibEntry: "bib:add",
  compileState: "compile:state",
  treeChanged: "project:tree-changed",
  fileChanged: "file:changed",
  sourcesChanged: "project:sources-changed",
  texStatus: "tex:status",
  createProject: "project:create",
  savePdfAs: "project:save-pdf",
  cleanBuild: "project:clean-build",
  revealProject: "project:reveal",
  menuCommand: "menu:command",
  projectOpened: "project:opened",
  updateStatus: "update:status",
  getUpdateStatus: "update:get-status",
  checkForUpdates: "update:check",
  installUpdate: "update:install",
  syncToPdf: "synctex:to-pdf",
  syncToSource: "synctex:to-source",
  getTexStatus: "tex:get-status",
  installManagedTex: "tex:install-managed",
  chooseCustomTex: "tex:choose-custom",
  getSettings: "settings:get",
  updateSettings: "settings:update",
  gitState: "git:state",
  gitInit: "git:init",
  gitTrust: "git:trust",
  gitStage: "git:stage",
  gitUnstage: "git:unstage",
  gitDiscard: "git:discard",
  gitStageAll: "git:stage-all",
  gitUnstageAll: "git:unstage-all",
  gitCommit: "git:commit",
  gitFinishMerge: "git:finish-merge",
  gitAbortMerge: "git:abort-merge",
  gitShowBackup: "git:show-backup",
  gitResolveConflict: "git:resolve-conflict",
  gitLog: "git:log",
  gitCommitFiles: "git:commit-files",
  gitDiffSides: "git:diff-sides",
  gitFetch: "git:fetch",
  gitFetchUpstream: "git:fetch-upstream",
  gitMerge: "git:merge",
  gitPush: "git:push",
  gitSwitchBranch: "git:switch-branch",
  gitCreateBranch: "git:create-branch",
  gitAddRemote: "git:add-remote",
  gitBranches: "git:branches",
  gitRemotes: "git:remotes",
  gitLineChanges: "git:line-changes",
  gitChanged: "git:changed",
  flushRequest: "app:flush-request",
  flushDone: "app:flush-done",
  windowButtons: "window:buttons",
} as const;
