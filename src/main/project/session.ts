import { createHash } from "node:crypto";
import { readFile, rm, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import type {
  CompileState,
  FileNode,
  PreviewDocument,
  ProjectIndexData,
  ProjectInfo,
  SaveResult,
  SyncTexBox,
  TextSearchResults,
} from "../../shared/api";
import { isEditable, isImage } from "../../shared/file-types";
import { createBackup } from "../backup";
import { Compiler } from "../compile/compiler";
import { CompileScheduler } from "../compile/scheduler";
import { forwardSearch, inverseSearch, type SourceLocation } from "../compile/synctex";
import { buildSyncMap } from "../compile/synctex-map";
import { listInstalledPackages } from "../tex/installed-packages";
import type { TexInstall } from "../tex/locate";
import { findPackageForFile, installPackage } from "../tex/tlmgr";
import { parseBib, type ParsedBibEntry } from "./bib-parser";
import { BUILD_DIR_NAME, SETTINGS_FILE_NAME } from "./ignore";
import { createEntry, importEntries, type EntryKind } from "./file-ops";
import { resolveRealProjectPath, toProjectRelative } from "./paths";
import { buildProjectIndex } from "./project-index";
import {
  DEFAULT_SETTINGS,
  readProjectSettings,
  writeProjectName,
  type ProjectSettings,
} from "./settings";
import { searchText } from "./text-search";
import {
  decodeText,
  DEFAULT_TEXT_FORMAT,
  encodeText,
  readTextFile,
  writeFileAtomic,
  type TextFormat,
} from "./text-files";
import { filterHiddenEntries, listDirectories, listFiles, readProjectTree } from "./tree";
import { watchProject, type ProjectWatcher } from "./watcher";

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

export interface SessionEvents {
  readonly compileState: (state: CompileState) => void;
  readonly treeChanged: (tree: readonly FileNode[]) => void;
  readonly fileChanged: (relativePath: string) => void;
  readonly sourcesChanged: () => void;
  readonly nameChanged: (name: string) => void;
}

interface KnownFile {
  readonly format: TextFormat;
  readonly hash: string;
}

const SEARCH_FILE_BYTES = 5 * 1024 * 1024;
const SEARCH_MATCH_LIMIT = 200;

function hashOf(text: string | Uint8Array): string {
  return createHash("sha256").update(text).digest("hex");
}

async function readExistingFile(path: string): Promise<Buffer | null> {
  try {
    return await readFile(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

export class ProjectSession {
  #tree: readonly FileNode[] = [];
  #showHiddenFiles = true;
  #settings: ProjectSettings = DEFAULT_SETTINGS;
  #activeFile: string | null = null;
  #knownFiles = new Map<string, KnownFile>();
  #knownPdfs = new Map<string, string>();
  #watcher: ProjectWatcher | null = null;
  #preview: PreviewDocument | null = null;
  #synctexPdf: string | null = null;
  #forceNextCompile = false;
  #compileState: CompileState = {
    status: "idle",
    rootFile: null,
    pdfVersion: 0,
    durationMs: null,
    message: null,
    problems: [],
  };
  #lastLog = "";
  #installedPackages: Promise<string[]> | null = null;
  readonly #compiler: Compiler;
  readonly #scheduler: CompileScheduler;

  private constructor(
    readonly root: string,
    private readonly tex: () => Promise<TexInstall | null>,
    private readonly events: SessionEvents,
  ) {
    this.#compiler = new Compiler({
      root,
      tex,
      settings: () => this.#settings,
      activeFile: () => this.#activeFile,
      texFiles: () => listFiles(this.#tree).filter((file) => file.endsWith(".tex")),
      directories: () => listDirectories(this.#tree),
      readText: (relativePath) => this.#readTextOrNull(relativePath),
      packages: { find: findPackageForFile, install: installPackage },
    });
    this.#scheduler = new CompileScheduler(() => this.#runCompile());
  }

  static async open(
    root: string,
    tex: () => Promise<TexInstall | null>,
    events: SessionEvents,
    showHiddenFiles = true,
  ): Promise<ProjectSession> {
    const session = new ProjectSession(root, tex, events);
    session.#showHiddenFiles = showHiddenFiles;
    session.#settings = await readProjectSettings(root);
    session.#tree = await readProjectTree(root);
    session.#watcher = watchProject(root, (paths) => {
      void session.#handleExternalChanges(paths);
    });
    return session;
  }

  info(): ProjectInfo {
    return {
      root: this.root,
      name: this.#displayName(),
      tree: this.#visibleTree(),
      autoCompile: this.#settings.autoCompile,
    };
  }

  async rename(name: string): Promise<void> {
    await writeProjectName(this.root, name);
    const stored = await readProjectSettings(this.root);
    this.#applySettings({ ...this.#settings, name: stored.name });
  }

  async readFile(relativePath: string): Promise<string> {
    const absolute = await resolveRealProjectPath(this.root, relativePath);
    const { text, format } = await readTextFile(absolute);
    this.#knownFiles.set(relativePath, { format, hash: hashOf(text) });
    return text;
  }

  async readImageFile(relativePath: string): Promise<Uint8Array> {
    if (!isImage(relativePath)) {
      throw new Error(`${relativePath} is not an image.`);
    }
    const absolute = await resolveRealProjectPath(this.root, relativePath);
    const { size } = await stat(absolute);
    if (size > MAX_IMAGE_BYTES) {
      throw new Error(`${relativePath} is too large to show.`);
    }
    return new Uint8Array(await readFile(absolute));
  }

  async readPdfFile(relativePath: string): Promise<Uint8Array> {
    if (!relativePath.toLowerCase().endsWith(".pdf")) {
      throw new Error(`${relativePath} is not a PDF.`);
    }
    const absolute = await resolveRealProjectPath(this.root, relativePath);
    const bytes = new Uint8Array(await readFile(absolute));
    this.#knownPdfs.set(relativePath, hashOf(bytes));
    return bytes;
  }

  async createEntry(parentDir: string, name: string, kind: EntryKind): Promise<string> {
    const created = await createEntry(this.root, parentDir, name, kind);
    await this.#refreshTree();
    return created;
  }

  async importEntries(sources: readonly string[], targetDir: string): Promise<string[]> {
    const imported = await importEntries(this.root, sources, targetDir);
    await this.#refreshTree();
    return imported;
  }

  async writeFile(
    relativePath: string,
    text: string,
    baseText: string | null,
  ): Promise<SaveResult> {
    const absolute = await resolveRealProjectPath(this.root, relativePath);
    const bytes = await readExistingFile(absolute);
    const disk = bytes === null ? null : decodeText(bytes);
    if (baseText !== null && disk?.text !== baseText && disk?.text !== text) {
      return "conflict";
    }
    const format =
      disk?.format ?? this.#knownFiles.get(relativePath)?.format ?? DEFAULT_TEXT_FORMAT;
    this.#knownFiles.set(relativePath, { format, hash: hashOf(text) });
    await writeFileAtomic(absolute, encodeText(text, format));
    return "saved";
  }

  async backupFile(relativePath: string, backupRoot: string): Promise<string | null> {
    const absolute = await resolveRealProjectPath(this.root, relativePath);
    const data = await readExistingFile(absolute);
    if (data === null) {
      return null;
    }
    const path = toProjectRelative(this.root, absolute);
    await createBackup(backupRoot, "keep-mine", [{ path, area: "files", data }]);
    return decodeText(data).text;
  }

  setActiveFile(relativePath: string | null): void {
    this.#activeFile = relativePath;
  }

  requestCompile(force = false): void {
    this.#forceNextCompile ||= force;
    void this.#scheduler.request();
  }

  async readIndex(): Promise<ProjectIndexData> {
    const tex = await this.tex();
    if (tex !== null) {
      this.#installedPackages ??= listInstalledPackages(tex);
    }
    const [index, installedPackages] = await Promise.all([
      buildProjectIndex({
        files: listFiles(this.#tree),
        rootFile: this.#compileState.rootFile,
        readText: (path) => this.#readTextOrNull(path),
      }),
      this.#installedPackages ?? [],
    ]);
    return { ...index, installedPackages };
  }

  async readBibEntries(): Promise<ParsedBibEntry[]> {
    const bibFiles = listFiles(this.#tree).filter((file) => file.toLowerCase().endsWith(".bib"));
    const texts = await Promise.all(bibFiles.map((file) => this.#readTextOrNull(file)));
    return texts.flatMap((text) => (text === null ? [] : parseBib(text)));
  }

  searchText(query: string, buffers: Readonly<Record<string, string>>): Promise<TextSearchResults> {
    return searchText({
      files: listFiles(this.#tree).filter(isEditable),
      query,
      buffers,
      limit: SEARCH_MATCH_LIMIT,
      readText: (path) => this.#readSearchableText(path),
    });
  }

  get lastLog(): string {
    return this.#lastLog;
  }

  async syncToPdf(path: string, line: number, column: number): Promise<SyncTexBox[]> {
    const tex = await this.tex();
    if (tex === null || this.#synctexPdf === null) {
      return [];
    }
    const source = await resolveRealProjectPath(this.root, path);
    return forwardSearch(tex, this.#synctexPdf, source, line, column);
  }

  async syncToSource(page: number, x: number, y: number): Promise<SourceLocation | null> {
    const tex = await this.tex();
    if (tex === null || this.#synctexPdf === null) {
      return null;
    }
    return inverseSearch(tex, this.root, this.#synctexPdf, page, x, y);
  }

  get pdfFileName(): string {
    const root = this.#compileState.rootFile;
    return `${root === null ? basename(this.root) : basename(root).replace(/\.[^.]+$/, "")}.pdf`;
  }

  async cleanBuild(): Promise<void> {
    await rm(join(this.root, BUILD_DIR_NAME), { recursive: true, force: true });
    this.#synctexPdf = null;
  }

  get lastGoodPdf(): Uint8Array | null {
    return this.#preview?.pdf ?? null;
  }

  get preview(): PreviewDocument | null {
    return this.#preview;
  }

  close(): void {
    this.#watcher?.close();
    this.#watcher = null;
  }

  async #readSearchableText(relativePath: string): Promise<string | null> {
    try {
      const absolute = await resolveRealProjectPath(this.root, relativePath);
      const { size } = await stat(absolute);
      return size > SEARCH_FILE_BYTES ? null : (await readTextFile(absolute)).text;
    } catch {
      return null;
    }
  }

  async #readTextOrNull(relativePath: string): Promise<string | null> {
    try {
      const absolute = await resolveRealProjectPath(this.root, relativePath);
      return (await readTextFile(absolute)).text;
    } catch {
      return null;
    }
  }

  #publishCompileState(next: Partial<CompileState>): void {
    this.#compileState = { ...this.#compileState, ...next };
    this.events.compileState(this.#compileState);
  }

  async #runCompile(): Promise<void> {
    this.#publishCompileState({ status: "compiling", message: null });
    try {
      const force = this.#forceNextCompile;
      this.#forceNextCompile = false;
      const outcome = await this.#compiler.compile({
        force,
        onProgress: (message) => {
          this.#publishCompileState({ status: "compiling", message });
        },
      });
      if (outcome.pdf !== null) {
        const syncMap =
          outcome.synctex === undefined ? null : await buildSyncMap(this.root, outcome.synctex);
        this.#preview = { pdf: outcome.pdf, syncMap };
        this.#synctexPdf = outcome.synctexPdfPath ?? null;
      }
      this.#lastLog = outcome.log;
      this.#publishCompileState({
        status: outcome.status,
        rootFile: outcome.rootFile,
        durationMs: Math.round(outcome.durationMs),
        message: outcome.message,
        problems: outcome.problems,
        pdfVersion:
          outcome.pdf === null ? this.#compileState.pdfVersion : this.#compileState.pdfVersion + 1,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.#publishCompileState({
        status: "failed",
        message,
        problems: [{ severity: "error", file: null, line: null, message }],
      });
    }
  }

  async #handleExternalChanges(paths: ReadonlySet<string>): Promise<void> {
    if (this.#watcher === null) {
      return;
    }
    let buildSettingsChanged = false;
    if (paths.has(SETTINGS_FILE_NAME)) {
      const next = await readProjectSettings(this.root);
      buildSettingsChanged =
        next.rootFile !== this.#settings.rootFile ||
        next.engine !== this.#settings.engine ||
        next.autoCompile !== this.#settings.autoCompile;
      this.#applySettings(next);
    }
    await this.#refreshTree();
    let sourcesChanged = false;
    for (const relativePath of paths) {
      const changed = await this.#detectExternalChange(relativePath);
      sourcesChanged ||= changed && (relativePath !== SETTINGS_FILE_NAME || buildSettingsChanged);
    }
    if (sourcesChanged && this.#isOpen()) {
      this.events.sourcesChanged();
    }
  }

  #isOpen(): boolean {
    return this.#watcher !== null;
  }

  #displayName(): string {
    return this.#settings.name ?? basename(this.root);
  }

  #applySettings(settings: ProjectSettings): void {
    const previous = this.#displayName();
    this.#settings = settings;
    const name = this.#displayName();
    if (name !== previous && this.#isOpen()) {
      this.events.nameChanged(name);
    }
  }

  async #detectExternalChange(relativePath: string): Promise<boolean> {
    if (this.#knownPdfs.has(relativePath)) {
      return this.#checkPdfChange(relativePath);
    }
    const known = this.#knownFiles.get(relativePath);
    if (known === undefined) {
      return true;
    }
    const text = await this.#readTextOrNull(relativePath);
    if (text === null) {
      this.#knownFiles.delete(relativePath);
      return true;
    }
    if (this.#knownFiles.get(relativePath) !== known) {
      return false;
    }
    const hash = hashOf(text);
    if (hash === known.hash) {
      return false;
    }
    this.#knownFiles.set(relativePath, { format: known.format, hash });
    this.events.fileChanged(relativePath);
    return true;
  }

  setShowHiddenFiles(show: boolean): void {
    if (show !== this.#showHiddenFiles) {
      this.#showHiddenFiles = show;
      this.events.treeChanged(this.#visibleTree());
    }
  }

  #visibleTree(): readonly FileNode[] {
    return this.#showHiddenFiles ? this.#tree : filterHiddenEntries(this.#tree);
  }

  async #refreshTree(): Promise<void> {
    const tree = await readProjectTree(this.root);
    if (JSON.stringify(tree) !== JSON.stringify(this.#tree)) {
      this.#tree = tree;
      this.events.treeChanged(this.#visibleTree());
    }
  }

  async #checkPdfChange(relativePath: string): Promise<boolean> {
    const known = this.#knownPdfs.get(relativePath);
    if (known === undefined) {
      return false;
    }
    try {
      const absolute = await resolveRealProjectPath(this.root, relativePath);
      const hash = hashOf(new Uint8Array(await readFile(absolute)));
      if (hash === known) {
        return false;
      }
      this.#knownPdfs.set(relativePath, hash);
      this.events.fileChanged(relativePath);
      return true;
    } catch {
      this.#knownPdfs.delete(relativePath);
      return true;
    }
  }
}
