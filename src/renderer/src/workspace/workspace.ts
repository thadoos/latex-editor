import { setDiagnostics } from "@codemirror/lint";
import { EditorSelection, type EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type {
  CompileState,
  FileNode,
  LatexAppApi,
  ProjectIndexData,
  ProjectInfo,
  SyncTexBox,
  TexStatus,
} from "../../../shared/api";
import { DebouncedSaver } from "../editor/autosave";
import { diagnosticsFor } from "../editor/diagnostics";
import { createLatexState, externalReload } from "../editor/latex-extensions";

export const AUTOSAVE_DELAY_MS = 1000;

const EDITABLE_EXTENSIONS = new Set([
  "tex",
  "bib",
  "sty",
  "cls",
  "bst",
  "bbx",
  "cbx",
  "def",
  "txt",
  "md",
  "json",
]);

export function isEditable(path: string): boolean {
  const extension = path.split(".").pop()?.toLowerCase() ?? "";
  return EDITABLE_EXTENSIONS.has(extension);
}

export interface WorkspaceSnapshot {
  readonly project: ProjectInfo | null;
  readonly tree: readonly FileNode[];
  readonly openPaths: readonly string[];
  readonly activePath: string | null;
  readonly dirtyPaths: ReadonlySet<string>;
  readonly compile: CompileState;
  readonly autoCompile: boolean;
  readonly error: string | null;
  readonly index: ProjectIndexData | null;
  readonly tex: TexStatus | null;
}

const INITIAL_COMPILE_STATE: CompileState = {
  status: "idle",
  rootFile: null,
  pdfVersion: 0,
  durationMs: null,
  message: null,
  problems: [],
};

export class Workspace {
  #snapshot: WorkspaceSnapshot = {
    project: null,
    tree: [],
    openPaths: [],
    activePath: null,
    dirtyPaths: new Set(),
    compile: INITIAL_COMPILE_STATE,
    autoCompile: true,
    error: null,
    index: null,
    tex: null,
  };
  #indexTimer: ReturnType<typeof setTimeout> | null = null;
  readonly #syncListeners = new Set<(boxes: readonly SyncTexBox[]) => void>();
  readonly #listeners = new Set<() => void>();
  readonly #states = new Map<string, EditorState>();
  readonly #savedText = new Map<string, string>();
  readonly #saver: DebouncedSaver;
  #view: EditorView | null = null;

  constructor(private readonly api: LatexAppApi) {
    this.#saver = new DebouncedSaver(AUTOSAVE_DELAY_MS, (path) => this.#save(path));
    api.onCompileState((compile) => {
      const problemsChanged = compile.problems !== this.#snapshot.compile.problems;
      this.#update({ compile });
      if (problemsChanged && compile.status !== "compiling") {
        this.#applyDiagnostics();
        this.#scheduleIndexRefresh();
      }
    });
    api.onTreeChanged((tree) => {
      this.#update({ tree });
      this.#scheduleIndexRefresh();
    });
    api.onFileChanged((path) => {
      void this.#handleExternalChange(path);
    });
    api.onTexStatus((tex) => {
      this.#setTexStatus(tex);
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

  attachView(view: EditorView | null): void {
    this.#view = view;
    this.#syncView();
  }

  async openProject(): Promise<void> {
    await this.#saver.flushAll();
    const result = await this.#guard(() => this.api.openProject());
    const project = result?.value ?? null;
    if (project === null) {
      return;
    }
    this.#states.clear();
    this.#savedText.clear();
    this.#update({
      project,
      tree: project.tree,
      openPaths: [],
      activePath: null,
      dirtyPaths: new Set(),
      compile: INITIAL_COMPILE_STATE,
      autoCompile: project.autoCompile,
      error: null,
      index: null,
    });
    this.#scheduleIndexRefresh();
    this.api.setActiveFile(null);
    this.#syncView();
    this.api.requestCompile();
  }

  async openFile(path: string): Promise<void> {
    if (!isEditable(path)) {
      return;
    }
    if (!this.#states.has(path)) {
      const result = await this.#guard(() => this.api.readFile(path));
      if (result === null) {
        return;
      }
      const text = result.value;
      const state = this.#createState(path, text);
      this.#states.set(
        path,
        state.update(
          setDiagnostics(state, diagnosticsFor(path, this.#snapshot.compile.problems, state.doc)),
        ).state,
      );
      this.#savedText.set(path, text);
    }
    const openPaths = this.#snapshot.openPaths.includes(path)
      ? this.#snapshot.openPaths
      : [...this.#snapshot.openPaths, path];
    this.#update({ openPaths, activePath: path });
    this.api.setActiveFile(path);
    this.#syncView();
  }

  async closeFile(path: string): Promise<void> {
    await this.#saver.flush(path);
    const index = this.#snapshot.openPaths.indexOf(path);
    const openPaths = this.#snapshot.openPaths.filter((open) => open !== path);
    this.#states.delete(path);
    this.#savedText.delete(path);
    const activePath =
      this.#snapshot.activePath === path
        ? (openPaths[Math.min(index, openPaths.length - 1)] ?? null)
        : this.#snapshot.activePath;
    this.#update({ openPaths, activePath });
    this.api.setActiveFile(activePath);
    this.#syncView();
  }

  async revealLine(path: string, line: number | null): Promise<void> {
    await this.openFile(path);
    const view = this.#view;
    if (view === null || this.#snapshot.activePath !== path) {
      return;
    }
    const doc = view.state.doc;
    const target = doc.line(Math.min(Math.max(line ?? 1, 1), doc.lines));
    view.dispatch({
      selection: EditorSelection.cursor(target.from),
      effects: EditorView.scrollIntoView(target.from, { y: "center" }),
    });
    view.focus();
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
    if (view === null || path === null) {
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

  async syncToSource(page: number, x: number, y: number): Promise<void> {
    const location = await this.api.syncToSource(page, x, y).catch(() => null);
    if (location !== null) {
      await this.revealLine(location.file, location.line);
    }
  }

  insertText(text: string): void {
    const view = this.#view;
    if (view === null || this.#snapshot.activePath === null) {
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
      this.compileNow();
    }
  }

  dismissError(): void {
    this.#update({ error: null });
  }

  #createState(path: string, text: string): EditorState {
    return createLatexState(text, {
      onDocChanged: (state) => {
        this.#states.set(path, state);
        this.#setDirty(path, state.doc.toString() !== this.#savedText.get(path));
        this.#saver.schedule(path);
      },
      getIndex: () => this.#snapshot.index,
      syncToPdf: () => {
        void this.syncToPdf();
      },
    });
  }

  async #save(path: string): Promise<void> {
    const state = this.#states.get(path);
    if (state === undefined) {
      return;
    }
    const text = state.doc.toString();
    if (text === this.#savedText.get(path)) {
      this.#setDirty(path, false);
      return;
    }
    if ((await this.#guard(() => this.api.writeFile(path, text))) === null) {
      return;
    }
    this.#savedText.set(path, text);
    this.#scheduleIndexRefresh();
    const current = this.#states.get(path)?.doc.toString();
    this.#setDirty(path, current !== text);
    if (this.#snapshot.autoCompile && this.#saver.pendingCount === 0) {
      this.api.requestCompile();
    }
  }

  async #handleExternalChange(path: string): Promise<void> {
    const state = this.#states.get(path);
    if (state === undefined) {
      return;
    }
    const dirty = this.#snapshot.dirtyPaths.has(path);
    if (
      dirty &&
      !window.confirm(`${path} changed on disk. Reload it and discard your unsaved edits?`)
    ) {
      return;
    }
    this.#saver.cancel(path);
    const result = await this.#guard(() => this.api.readFile(path));
    if (result === null) {
      return;
    }
    const text = result.value;
    const transaction = {
      changes: { from: 0, to: state.doc.length, insert: text },
      annotations: externalReload.of(true),
    };
    if (this.#view !== null && this.#snapshot.activePath === path) {
      this.#view.dispatch(transaction);
      this.#states.set(path, this.#view.state);
    } else {
      this.#states.set(path, state.update(transaction).state);
    }
    this.#savedText.set(path, text);
    this.#setDirty(path, false);
  }

  #setTexStatus(tex: TexStatus): void {
    const becameReady = tex.state === "ready" && this.#snapshot.tex?.state !== "ready";
    this.#update({ tex });
    if (becameReady && this.#snapshot.project !== null) {
      this.api.requestCompile({ force: true });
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
    for (const [path, state] of this.#states) {
      const effect = setDiagnostics(state, diagnosticsFor(path, problems, state.doc));
      if (this.#view !== null && this.#snapshot.activePath === path) {
        this.#view.dispatch(effect);
        this.#states.set(path, this.#view.state);
      } else {
        this.#states.set(path, state.update(effect).state);
      }
    }
  }

  #setDirty(path: string, dirty: boolean): void {
    if (this.#snapshot.dirtyPaths.has(path) === dirty) {
      return;
    }
    const dirtyPaths = new Set(this.#snapshot.dirtyPaths);
    if (dirty) {
      dirtyPaths.add(path);
    } else {
      dirtyPaths.delete(path);
    }
    this.#update({ dirtyPaths });
  }

  #syncView(): void {
    const view = this.#view;
    if (view === null) {
      return;
    }
    const path = this.#snapshot.activePath;
    const state = path === null ? undefined : this.#states.get(path);
    if (state !== undefined && view.state !== state) {
      view.setState(state);
    }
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
    this.#snapshot = { ...this.#snapshot, ...patch };
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
