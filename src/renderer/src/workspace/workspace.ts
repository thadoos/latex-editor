import { setDiagnostics } from "@codemirror/lint";
import {
  EditorSelection,
  type EditorState,
  type SelectionRange,
  type Text,
  type TransactionSpec,
} from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type {
  AddBibEntryRequest,
  AddBibEntryResult,
  CompileState,
  FileNode,
  LatexAppApi,
  ProjectIndexData,
  AppSettings,
  ProjectInfo,
  ProjectLayout,
  ResolveBibResult,
  SyncTexBox,
  TexStatus,
  UpdateStatus,
  TextMatch,
  TextSearchResults,
  MarkdownMode,
} from "../../../shared/api";
import { isEditable, isMarkdown, isOpenable, isPdf } from "../../../shared/file-types";

function lineStart(doc: Text, line: number): SelectionRange {
  return EditorSelection.cursor(doc.line(Math.min(Math.max(line, 1), doc.lines)).from);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
import {
  encodeDiffKey,
  isDiffKey,
  type GitConflict,
  type GitDiffTarget,
  type GitLineChange,
  type GitState,
} from "../../../shared/git";
import { DebouncedSaver } from "../editor/autosave";
import { blockAnchors, lineForOffset, offsetForLine } from "../markdown/scroll";
import { ImageStore } from "../markdown/image-store";
import { headingLine, resolveLink } from "../markdown/links";
import { diagnosticsFor } from "../editor/diagnostics";
import {
  conflictBlocks,
  nextConflict,
  previousConflict,
  setConflictMode,
} from "../editor/conflict-view";
import { applyGitLineChanges } from "../editor/git-gutter";
import {
  createLatexState,
  externalReload,
  lockCompartment,
  lockExtension,
  type EditorHooks,
} from "../editor/latex-extensions";
import { createMarkdownState } from "../editor/markdown-extensions";
import { defineVimCommands, vimCompartment, vimCursorSelection, vimExtension } from "../editor/vim";
import {
  closeTab,
  openTab,
  pinTab,
  recentOrder,
  reorderTab,
  replacedByOpen,
  type OpenMode,
  type Tabs,
} from "./tabs";
import { retainTabs, startSwitcher, stepSwitcher, type TabSwitcher } from "./tab-switcher";
import { canSyncToPdf, usesTextEditor } from "./tab-labels";
import { locateWord, type PdfTextHint } from "../sync/locate-word";
import { zoomedFontSize, type ZoomAction } from "../../../shared/zoom";

export const AUTOSAVE_DELAY_MS = 1000;
const LOCKED_MESSAGE = "Wait for the merge to finish";
export { isEditable, isOpenable, isPdf };

export type EditorSyncEvent = "jump" | "quiet";

export interface WorkspaceSnapshot {
  readonly project: ProjectInfo | null;
  readonly tree: readonly FileNode[];
  readonly openPaths: readonly string[];
  readonly activePath: string | null;
  readonly previewPath: string | null;
  readonly dirtyPaths: ReadonlySet<string>;
  readonly conflictPaths: ReadonlySet<string>;
  readonly merging: boolean;
  readonly unresolved: number;
  readonly conflicts: ReadonlyMap<string, GitConflict>;
  readonly conflictCount: number | null;
  readonly compile: CompileState;
  readonly autoCompile: boolean;
  readonly error: string | null;
  readonly index: ProjectIndexData | null;
  readonly tex: TexStatus | null;
  readonly settings: AppSettings | null;
  readonly update: UpdateStatus | null;
  readonly layout: ProjectLayout;
  readonly dialog: WorkspaceDialog;
  readonly tabSwitcher: TabSwitcher | null;
  readonly sidebarView: SidebarView;
  readonly recentNames: Readonly<Record<string, string>>;
  readonly renameRoot: string | null;
}

export type SidebarView = "files" | "git" | "outline" | "bibliography";

export type WorkspaceDialog =
  | "settings"
  | "shortcuts"
  | "new-project"
  | "add-bib"
  | "switch-project"
  | "search"
  | "command-palette"
  | "tab-switcher"
  | "rename-project"
  | null;

export const DEFAULT_LAYOUT: ProjectLayout = {
  sidebarWidth: 232,
  editorFraction: 0.5,
  viewMode: "split",
  markdownMode: "live",
  openPaths: [],
  activePath: null,
};

function withMembership(
  paths: ReadonlySet<string>,
  path: string,
  member: boolean,
): ReadonlySet<string> {
  if (paths.has(path) === member) {
    return paths;
  }
  const next = new Set(paths);
  if (member) {
    next.add(path);
  } else {
    next.delete(path);
  }
  return next;
}

function conflictsOf(state: GitState): ReadonlyMap<string, GitConflict> {
  const changes = state.kind === "repo" ? state.status.unstaged : [];
  return new Map(
    changes.flatMap(({ path, conflict }) => (conflict === undefined ? [] : [[path, conflict]])),
  );
}

function sameConflicts(
  left: ReadonlyMap<string, GitConflict>,
  right: ReadonlyMap<string, GitConflict>,
): boolean {
  return (
    left.size === right.size &&
    [...left].every(([path, conflict]) => {
      const other = right.get(path);
      return (
        other?.code === conflict.code &&
        other.resolution === conflict.resolution &&
        other.markerSize === conflict.markerSize
      );
    })
  );
}

function findFile(nodes: readonly FileNode[], path: string): boolean {
  return nodes.some(
    (node) => node.path === path || (node.children !== undefined && findFile(node.children, path)),
  );
}

const INITIAL_COMPILE_STATE: CompileState = {
  status: "idle",
  rootFile: null,
  pdfVersion: 0,
  durationMs: null,
  message: null,
  problems: [],
};

const SCROLL_PASSES = 3;

function scrollToLine(view: EditorView, position: number, line: number, passes: number): void {
  view.requestMeasure({
    read: () => view.lineBlockAt(position),
    write: (block) => {
      const top = offsetForLine(blockAnchors(view.state.doc, block), line);
      const moved = Math.abs(view.scrollDOM.scrollTop - top) >= 1;
      view.scrollDOM.scrollTop = top;
      if (moved && passes > 1) {
        scrollToLine(view, position, line, passes - 1);
      }
    },
  });
}

export class Workspace {
  #snapshot: WorkspaceSnapshot = {
    project: null,
    tree: [],
    openPaths: [],
    activePath: null,
    previewPath: null,
    dirtyPaths: new Set(),
    conflictPaths: new Set(),
    merging: false,
    unresolved: 0,
    conflicts: new Map(),
    conflictCount: null,
    compile: INITIAL_COMPILE_STATE,
    autoCompile: true,
    error: null,
    index: null,
    tex: null,
    settings: null,
    update: null,
    layout: DEFAULT_LAYOUT,
    dialog: null,
    tabSwitcher: null,
    sidebarView: "files",
    recentNames: {},
    renameRoot: null,
  };
  #adopted: ProjectInfo | null = null;
  #recentPaths: readonly string[] = [];
  #layoutTimer: ReturnType<typeof setTimeout> | null = null;
  #indexTimer: ReturnType<typeof setTimeout> | null = null;
  readonly #syncListeners = new Set<(boxes: readonly SyncTexBox[]) => void>();
  #latestSettingsWrite = 0;
  readonly #editorSyncListeners = new Set<(event: EditorSyncEvent) => void>();
  readonly #pdfFileListeners = new Set<(path: string) => void>();
  readonly #listeners = new Set<() => void>();
  readonly #documentListeners = new Set<(path: string) => void>();
  readonly #readingScrollListeners = new Set<(path: string) => void>();
  readonly #readingLines = new Map<string, number>();
  readonly #images = new ImageStore((path) => this.api.readImageFile(path));
  #pendingScroll: {
    readonly position: number;
    readonly y: "start" | "center";
    readonly line?: number;
  } | null = null;
  readonly #states = new Map<string, EditorState>();
  readonly #savedText = new Map<string, string>();
  readonly #saver: DebouncedSaver;
  #view: EditorView | null = null;
  #opening: Promise<unknown> = Promise.resolve();
  #compileOnSave = true;
  #gitMarkersRequest = 0;
  #gitRepo = false;
  #gitStatusLoaded = false;
  #runningGitStatus: Promise<void> | null = null;
  #pendingGitStatus: Promise<void> | null = null;
  #latestGitStatus: Promise<void> = Promise.resolve();
  #lock: Promise<void> | null = null;

  constructor(private readonly api: LatexAppApi) {
    this.#saver = new DebouncedSaver(AUTOSAVE_DELAY_MS, (path) => this.#save(path));
    defineVimCommands({
      write: () => {
        this.#withActivePath(() => this.saveAllAndCompile());
      },
      quit: () => {
        this.#withActivePath((path) => this.closeFile(path));
      },
      writeQuit: () => {
        this.#withActivePath(async (path) => {
          await this.saveAllAndCompile();
          await this.closeFile(path);
        });
      },
    });
    api.onCompileState((compile) => {
      const problemsChanged = compile.problems !== this.#snapshot.compile.problems;
      this.#update({ compile });
      if (problemsChanged && compile.status !== "compiling") {
        this.#applyDiagnostics();
        this.#scheduleIndexRefresh();
      }
    });
    api.onTreeChanged((tree) => {
      const { previewPath } = this.#snapshot;
      const previewDeleted =
        previewPath !== null &&
        findFile(this.#snapshot.tree, previewPath) &&
        !findFile(tree, previewPath);
      this.#update(previewDeleted ? { tree, previewPath: null } : { tree });
      this.#scheduleIndexRefresh();
    });
    api.onFileChanged((path) => {
      if (isPdf(path)) {
        this.#pdfFileListeners.forEach((listener) => {
          listener(path);
        });
        return;
      }
      void this.#handleExternalChange(path);
    });
    api.onGitChanged(() => {
      void this.#refreshGitStatus();
      void this.#refreshGitMarkers();
    });
    api.onSourcesChanged(() => {
      this.#scheduleIndexRefresh();
      this.#autoCompile();
    });
    api.onTexStatus((tex) => {
      this.#setTexStatus(tex);
    });
    api.onUpdateStatus((update) => {
      this.#update({ update });
    });
    api.onProjectOpened((project) => {
      void this.#adopt(project);
    });
    api.onFlushRequest(() => this.flushForClose());
    api.onRecentProjectsChanged(() => {
      void this.refreshSettings();
    });
    api.onProjectNameChanged((name) => {
      const { project } = this.#snapshot;
      if (project !== null) {
        this.#update({ project: { ...project, name } });
      }
    });
    api.onProjectRenameRequested((renameRoot) => {
      this.#update({ dialog: "rename-project", renameRoot });
    });
    void api.getSettings().then((settings) => {
      this.#update({ settings });
      void this.#refreshRecentNames();
    });
    void api.getUpdateStatus().then((update) => {
      this.#update({ update });
    });
    void api.getTexStatus().then((tex) => {
      if (this.#snapshot.tex === null) {
        this.#setTexStatus(tex);
      }
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  readonly getSnapshot = (): WorkspaceSnapshot => this.#snapshot;

  get editorView(): EditorView | null {
    return this.#view;
  }

  onEditorSync(listener: (event: EditorSyncEvent) => void): () => void {
    this.#editorSyncListeners.add(listener);
    return () => {
      this.#editorSyncListeners.delete(listener);
    };
  }

  documentText(path: string): string | null {
    return this.#states.get(path)?.doc.toString() ?? null;
  }

  onDocumentChanged(listener: (path: string) => void): () => void {
    this.#documentListeners.add(listener);
    return () => {
      this.#documentListeners.delete(listener);
    };
  }

  onReadingScroll(listener: (path: string) => void): () => void {
    this.#readingScrollListeners.add(listener);
    return () => {
      this.#readingScrollListeners.delete(listener);
    };
  }

  readingLine(path: string): number {
    return this.#readingLines.get(path) ?? 1;
  }

  setReadingLine(path: string, line: number): void {
    this.#readingLines.set(path, line);
  }

  restoreEditorPosition(): void {
    const view = this.#view;
    const pending = this.#pendingScroll;
    if (view === null || pending === null) {
      return;
    }
    this.#pendingScroll = null;
    const position = Math.min(pending.position, view.state.doc.length);
    const { line } = pending;
    if (line === undefined) {
      view.dispatch({ effects: EditorView.scrollIntoView(position, { y: pending.y }) });
    } else {
      scrollToLine(view, position, line, SCROLL_PASSES);
    }
    view.focus();
  }

  imageUrl(path: string): Promise<string> {
    return this.#images.url(path);
  }

  followLink(fromPath: string, href: string): void {
    const target = resolveLink(fromPath, href);
    if (target.kind === "external") {
      void this.#guard(() => this.api.openExternal(target.url));
    } else if (target.kind === "anchor") {
      void this.#showHeading(fromPath, target.slug);
    } else if (target.kind === "file" && isOpenable(target.path)) {
      const { path, slug } = target;
      void this.openFile(path, "permanent").then(() =>
        slug === null ? undefined : this.#showHeading(path, slug),
      );
    }
  }

  async #showHeading(path: string, slug: string): Promise<void> {
    const text = this.documentText(path);
    const line = text === null ? null : headingLine(text, slug);
    if (line === null) {
      return;
    }
    if (this.#snapshot.layout.markdownMode !== "reading") {
      await this.revealLine(path, line);
      return;
    }
    this.setReadingLine(path, line);
    this.#readingScrollListeners.forEach((listener) => {
      listener(path);
    });
  }

  #rememberPosition(mode: MarkdownMode): void {
    const view = this.#view;
    const path = this.#snapshot.activePath;
    const wasReading = this.#snapshot.layout.markdownMode === "reading";
    if (
      view === null ||
      path === null ||
      !isMarkdown(path) ||
      wasReading === (mode === "reading")
    ) {
      return;
    }
    const { doc } = view.state;
    if (mode === "reading") {
      const { scrollTop } = view.scrollDOM;
      const block = view.lineBlockAtHeight(scrollTop);
      this.setReadingLine(path, lineForOffset(blockAnchors(doc, block), scrollTop));
    } else {
      const line = this.readingLine(path);
      this.#pendingScroll = {
        position: lineStart(doc, Math.floor(line)).from,
        y: "start",
        line,
      };
    }
  }

  #setState(path: string, state: EditorState): void {
    const previous = this.#states.get(path);
    this.#states.set(path, state);
    if (previous !== undefined && previous.doc !== state.doc) {
      this.#documentListeners.forEach((listener) => {
        listener(path);
      });
    }
  }

  attachView(view: EditorView | null): void {
    this.#view = view;
    this.#syncView();
    void this.#refreshGitMarkers();
  }

  async openProject(root?: string): Promise<void> {
    if (this.#refusedWhileLocked() || (await this.#blockedByUnsaved())) {
      return;
    }
    const result = await this.#guard(() => this.api.openProject(root));
    if (root !== undefined || result !== null) {
      void this.refreshSettings();
    }
    const project = result?.value ?? null;
    if (project !== null) {
      await this.#adopt(project);
    }
  }

  async showRecentProjectMenu(root: string): Promise<void> {
    await this.#guard(() => this.api.showRecentProjectMenu(root));
  }

  async createProject(templateId: string): Promise<void> {
    if (this.#refusedWhileLocked() || (await this.#blockedByUnsaved())) {
      return;
    }
    const result = await this.#guard(() => this.api.createProject(templateId));
    const project = result?.value ?? null;
    if (project !== null) {
      this.#update({ dialog: null });
      await this.#adopt(project);
    }
  }

  async refreshSettings(): Promise<void> {
    const settings = await this.api.getSettings();
    this.#update({ settings });
    await this.#refreshRecentNames();
  }

  async renameProject(name: string): Promise<string | null> {
    const { renameRoot } = this.#snapshot;
    if (renameRoot === null) {
      return null;
    }
    try {
      await this.#saver.flushAll();
      await this.api.renameProject(renameRoot, name);
    } catch (error) {
      return errorMessage(error);
    }
    if (this.#snapshot.dialog === "rename-project") {
      this.#update({ dialog: null });
    }
    return null;
  }

  async #refreshRecentNames(): Promise<void> {
    const recentNames = await this.api.getRecentProjectNames().catch(() => null);
    if (recentNames !== null) {
      this.#update({ recentNames });
    }
  }

  async zoomEditorFont(action: ZoomAction): Promise<void> {
    const { settings } = this.#snapshot;
    if (settings === null) {
      return;
    }
    const editorFontSize = zoomedFontSize(settings.editorFontSize, action);
    this.#update({ settings: { ...settings, editorFontSize } });
    await this.updateSettings({ editorFontSize });
  }

  quietEditorSync(): void {
    this.#emitEditorSync("quiet");
  }

  async updateSettings(patch: Parameters<LatexAppApi["updateSettings"]>[0]): Promise<void> {
    const write = ++this.#latestSettingsWrite;
    const result = await this.#guard(() => this.api.updateSettings(patch));
    if (result !== null && write === this.#latestSettingsWrite) {
      this.#update({ settings: result.value });
    }
  }

  async createEntry(parentDir: string, name: string, kind: "file" | "directory"): Promise<void> {
    const result = await this.#guard(() => this.api.createEntry(parentDir, name, kind));
    if (result !== null && kind === "file" && isOpenable(result.value)) {
      await this.openFile(result.value, "permanent");
    }
  }

  async importFiles(files: readonly File[], targetDir: string): Promise<void> {
    if (files.length > 0) {
      await this.#guard(() => this.api.importFiles(files, targetDir));
    }
  }

  toggleSidebar(): void {
    const collapsed = this.#snapshot.settings?.sidebarCollapsed ?? false;
    void this.updateSettings({ sidebarCollapsed: !collapsed });
  }

  setSidebarView(view: SidebarView): void {
    this.#update({ sidebarView: view });
  }

  showSidebarView(view: SidebarView): void {
    this.setSidebarView(view);
    if (this.#snapshot.settings?.sidebarCollapsed === true) {
      void this.updateSettings({ sidebarCollapsed: false });
    }
  }

  setDialog(dialog: WorkspaceDialog): void {
    this.#update({ dialog });
  }

  setMarkdownMode(mode: MarkdownMode): void {
    this.#rememberPosition(mode);
    this.setLayout({ markdownMode: mode });
  }

  toggleMarkdownReading(): void {
    this.setMarkdownMode(this.#snapshot.layout.markdownMode === "reading" ? "live" : "reading");
  }

  leaveReading(): void {
    if (this.#snapshot.layout.markdownMode === "reading") {
      this.setMarkdownMode("live");
    }
  }

  setLayout(patch: Partial<ProjectLayout>): void {
    this.#update({ layout: { ...this.#snapshot.layout, ...patch } });
    this.#scheduleLayoutSave();
  }

  async savePdfAs(): Promise<void> {
    await this.#guard(() => this.api.savePdfAs());
  }

  async cleanBuild(): Promise<void> {
    if (this.#snapshot.project === null) {
      return;
    }
    await this.#guard(() => this.api.cleanBuild());
    this.compileNow();
  }

  revealProject(): void {
    if (this.#snapshot.project !== null) {
      this.api.revealProject();
    }
  }

  async #adopt(project: ProjectInfo): Promise<void> {
    await this.#saver.flushAll();
    this.#images.clear();
    this.#readingLines.clear();
    this.#pendingScroll = null;
    const saved = this.#snapshot.settings?.projectLayouts[project.root];
    this.#states.clear();
    this.#savedText.clear();
    this.#gitRepo = false;
    this.#gitStatusLoaded = false;
    this.#adopted = project;
    this.#update({
      project,
      tree: project.tree,
      openPaths: [],
      activePath: null,
      previewPath: null,
      dirtyPaths: new Set(),
      conflictPaths: new Set(),
      merging: false,
      unresolved: 0,
      conflicts: new Map(),
      conflictCount: null,
      compile: INITIAL_COMPILE_STATE,
      autoCompile: project.autoCompile,
      error: null,
      index: null,
      dialog: null,
      layout: { ...DEFAULT_LAYOUT, ...saved, openPaths: [], activePath: null },
    });
    this.#scheduleIndexRefresh();
    this.api.setActiveFile(null);
    this.#syncView();
    void this.#refreshGitStatus();
    void this.#requestGatedCompile();
    void this.refreshSettings();

    const toOpen = (saved?.openPaths ?? []).filter((path) => findFile(project.tree, path));
    if (toOpen.length === 0 && findFile(project.tree, "main.tex")) {
      toOpen.push("main.tex");
    }
    for (const path of toOpen) {
      await this.openFile(path, "permanent");
    }
    const active = saved?.activePath ?? null;
    if (active !== null && toOpen.includes(active)) {
      await this.openFile(active, "permanent");
    }
    this.#recentPaths = recentOrder([], this.#snapshot.openPaths, this.#snapshot.activePath);
  }

  #scheduleLayoutSave(): void {
    const root = this.#snapshot.project?.root;
    if (root === undefined) {
      return;
    }
    if (this.#layoutTimer !== null) {
      clearTimeout(this.#layoutTimer);
    }
    this.#layoutTimer = setTimeout(() => {
      this.#layoutTimer = null;
      if (this.#snapshot.settings === null || this.#snapshot.project?.root !== root) {
        return;
      }
      const { activePath } = this.#snapshot;
      const layout: ProjectLayout = {
        ...this.#snapshot.layout,
        openPaths: this.#snapshot.openPaths.filter((path) => !isDiffKey(path)),
        activePath: activePath !== null && isDiffKey(activePath) ? null : activePath,
      };
      const write = ++this.#latestSettingsWrite;
      void this.api.updateSettings({ projectLayouts: { [root]: layout } }).then(
        (updated) => {
          if (write === this.#latestSettingsWrite) {
            this.#update({ settings: updated });
          }
        },
        () => undefined,
      );
    }, 500);
  }

  openFile(path: string, mode: OpenMode = "preview"): Promise<void> {
    const project = this.#adopted;
    const opened = this.#opening.then(() => this.#open(project, path, mode));
    this.#opening = opened.catch(() => undefined);
    return opened;
  }

  openDiff(target: GitDiffTarget, mode: OpenMode = "preview"): void {
    void this.openFile(encodeDiffKey(target), mode);
  }

  async #open(project: ProjectInfo | null, path: string, mode: OpenMode): Promise<void> {
    if (!(isDiffKey(path) || isOpenable(path)) || this.#adopted !== project) {
      return;
    }
    if (isEditable(path) && !this.#states.has(path)) {
      const result = await this.#guard(() => this.api.readFile(path));
      if (result === null || this.#adopted !== project) {
        return;
      }
      const text = result.value;
      this.#setState(path, this.#initialState(path, text, 0));
      this.#savedText.set(path, text);
    }
    const closing = replacedByOpen(this.#tabs(), path, mode);
    if (closing !== null) {
      await this.#saver.flush(closing);
      if (this.#adopted !== project) {
        return;
      }
    }
    const tabs = this.#tabs();
    const replaced = replacedByOpen(tabs, path, mode);
    if (replaced !== null) {
      this.#discard(replaced);
    }
    this.#update({ ...openTab(tabs, path, mode), activePath: path });
    this.#announceActive(path);
    this.#syncView();
    void this.#refreshGitMarkers();
  }

  pinTab(path: string): void {
    const tabs = this.#tabs();
    const pinned = pinTab(tabs, path);
    if (pinned !== tabs) {
      this.#update(pinned);
    }
  }

  selectTab(position: number): void {
    const { openPaths } = this.#snapshot;
    const path = position >= 9 ? openPaths.at(-1) : openPaths[position - 1];
    if (path !== undefined && path !== this.#snapshot.activePath) {
      void this.openFile(path);
    }
  }

  stepTabSwitcher(backwards: boolean): void {
    const { dialog, tabSwitcher, openPaths, activePath } = this.#snapshot;
    if (tabSwitcher !== null) {
      this.#update({ tabSwitcher: stepSwitcher(tabSwitcher, backwards) });
      return;
    }
    if (dialog !== null) {
      return;
    }
    const started = startSwitcher(recentOrder(this.#recentPaths, openPaths, activePath), backwards);
    if (started !== null) {
      this.#update({ dialog: "tab-switcher", tabSwitcher: started });
    }
  }

  highlightTab(index: number): void {
    const { tabSwitcher } = this.#snapshot;
    if (tabSwitcher !== null && tabSwitcher.index !== index) {
      this.#update({ tabSwitcher: { paths: tabSwitcher.paths, index } });
    }
  }

  async commitTabSwitcher(): Promise<string | null> {
    const { tabSwitcher } = this.#snapshot;
    const path = tabSwitcher?.paths[tabSwitcher.index];
    if (path === undefined) {
      return null;
    }
    this.#update({ dialog: null });
    await this.openFile(path);
    if (this.#snapshot.activePath !== path || this.#snapshot.dialog !== null) {
      return null;
    }
    if (usesTextEditor(path)) {
      this.#view?.focus();
    }
    return path;
  }

  moveTab(path: string, before: string | null): void {
    const tabs = this.#tabs();
    const reordered = reorderTab(tabs, path, before);
    if (reordered !== tabs) {
      this.#update(reordered);
    }
  }

  async closeFile(path: string): Promise<void> {
    if (this.#snapshot.dirtyPaths.has(path)) {
      this.#saver.schedule(path);
    }
    await this.#saver.flush(path);
    if (this.#snapshot.conflictPaths.has(path) || this.#snapshot.dirtyPaths.has(path)) {
      return;
    }
    this.#closeTab(path);
  }

  #closeTab(path: string): void {
    const index = this.#snapshot.openPaths.indexOf(path);
    const tabs = closeTab(this.#tabs(), path);
    this.#discard(path);
    if (!tabs.openPaths.some(isMarkdown)) {
      this.#images.clear();
    }
    const activePath =
      this.#snapshot.activePath === path
        ? (tabs.openPaths[Math.min(index, tabs.openPaths.length - 1)] ?? null)
        : this.#snapshot.activePath;
    this.#update({ ...tabs, activePath });
    this.#announceActive(activePath);
    this.#syncView();
    void this.#refreshGitMarkers();
  }

  async revealLine(
    path: string,
    line: number | null,
    syncEvent: EditorSyncEvent = "jump",
  ): Promise<void> {
    await this.#reveal(path, (doc) => lineStart(doc, line ?? 1), syncEvent);
  }

  async #reveal(
    path: string,
    select: (doc: Text) => SelectionRange,
    syncEvent: EditorSyncEvent,
  ): Promise<void> {
    await this.openFile(path);
    const view = this.#view;
    if (view === null || this.#snapshot.activePath !== path) {
      return;
    }
    if (isMarkdown(path)) {
      this.leaveReading();
    }
    const selection = select(view.state.doc);
    if (this.#pendingScroll !== null) {
      this.#pendingScroll = { position: selection.from, y: "center" };
    }
    view.dispatch({
      selection,
      effects: EditorView.scrollIntoView(selection.from, { y: "center" }),
    });
    this.#emitEditorSync(syncEvent);
    view.focus();
  }

  async resolveBibEntry(input: string): Promise<ResolveBibResult> {
    try {
      return await this.api.resolveBibEntry(input);
    } catch (error) {
      return { ok: false, kind: "invalid", message: errorMessage(error) };
    }
  }

  async addBibEntry(request: AddBibEntryRequest): Promise<AddBibEntryResult> {
    if (this.#isLocked()) {
      return { ok: false, kind: "dirty", message: LOCKED_MESSAGE };
    }
    if (this.#snapshot.dirtyPaths.has(request.file)) {
      const name = request.file.split("/").pop() ?? request.file;
      return { ok: false, kind: "dirty", message: `Save ${name} first` };
    }
    try {
      return await this.api.addBibEntry(request);
    } catch (error) {
      return { ok: false, kind: "error", message: errorMessage(error) };
    }
  }

  searchText(query: string): Promise<TextSearchResults> {
    const buffers = Object.fromEntries(
      Array.from(this.#states, ([path, state]) => [path, state.doc.toString()]),
    );
    return this.api.searchText(query, buffers);
  }

  async openMatch(path: string, match?: TextMatch): Promise<void> {
    if (this.#snapshot.layout.viewMode === "preview") {
      this.setLayout({ viewMode: "split" });
    }
    await this.openFile(path, "permanent");
    const view = this.#view;
    if (view === null || this.#snapshot.activePath !== path || !usesTextEditor(path)) {
      return;
    }
    if (match !== undefined) {
      if (isMarkdown(path)) {
        this.leaveReading();
      }
      const doc = view.state.doc;
      const line = doc.line(Math.min(match.line, doc.lines));
      const from = Math.min(line.from + match.column, line.to);
      const to = Math.min(from + match.length, line.to);
      if (this.#pendingScroll !== null) {
        this.#pendingScroll = { position: from, y: "center" };
      }
      view.dispatch({
        selection: EditorSelection.range(from, to),
        effects: EditorView.scrollIntoView(from, { y: "center" }),
      });
      this.#emitEditorSync("jump");
    }
    view.focus();
  }

  onPdfFileChanged(listener: (path: string) => void): () => void {
    this.#pdfFileListeners.add(listener);
    return () => {
      this.#pdfFileListeners.delete(listener);
    };
  }

  onSyncToPdf(listener: (boxes: readonly SyncTexBox[]) => void): () => void {
    this.#syncListeners.add(listener);
    return () => {
      this.#syncListeners.delete(listener);
    };
  }

  async syncToPdf(): Promise<void> {
    const view = this.#view;
    const path = this.#snapshot.activePath;
    if (view === null || path === null || !canSyncToPdf(path)) {
      return;
    }
    const head = view.state.selection.main.head;
    const line = view.state.doc.lineAt(head);
    const boxes = await this.api.syncToPdf(path, line.number, head - line.from).catch(() => []);
    if (boxes.length > 0) {
      this.#syncListeners.forEach((listener) => {
        listener(boxes);
      });
    }
  }

  async syncToSource(page: number, x: number, y: number, hint: PdfTextHint | null): Promise<void> {
    const location = await this.api.syncToSource(page, x, y).catch(() => null);
    if (location === null) {
      return;
    }
    const select = (doc: Text) => {
      const word = hint === null ? null : locateWord(doc, location.line, hint);
      return word === null
        ? lineStart(doc, location.line)
        : EditorSelection.range(word.from, word.to);
    };
    await this.#reveal(location.file, select, "quiet");
  }

  insertText(text: string): void {
    const view = this.#view;
    const path = this.#snapshot.activePath;
    if (view === null || path === null || !usesTextEditor(path)) {
      return;
    }
    const { from, to } = view.state.selection.main;
    view.dispatch({
      changes: { from, to, insert: text },
      selection: EditorSelection.cursor(from + text.length),
      scrollIntoView: true,
    });
    view.focus();
  }

  async saveAll(): Promise<boolean> {
    this.#compileOnSave = false;
    try {
      const unsaved = await this.#flushPending();
      return unsaved.length === 0 && this.#snapshot.conflictPaths.size === 0;
    } finally {
      this.#compileOnSave = true;
    }
  }

  async saveAllAndCompile(): Promise<void> {
    await this.#saver.flushAll();
    this.api.requestCompile();
  }

  compileNow(): void {
    void this.#saver.flushAll().then(() => {
      this.api.requestCompile({ force: true });
    });
  }

  setAutoCompile(autoCompile: boolean): void {
    this.#update({ autoCompile });
    if (autoCompile) {
      void this.#saver.flushAll().then(() => this.#requestGatedCompile({ force: true }));
    }
  }

  stepConflict(direction: "next" | "previous"): void {
    const view = this.#view;
    if (view === null) {
      return;
    }
    const step = direction === "next" ? nextConflict : previousConflict;
    step({
      state: view.state,
      dispatch: (transaction) => {
        view.dispatch({ selection: transaction.newSelection, scrollIntoView: true });
      },
    });
    view.focus();
  }

  async reloadFromDisk(path: string): Promise<void> {
    if (this.#refusedWhileLocked()) {
      return;
    }
    const result = await this.#guard(() => this.api.readFile(path));
    const state = this.#states.get(path);
    if (result === null || state === undefined || this.#refusedWhileLocked()) {
      return;
    }
    this.#replaceBuffer(path, state, result.value);
  }

  async keepMine(path: string): Promise<void> {
    if (this.#refusedWhileLocked()) {
      return;
    }
    const result = await this.#guard(() => this.api.backupFile(path));
    if (result === null || !this.#snapshot.conflictPaths.has(path) || this.#refusedWhileLocked()) {
      return;
    }
    if (result.value === null) {
      this.#savedText.delete(path);
    } else {
      this.#savedText.set(path, result.value);
    }
    this.#setDirty(path, true);
    this.#setConflict(path, false);
    this.#saver.schedule(path);
    await this.#saver.flush(path);
  }

  async runLocked<T>(task: () => Promise<T>): Promise<{ readonly value: T } | null> {
    if (this.#isLocked()) {
      return null;
    }
    let release: () => void = () => undefined;
    this.#lock = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.#applyLock();
    try {
      if (!(await this.saveAll())) {
        this.#update({ error: "Resolve save conflicts first" });
        return null;
      }
      try {
        return { value: await task() };
      } finally {
        await this.#reloadAfterLock();
        await this.#refreshGitStatus();
      }
    } finally {
      this.#lock = null;
      this.#applyLock();
      release();
    }
  }

  async flushForClose(): Promise<readonly string[]> {
    while (this.#lock !== null) {
      await this.#lock;
    }
    return this.#flushPending();
  }

  async #flushPending(): Promise<readonly string[]> {
    this.#snapshot.dirtyPaths.forEach((path) => {
      this.#saver.schedule(path);
    });
    do {
      await this.#saver.flushAll();
    } while (this.#saver.pendingCount > 0);
    return [...this.#snapshot.dirtyPaths];
  }

  async installUpdate(): Promise<void> {
    const unsaved = await this.flushForClose();
    const path = unsaved.at(0);
    if (path !== undefined) {
      this.#update({ error: `Save ${path} before restarting to update.`, dialog: null });
      return;
    }
    this.api.installUpdate();
  }

  dismissError(): void {
    this.#update({ error: null });
  }

  #withActivePath(action: (path: string) => Promise<void>): void {
    const { activePath } = this.#snapshot;
    if (activePath !== null) {
      void action(activePath);
    }
  }

  #announceActive(path: string | null): void {
    if (path === null || !isDiffKey(path)) {
      this.api.setActiveFile(path);
    }
  }

  #tabs(): Tabs {
    const { openPaths, previewPath } = this.#snapshot;
    return { openPaths, previewPath };
  }

  #discard(path: string): void {
    this.#states.delete(path);
    this.#savedText.delete(path);
    this.#setConflict(path, false);
  }

  #isLocked(): boolean {
    return this.#lock !== null;
  }

  #refusedWhileLocked(): boolean {
    if (!this.#isLocked()) {
      return false;
    }
    this.#update({ error: LOCKED_MESSAGE, dialog: null });
    return true;
  }

  #applyLock(): void {
    const effects = lockCompartment.reconfigure(lockExtension(this.#isLocked()));
    this.#dispatchToStates(() => ({ effects }));
  }

  async #reloadAfterLock(): Promise<void> {
    for (const path of [...this.#states.keys()]) {
      const disk = await this.api.readFile(path).then(
        (text) => text,
        () => null,
      );
      const state = this.#states.get(path);
      if (state === undefined) {
        continue;
      }
      const dirty = this.#snapshot.dirtyPaths.has(path);
      if (disk === null) {
        if (!dirty && !this.#snapshot.conflictPaths.has(path)) {
          this.#closeTab(path);
        }
      } else if (disk !== this.#savedText.get(path)) {
        if (dirty) {
          this.#saver.cancel(path);
          this.#setConflict(path, true);
        } else {
          this.#freshBuffer(path, state, disk);
        }
      }
    }
    this.#syncView();
    void this.#refreshGitMarkers();
  }

  #freshBuffer(path: string, previous: EditorState, text: string): void {
    this.#saver.cancel(path);
    const head = Math.min(previous.selection.main.head, text.length);
    this.#setState(path, this.#initialState(path, text, head));
    this.#savedText.set(path, text);
    this.#setDirty(path, false);
    this.#setConflict(path, false);
  }

  #initialState(path: string, text: string, head: number): EditorState {
    const state = this.#createState(path, text);
    return state.update(
      setDiagnostics(state, diagnosticsFor(path, this.#snapshot.compile.problems, state.doc)),
      {
        selection: EditorSelection.cursor(head),
        effects: setConflictMode.of(this.#conflictMarkerSize(path)),
      },
    ).state;
  }

  async #blockedByUnsaved(): Promise<boolean> {
    const unsaved = await this.flushForClose();
    const conflicted = [...this.#snapshot.conflictPaths].at(0);
    const path = conflicted ?? unsaved.at(0);
    if (path === undefined) {
      return false;
    }
    this.#update({
      error:
        conflicted === undefined
          ? `Save ${path} before switching projects.`
          : `Resolve the conflict in ${path} before switching projects.`,
      dialog: null,
    });
    return true;
  }

  #emitEditorSync(event: EditorSyncEvent): void {
    this.#editorSyncListeners.forEach((listener) => {
      listener(event);
    });
  }

  #createState(path: string, text: string): EditorState {
    const hooks: EditorHooks = {
      onStateChanged: (state) => {
        this.#setState(path, state);
        this.#refreshConflictCount();
      },
      onContentShift: () => {
        this.#emitEditorSync("quiet");
      },
      onDocChanged: (state) => {
        this.pinTab(path);
        this.#setDirty(path, state.doc.toString() !== this.#savedText.get(path));
        this.#saver.schedule(path);
      },
      getIndex: () => this.#snapshot.index,
      syncToPdf: () => {
        void this.syncToPdf();
      },
    };
    if (!isMarkdown(path)) {
      return createLatexState(text, hooks, this.#vimMode(), this.#isLocked());
    }
    const live = {
      ...hooks,
      path,
      followLink: (href: string) => {
        this.followLink(path, href);
      },
      imageUrl: (image: string) => this.imageUrl(image),
    };
    return createMarkdownState(text, live, this.#vimMode(), this.#isLocked());
  }

  #vimMode(): boolean {
    return this.#snapshot.settings?.vimMode === true;
  }

  async #save(path: string): Promise<void> {
    const state = this.#states.get(path);
    if (state === undefined || this.#snapshot.conflictPaths.has(path)) {
      return;
    }
    const text = state.doc.toString();
    if (text === this.#savedText.get(path)) {
      this.#setDirty(path, false);
      return;
    }
    const result = await this.#guard(() =>
      this.api.writeFile(path, text, this.#savedText.get(path) ?? null),
    );
    if (result === null) {
      return;
    }
    if (result.value === "conflict") {
      this.#setConflict(path, true);
      return;
    }
    this.#savedText.set(path, text);
    this.#scheduleIndexRefresh();
    if (path === this.#snapshot.activePath) {
      void this.#refreshGitMarkers();
    }
    const current = this.#states.get(path)?.doc.toString();
    this.#setDirty(path, current !== text);
    if (this.#compileOnSave) {
      this.#autoCompile();
    }
  }

  #autoCompile(): void {
    if (this.#snapshot.autoCompile && this.#saver.pendingCount === 0) {
      void this.#requestGatedCompile();
    }
  }

  async #requestGatedCompile(...options: Parameters<LatexAppApi["requestCompile"]>): Promise<void> {
    const project = this.#adopted;
    await this.#firstGitStatus();
    if (this.#adopted === project && this.#snapshot.unresolved === 0) {
      this.api.requestCompile(...options);
    }
  }

  async #firstGitStatus(): Promise<void> {
    const project = this.#adopted;
    while (project !== null && this.#adopted === project && !this.#gitStatusLoaded) {
      await (this.#runningGitStatus ?? this.#pendingGitStatus ?? this.#refreshGitStatus());
    }
  }

  #refreshGitStatus(): Promise<void> {
    if (this.#pendingGitStatus !== null) {
      return this.#pendingGitStatus;
    }
    if (this.#runningGitStatus === null) {
      this.#latestGitStatus = this.#startGitStatusLoad();
      return this.#latestGitStatus;
    }
    const startPending = () => {
      this.#pendingGitStatus = null;
      return this.#startGitStatusLoad();
    };
    this.#pendingGitStatus = this.#runningGitStatus.then(startPending, startPending);
    this.#latestGitStatus = this.#pendingGitStatus;
    return this.#pendingGitStatus;
  }

  #startGitStatusLoad(): Promise<void> {
    const running = this.#loadGitStatus().finally(() => {
      this.#runningGitStatus = null;
    });
    this.#runningGitStatus = running;
    return running;
  }

  async #loadGitStatus(): Promise<void> {
    const project = this.#adopted;
    if (project === null) {
      return;
    }
    const state = await this.api.gitState().catch(() => null);
    if (this.#adopted !== project) {
      return;
    }
    this.#gitStatusLoaded = true;
    this.#gitRepo = state?.kind === "repo";
    if (state === null) {
      return;
    }
    const wasUnresolved = this.#snapshot.unresolved > 0;
    this.#applyGitStatus(state);
    if (wasUnresolved && this.#snapshot.unresolved === 0) {
      this.#autoCompile();
    }
  }

  #applyGitStatus(state: GitState): void {
    const merging = state.kind === "repo" && state.status.merging;
    const unresolved = state.kind === "repo" ? state.status.unresolved : 0;
    const next = conflictsOf(state);
    const conflicts = sameConflicts(this.#snapshot.conflicts, next)
      ? this.#snapshot.conflicts
      : next;
    if (
      merging !== this.#snapshot.merging ||
      unresolved !== this.#snapshot.unresolved ||
      conflicts !== this.#snapshot.conflicts
    ) {
      this.#update({ merging, unresolved, conflicts });
      this.#dispatchToStates((path) => ({
        effects: setConflictMode.of(this.#conflictMarkerSize(path)),
      }));
      this.#refreshConflictCount();
    }
  }

  #refreshConflictCount(): void {
    const path = this.#snapshot.activePath;
    const state = path === null ? undefined : this.#states.get(path);
    const conflictCount =
      path === null || state === undefined || this.#conflictMarkerSize(path) === null
        ? null
        : conflictBlocks(state).length;
    if (conflictCount !== this.#snapshot.conflictCount) {
      this.#update({ conflictCount });
    }
  }

  #conflictMarkerSize(path: string): number | null {
    const conflict = this.#snapshot.conflicts.get(path);
    return this.#snapshot.merging && conflict?.resolution === "markers"
      ? conflict.markerSize
      : null;
  }

  async #handleExternalChange(path: string): Promise<void> {
    if (this.#isLocked() || !this.#states.has(path)) {
      return;
    }
    const result = await this.#guard(() => this.api.readFile(path));
    if (result === null || this.#isLocked()) {
      return;
    }
    const state = this.#states.get(path);
    if (state === undefined) {
      return;
    }
    const disk = result.value;
    if (disk === this.#savedText.get(path)) {
      if (this.#snapshot.conflictPaths.has(path)) {
        this.#setConflict(path, false);
        this.#saver.schedule(path);
      }
      return;
    }
    if (this.#snapshot.dirtyPaths.has(path) && state.doc.toString() !== disk) {
      this.#saver.cancel(path);
      this.#setConflict(path, true);
      return;
    }
    this.#replaceBuffer(path, state, disk);
  }

  #replaceBuffer(path: string, state: EditorState, text: string): void {
    this.#saver.cancel(path);
    const transaction = {
      changes: { from: 0, to: state.doc.length, insert: text },
      annotations: externalReload.of(true),
    };
    if (this.#view !== null && this.#snapshot.activePath === path) {
      this.#view.dispatch(transaction);
      this.#setState(path, this.#view.state);
    } else {
      this.#setState(path, state.update(transaction).state);
    }
    this.#savedText.set(path, text);
    this.#setDirty(path, false);
    this.#setConflict(path, false);
  }

  #setTexStatus(tex: TexStatus): void {
    const becameReady = tex.state === "ready" && this.#snapshot.tex?.state !== "ready";
    this.#update({ tex });
    if (becameReady && this.#snapshot.project !== null) {
      void this.#requestGatedCompile({ force: true });
    }
  }

  #scheduleIndexRefresh(): void {
    if (this.#indexTimer !== null) {
      clearTimeout(this.#indexTimer);
    }
    this.#indexTimer = setTimeout(() => {
      this.#indexTimer = null;
      void this.api.readIndex().then(
        (index) => {
          this.#update({ index });
        },
        () => undefined,
      );
    }, 300);
  }

  #applyDiagnostics(): void {
    const { problems } = this.#snapshot.compile;
    this.#dispatchToStates((path, state) =>
      setDiagnostics(state, diagnosticsFor(path, problems, state.doc)),
    );
  }

  #applyVimMode(): void {
    const effects = vimCompartment.reconfigure(vimExtension(this.#vimMode()));
    this.#dispatchToStates(() => ({ effects }));
  }

  #dispatchToStates(specFor: (path: string, state: EditorState) => TransactionSpec): void {
    for (const [path, state] of this.#states) {
      const spec = specFor(path, state);
      if (this.#view !== null && this.#snapshot.activePath === path) {
        this.#view.dispatch(spec);
        this.#setState(path, this.#view.state);
      } else {
        this.#setState(path, state.update(spec).state);
      }
    }
  }

  #setDirty(path: string, dirty: boolean): void {
    const dirtyPaths = withMembership(this.#snapshot.dirtyPaths, path, dirty);
    if (dirtyPaths !== this.#snapshot.dirtyPaths) {
      this.#update({ dirtyPaths });
    }
  }

  #setConflict(path: string, conflicted: boolean): void {
    const conflictPaths = withMembership(this.#snapshot.conflictPaths, path, conflicted);
    if (conflictPaths !== this.#snapshot.conflictPaths) {
      this.#update({ conflictPaths });
    }
  }

  #settleTabSwitcher(): void {
    const { dialog, tabSwitcher, openPaths } = this.#snapshot;
    if (tabSwitcher === null) {
      return;
    }
    const shown = dialog === "tab-switcher";
    const next = shown ? retainTabs(tabSwitcher, openPaths) : null;
    if (next !== tabSwitcher) {
      this.#snapshot = {
        ...this.#snapshot,
        tabSwitcher: next,
        dialog: shown && next === null ? null : dialog,
      };
    }
  }

  async #refreshGitMarkers(): Promise<void> {
    const request = ++this.#gitMarkersRequest;
    const project = this.#adopted;
    const path = this.#snapshot.activePath;
    if (project === null || path === null || !usesTextEditor(path)) {
      return;
    }
    const changes = await this.#loadLineChanges(project, path);
    if (
      request !== this.#gitMarkersRequest ||
      this.#adopted !== project ||
      this.#snapshot.activePath !== path
    ) {
      return;
    }
    if (this.#view !== null) {
      applyGitLineChanges(this.#view, changes);
    }
  }

  async #loadLineChanges(project: ProjectInfo, path: string): Promise<readonly GitLineChange[]> {
    try {
      await this.#latestGitStatus;
      return this.#adopted === project && this.#gitRepo ? await this.api.gitLineChanges(path) : [];
    } catch {
      if (this.#adopted === project) {
        this.#gitRepo = false;
      }
      return [];
    }
  }

  #syncView(): void {
    this.#refreshConflictCount();
    const view = this.#view;
    if (view === null) {
      return;
    }
    const path = this.#snapshot.activePath;
    const stored = path === null ? undefined : this.#states.get(path);
    if (path === null || stored === undefined || view.state === stored) {
      return;
    }
    const state = this.#vimMode()
      ? stored.update({ selection: vimCursorSelection(stored.selection) }).state
      : stored;
    this.#setState(path, state);
    this.#emitEditorSync("quiet");
    view.setState(state);
  }

  async #guard<T>(action: () => Promise<T>): Promise<{ readonly value: T } | null> {
    try {
      return { value: await action() };
    } catch (error) {
      this.#update({ error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }

  #update(patch: Partial<WorkspaceSnapshot>): void {
    const tabsChanged =
      (patch.openPaths !== undefined && patch.openPaths !== this.#snapshot.openPaths) ||
      (patch.activePath !== undefined && patch.activePath !== this.#snapshot.activePath);
    const wasVimMode = this.#vimMode();
    this.#snapshot = { ...this.#snapshot, ...patch };
    if (wasVimMode !== this.#vimMode()) {
      this.#applyVimMode();
    }
    if (tabsChanged) {
      const { openPaths, activePath } = this.#snapshot;
      this.#recentPaths = recentOrder(this.#recentPaths, openPaths, activePath);
    }
    this.#settleTabSwitcher();
    if (tabsChanged && patch.project === undefined) {
      this.#scheduleLayoutSave();
    }
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
