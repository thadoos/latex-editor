import { undoDepth } from "@codemirror/commands";
import type { Transaction, TransactionSpec, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { Vim } from "@replit/codemirror-vim";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LatexAppApi, ProjectInfo, SaveResult } from "../../../shared/api";
import {
  encodeDiffKey,
  type GitChange,
  type GitConflict,
  type GitDiffTarget,
  type GitLineChange,
  type GitState,
} from "../../../shared/git";
import { markedLines } from "../editor/git-gutter";
import { vimCompartment } from "../editor/vim";
import { conflictBlocks } from "../editor/conflict-view";
import { AUTOSAVE_DELAY_MS, Workspace } from "./workspace";

const PROJECT: ProjectInfo = { root: "/project", name: "project", tree: [], autoCompile: true };
const PATH = "main.tex";
const BOTH_MODIFIED: GitConflict = { code: "UU", resolution: "markers", markerSize: 7 };

function conflicted(path: string): GitChange {
  return { path, originalPath: null, kind: "conflicted", conflict: BOTH_MODIFIED };
}

function repoState(conflicts: readonly string[]): GitState {
  return {
    kind: "repo",
    status: {
      branch: "main",
      hasCommits: true,
      upstream: null,
      ahead: 0,
      behind: 0,
      merging: conflicts.length > 0,
      unresolved: conflicts.length,
      staged: [],
      unstaged: conflicts.map(conflicted),
    },
  };
}

function fakeView() {
  const view = {
    state: null as unknown as EditorState,
    setState(state: EditorState) {
      view.state = state;
    },
    dispatch(spec: TransactionSpec) {
      const transaction: Transaction = view.state.update(spec);
      view.state = transaction.state;
      const update = {
        docChanged: transaction.docChanged,
        state: transaction.state,
        transactions: [transaction],
      };
      for (const listener of view.state.facet(EditorView.updateListener)) {
        listener(update as unknown as Parameters<typeof listener>[0]);
      }
    },
    focus() {
      return undefined;
    },
    scrollDOM: { scrollTop: 0 },
    lineBlockAtHeight: () => ({ from: 0, to: 0, top: 0, height: 14 }),
    lineBlockAt: () => ({ from: 0, to: 0, top: 0, height: 14 }),
    requestMeasure<T>(request: { read: (v: unknown) => T; write: (m: T, v: unknown) => void }) {
      request.write(request.read(view), view);
    },
  };
  return view;
}

interface FakeSettings {
  projectLayouts: object;
  editorFontSize: number;
  vimMode: boolean;
}

async function openWorkspace(
  overrides: {
    getSettings?: () => Promise<FakeSettings>;
    project?: ProjectInfo;
    repo?: boolean;
    conflicts?: readonly string[];
    files?: readonly string[];
  } = {},
) {
  let conflicts = overrides.conflicts ?? [];
  const disk = new Map([
    [PATH, "one"],
    ["other.tex", "two"],
    ...(overrides.files ?? []).map((path): [string, string] => [path, ""]),
  ]);
  let notifyFileChanged: (path: string) => void = () => undefined;
  let notifyGitChanged: () => void = () => undefined;
  let notifyNameChanged: (name: string) => void = () => undefined;
  let requestRename: (root: string) => void = () => undefined;
  const writeFile = vi.fn(
    (path: string, text: string, baseText: string | null): Promise<SaveResult> => {
      if (baseText !== null && disk.get(path) !== baseText) {
        return Promise.resolve("conflict");
      }
      disk.set(path, text);
      return Promise.resolve("saved");
    },
  );
  const backupFile = vi.fn((path: string): Promise<string | null> =>
    Promise.resolve(disk.get(path) ?? null),
  );
  const unsubscribe = () => () => undefined;
  const installUpdate = vi.fn();
  const requestCompile = vi.fn();
  let settings: FakeSettings = { projectLayouts: {}, editorFontSize: 13, vimMode: false };
  const api = {
    onCompileState: unsubscribe,
    onTreeChanged: unsubscribe,
    onSourcesChanged: unsubscribe,
    onTexStatus: unsubscribe,
    onUpdateStatus: unsubscribe,
    onProjectOpened: unsubscribe,
    onFlushRequest: unsubscribe,
    onRecentProjectsChanged: unsubscribe,
    onProjectNameChanged: (listener: (name: string) => void) => {
      notifyNameChanged = listener;
      return () => undefined;
    },
    onProjectRenameRequested: (listener: (root: string) => void) => {
      requestRename = listener;
      return () => undefined;
    },
    renameProject: vi.fn<(root: string, name: string) => Promise<void>>(() => Promise.resolve()),
    getRecentProjectNames: vi.fn<() => Promise<Readonly<Record<string, string>>>>(() =>
      Promise.resolve({}),
    ),
    installUpdate,
    onGitChanged: (listener: () => void) => {
      notifyGitChanged = listener;
      return () => undefined;
    },
    gitState: vi.fn((): Promise<GitState> =>
      Promise.resolve(overrides.repo === false ? { kind: "no-repo" } : repoState(conflicts)),
    ),
    gitLineChanges: vi.fn((): Promise<readonly GitLineChange[]> => Promise.resolve([])),
    onFileChanged: (listener: (path: string) => void) => {
      notifyFileChanged = listener;
      return () => undefined;
    },
    getSettings: overrides.getSettings ?? (() => Promise.resolve(settings)),
    getUpdateStatus: () => Promise.resolve(null),
    getTexStatus: () => Promise.resolve({ state: "missing" }),
    updateSettings: (patch: Partial<typeof settings>) => {
      settings = { ...settings, ...patch };
      return Promise.resolve(settings);
    },
    openProject: vi.fn(() => Promise.resolve(overrides.project ?? PROJECT)),
    createProject: vi.fn(() => Promise.resolve(PROJECT)),
    readFile: vi.fn((path: string): Promise<string> => {
      const text = disk.get(path);
      return text === undefined
        ? Promise.reject(new Error(`ENOENT: ${path}`))
        : Promise.resolve(text);
    }),
    writeFile,
    backupFile,
    openExternal: vi.fn(() => Promise.resolve()),
    readImageFile: vi.fn(() => Promise.resolve(new Uint8Array([1]))),
    readIndex: () => Promise.resolve(null),
    resolveBibEntry: () => Promise.resolve({ ok: false, kind: "unrecognized", message: "" }),
    addBibEntry: vi.fn(() => Promise.resolve({ ok: true, key: "key" })),
    setActiveFile: () => undefined,
    requestCompile,
    cleanBuild: () => Promise.resolve(),
    syncToSource: () => Promise.resolve({ file: PATH, line: 1 }),
  };
  const workspace = new Workspace(api as unknown as LatexAppApi);
  const view = fakeView();
  await workspace.openProject();
  await workspace.openFile(PATH, "permanent");
  workspace.attachView(view as unknown as EditorView);

  return {
    api,
    workspace,
    view,
    disk,
    writeFile,
    backupFile,
    installUpdate,
    requestCompile,
    text: () => view.state.doc.toString(),
    type: (text: string) => {
      workspace.insertText(text);
    },
    notifyGitChanged: () => {
      notifyGitChanged();
    },
    notifyFileChanged: (path: string) => {
      notifyFileChanged(path);
    },
    notifyNameChanged: (name: string) => {
      notifyNameChanged(name);
    },
    requestRename: (root = PROJECT.root) => {
      requestRename(root);
    },
    setConflicts: (paths: readonly string[]) => {
      conflicts = paths;
    },
    changeOnDisk: async (text: string) => {
      disk.set(PATH, text);
      notifyFileChanged(PATH);
      await vi.advanceTimersByTimeAsync(0);
    },
    autosave: () => vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS),
    conflicts: () => [...workspace.getSnapshot().conflictPaths],
  };
}

describe("Workspace tab switching", () => {
  it("keeps changes to a file's view state that did not edit it", async () => {
    const editor = await openWorkspace();
    editor.view.dispatch({ selection: { anchor: 1, head: 3 } });

    await editor.workspace.openFile("other.tex", "permanent");
    await editor.workspace.openFile(PATH, "permanent");

    expect(editor.view.state.selection.main).toMatchObject({ from: 1, to: 3 });
  });

  it.each([
    ["forward", { anchor: 0, head: 3 }, 2],
    ["backward", { anchor: 3, head: 1 }, 1],
  ])("drops a %s selection to the vim cursor in vim mode", async (_, selection, cursor) => {
    const editor = await openWorkspace();
    await editor.workspace.updateSettings({ vimMode: true });
    editor.view.dispatch({ selection });

    await editor.workspace.openFile("other.tex", "permanent");
    await editor.workspace.openFile(PATH, "permanent");

    const shown = editor.view.state;
    await editor.workspace.openFile(PATH, "permanent");

    expect(shown.selection.main).toMatchObject({ anchor: cursor, head: cursor });
    expect(editor.view.state).toBe(shown);
  });
});

describe("Workspace tab switcher", () => {
  async function openThree() {
    const editor = await openWorkspace();
    await editor.workspace.openFile("other.tex", "permanent");
    await editor.workspace.openFile("figure.pdf");
    return {
      ...editor,
      switcher: () => editor.workspace.getSnapshot().tabSwitcher,
      active: () => editor.workspace.getSnapshot().activePath,
    };
  }

  it("lists the tabs by recency with the previous one selected", async () => {
    const editor = await openThree();
    await editor.workspace.openFile(PATH);

    editor.workspace.stepTabSwitcher(false);

    expect(editor.workspace.getSnapshot().dialog).toBe("tab-switcher");
    expect(editor.switcher()).toEqual({ paths: [PATH, "figure.pdf", "other.tex"], index: 1 });
  });

  it("selects the least recent tab when opened backwards", async () => {
    const editor = await openThree();

    editor.workspace.stepTabSwitcher(true);

    expect(editor.switcher()?.index).toBe(2);
  });

  it("selects the only tab", async () => {
    const editor = await openWorkspace();

    editor.workspace.stepTabSwitcher(false);

    expect(editor.workspace.getSnapshot().tabSwitcher).toEqual({ paths: [PATH], index: 0 });
  });

  it("stays closed without tabs", async () => {
    const editor = await openWorkspace();
    await editor.workspace.closeFile(PATH);

    editor.workspace.stepTabSwitcher(false);

    expect(editor.workspace.getSnapshot().dialog).toBeNull();
    expect(editor.workspace.getSnapshot().tabSwitcher).toBeNull();
  });

  it("stays closed while another dialog is open", async () => {
    const editor = await openThree();
    editor.workspace.setDialog("search");

    editor.workspace.stepTabSwitcher(false);

    expect(editor.workspace.getSnapshot().dialog).toBe("search");
    expect(editor.switcher()).toBeNull();
  });

  it("steps and wraps in both directions", async () => {
    const editor = await openThree();
    editor.workspace.stepTabSwitcher(false);

    editor.workspace.stepTabSwitcher(false);
    editor.workspace.stepTabSwitcher(false);
    expect(editor.switcher()?.index).toBe(0);
    editor.workspace.stepTabSwitcher(true);
    expect(editor.switcher()?.index).toBe(2);
  });

  it("opens the highlighted tab without pinning or changing the view", async () => {
    const editor = await openThree();
    editor.workspace.setLayout({ viewMode: "preview" });
    editor.workspace.stepTabSwitcher(false);
    editor.workspace.highlightTab(2);
    const focus = vi.spyOn(editor.view, "focus");

    await expect(editor.workspace.commitTabSwitcher()).resolves.toBe(PATH);

    expect(editor.active()).toBe(PATH);
    expect(editor.workspace.getSnapshot()).toMatchObject({
      dialog: null,
      tabSwitcher: null,
      previewPath: "figure.pdf",
      openPaths: [PATH, "other.tex", "figure.pdf"],
      layout: { viewMode: "preview" },
    });
    expect(focus).toHaveBeenCalled();
  });

  it("leaves focusing a PDF to the caller", async () => {
    const editor = await openThree();
    await editor.workspace.openFile(PATH);
    editor.workspace.stepTabSwitcher(false);
    const focus = vi.spyOn(editor.view, "focus");

    await expect(editor.workspace.commitTabSwitcher()).resolves.toBe("figure.pdf");

    expect(focus).not.toHaveBeenCalled();
  });

  it("does nothing on commit when closed", async () => {
    const editor = await openThree();

    await expect(editor.workspace.commitTabSwitcher()).resolves.toBeNull();

    expect(editor.active()).toBe("figure.pdf");
  });

  it("forgets the switcher when the dialog is dismissed or replaced", async () => {
    const editor = await openThree();
    editor.workspace.stepTabSwitcher(false);

    editor.workspace.setDialog("command-palette");

    expect(editor.switcher()).toBeNull();
  });

  it("drops tabs that close while open and keeps the highlight", async () => {
    const editor = await openThree();
    editor.workspace.stepTabSwitcher(true);

    await editor.workspace.closeFile("other.tex");

    expect(editor.switcher()).toEqual({ paths: ["figure.pdf", PATH], index: 1 });
  });

  it("closes the switcher when the last tab closes", async () => {
    const editor = await openWorkspace();
    editor.workspace.stepTabSwitcher(false);

    await editor.workspace.closeFile(PATH);

    expect(editor.workspace.getSnapshot().dialog).toBeNull();
    expect(editor.workspace.getSnapshot().tabSwitcher).toBeNull();
  });

  it("starts from the active file and tab order after restoring a project", async () => {
    const openPaths = ["a.tex", "b.tex", "c.tex"];
    const editor = await openWorkspace({
      project: {
        ...PROJECT,
        tree: openPaths.map((path) => ({ name: path, path, kind: "file" as const })),
      },
      files: openPaths,
      getSettings: () =>
        Promise.resolve({
          projectLayouts: { [PROJECT.root]: { openPaths, activePath: "b.tex" } },
          editorFontSize: 13,
          vimMode: false,
        }),
    });
    await editor.workspace.closeFile(PATH);
    await editor.workspace.openProject();

    editor.workspace.stepTabSwitcher(false);

    expect(editor.workspace.getSnapshot().tabSwitcher?.paths).toEqual(["b.tex", "a.tex", "c.tex"]);
  });
});

describe("Workspace external changes", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reloads a clean buffer", async () => {
    const editor = await openWorkspace();

    await editor.changeOnDisk("external");

    expect(editor.text()).toBe("external");
    expect(editor.conflicts()).toEqual([]);
  });

  it("flags a conflict and stops autosaving when the buffer is dirty", async () => {
    const editor = await openWorkspace();
    editor.type("mine ");

    await editor.changeOnDisk("external");
    editor.type("more ");
    await editor.autosave();

    expect(editor.conflicts()).toEqual([PATH]);
    expect(editor.disk.get(PATH)).toBe("external");
  });

  it("flags a conflict when a save finds the disk changed first", async () => {
    const editor = await openWorkspace();
    editor.type("mine ");
    editor.disk.set(PATH, "external");

    await editor.autosave();

    expect(editor.conflicts()).toEqual([PATH]);
    expect(editor.disk.get(PATH)).toBe("external");
  });

  it("keeps a conflicted tab open", async () => {
    const editor = await openWorkspace();
    editor.type("mine ");
    await editor.changeOnDisk("external");

    await editor.workspace.closeFile(PATH);

    expect(editor.workspace.getSnapshot().openPaths).toEqual([PATH]);
  });

  it("overwrites the disk when the user keeps their version", async () => {
    const editor = await openWorkspace();
    editor.type("mine ");
    await editor.changeOnDisk("external");

    await editor.workspace.keepMine(PATH);

    expect(editor.disk.get(PATH)).toBe("mine one");
    expect(editor.conflicts()).toEqual([]);
  });

  async function openConflicted() {
    const editor = await openWorkspace();
    editor.type("mine ");
    await editor.changeOnDisk("external");
    return editor;
  }

  it("keep my version backs up the disk text before overwriting", async () => {
    const editor = await openConflicted();
    const backedUp: (string | undefined)[] = [];
    editor.backupFile.mockImplementation((path) => {
      backedUp.push(editor.disk.get(path));
      return Promise.resolve(editor.disk.get(path) ?? null);
    });

    await editor.workspace.keepMine(PATH);

    expect(backedUp).toEqual(["external"]);
    expect(editor.backupFile.mock.invocationCallOrder[0]).toBeLessThan(
      editor.writeFile.mock.invocationCallOrder[0] ?? 0,
    );
    expect(editor.writeFile).toHaveBeenLastCalledWith(PATH, "mine one", "external");
    expect(editor.disk.get(PATH)).toBe("mine one");
  });

  it("keep my version does nothing when the backup fails", async () => {
    const editor = await openConflicted();
    editor.backupFile.mockRejectedValue(new Error("disk full"));

    await editor.workspace.keepMine(PATH);
    await editor.autosave();

    expect(editor.writeFile).not.toHaveBeenCalled();
    expect(editor.disk.get(PATH)).toBe("external");
    expect(editor.text()).toBe("mine one");
    expect(editor.conflicts()).toEqual([PATH]);
    expect(editor.workspace.getSnapshot().error).toContain("disk full");
  });

  it("keep my version does not overwrite a newer disk change", async () => {
    const editor = await openConflicted();
    editor.backupFile.mockImplementation((path) => {
      const backedUp = editor.disk.get(path) ?? null;
      editor.disk.set(path, "newer");
      return Promise.resolve(backedUp);
    });

    await editor.workspace.keepMine(PATH);

    expect(editor.disk.get(PATH)).toBe("newer");
    expect(editor.text()).toBe("mine one");
    expect(editor.conflicts()).toEqual([PATH]);
  });

  it("keep my version leaves a buffer reloaded during the backup alone", async () => {
    const editor = await openConflicted();
    editor.backupFile.mockImplementation(async (path) => {
      await editor.workspace.reloadFromDisk(path);
      return editor.disk.get(path) ?? null;
    });

    await editor.workspace.keepMine(PATH);

    expect(editor.writeFile).not.toHaveBeenCalled();
    expect(editor.text()).toBe("external");
  });

  it("a terminal merge over unsaved edits keeps both texts", async () => {
    const merged = "<<<<<<< HEAD\none\n=======\ntheirs\n>>>>>>> other\n";
    const editor = await openWorkspace();
    editor.type("mine ");

    await editor.changeOnDisk(merged);

    expect(editor.conflicts()).toEqual([PATH]);
    expect(editor.text()).toBe("mine one");
    await editor.workspace.keepMine(PATH);
    await expect(editor.backupFile.mock.results[0]?.value).resolves.toBe(merged);
    expect(editor.disk.get(PATH)).toBe("mine one");
  });

  it("discards the buffer when the user reloads from disk", async () => {
    const editor = await openWorkspace();
    editor.type("mine ");
    await editor.changeOnDisk("external");

    await editor.workspace.reloadFromDisk(PATH);

    expect(editor.text()).toBe("external");
    expect(editor.conflicts()).toEqual([]);
    expect(editor.disk.get(PATH)).toBe("external");
  });
});

describe("Workspace closing", () => {
  it("saves pending edits without waiting for the autosave delay", async () => {
    const editor = await openWorkspace();
    editor.type("mine ");

    await expect(editor.workspace.flushForClose()).resolves.toEqual([]);

    expect(editor.disk.get(PATH)).toBe("mine one");
  });

  it("reports the files it could not save", async () => {
    const editor = await openWorkspace();
    editor.type("mine ");
    editor.disk.set(PATH, "external");

    await expect(editor.workspace.flushForClose()).resolves.toEqual([PATH]);

    expect(editor.disk.get(PATH)).toBe("external");
  });

  it("saves before installing an update", async () => {
    const editor = await openWorkspace();
    editor.type("mine ");

    await editor.workspace.installUpdate();

    expect(editor.disk.get(PATH)).toBe("mine one");
    expect(editor.installUpdate).toHaveBeenCalled();
  });

  it("does not install an update while edits cannot be saved", async () => {
    const editor = await openWorkspace();
    editor.type("mine ");
    editor.disk.set(PATH, "external");

    await editor.workspace.installUpdate();

    expect(editor.installUpdate).not.toHaveBeenCalled();
    expect(editor.workspace.getSnapshot().error).toContain(PATH);
  });

  it("keeps a tab open when its edits cannot be written", async () => {
    const editor = await openWorkspace();
    editor.writeFile.mockRejectedValue(new Error("disk full"));
    editor.type("mine ");

    await editor.workspace.closeFile(PATH);

    expect(editor.workspace.getSnapshot().openPaths).toEqual([PATH]);
    expect(editor.workspace.getSnapshot().error).toBe("disk full");
    expect(editor.text()).toBe("mine one");
  });

  it("retries the save when a tab that failed to save is closed again", async () => {
    const editor = await openWorkspace();
    editor.writeFile.mockRejectedValueOnce(new Error("disk full"));
    editor.type("mine ");
    await editor.workspace.closeFile(PATH);
    editor.workspace.dismissError();

    await editor.workspace.closeFile(PATH);

    expect(editor.disk.get(PATH)).toBe("mine one");
    expect(editor.workspace.getSnapshot().openPaths).toEqual([]);
  });

  it.each([
    ["opening", (workspace: Workspace) => workspace.openProject()],
    ["creating", (workspace: Workspace) => workspace.createProject("article")],
  ])("keeps unwritten edits instead of %s another project", async (_, switchProject) => {
    const editor = await openWorkspace();
    editor.writeFile.mockRejectedValue(new Error("disk full"));
    editor.type("mine ");

    await switchProject(editor.workspace);

    expect(editor.workspace.getSnapshot().openPaths).toEqual([PATH]);
    expect(editor.workspace.getSnapshot().error).toBe(`Save ${PATH} before switching projects.`);
    expect(editor.text()).toBe("mine one");
  });

  it("retries a failed save when flushing again", async () => {
    const editor = await openWorkspace();
    editor.writeFile.mockRejectedValueOnce(new Error("disk full"));
    editor.type("mine ");
    await expect(editor.workspace.flushForClose()).resolves.toEqual([PATH]);

    await expect(editor.workspace.flushForClose()).resolves.toEqual([]);

    expect(editor.disk.get(PATH)).toBe("mine one");
  });
});

describe("Workspace scroll sync events", () => {
  it("reports editor jumps, but stays quiet for a jump coming from the PDF", async () => {
    const { workspace } = await openWorkspace();
    const events: string[] = [];
    workspace.onEditorSync((event) => events.push(event));

    await workspace.revealLine(PATH, 1);
    expect(events.at(-1)).toBe("jump");

    events.length = 0;
    await workspace.syncToSource(1, 0, 0, null);
    expect(events).toContain("quiet");
    expect(events).not.toContain("jump");
  });
});

describe("Workspace jump from the PDF", () => {
  const selected = (view: { state: EditorState }) => {
    const { from, to } = view.state.selection.main;
    return [from, to];
  };

  it("selects the clicked word", async () => {
    const { workspace, view } = await openWorkspace();

    await workspace.syncToSource(1, 0, 0, { before: "o", after: "ne" });

    expect(selected(view)).toEqual([0, 3]);
  });

  it("puts the cursor at the line start when the word is not in the source", async () => {
    const { workspace, view } = await openWorkspace();

    await workspace.syncToSource(1, 0, 0, { before: "", after: "missing" });

    expect(selected(view)).toEqual([0, 0]);
  });
});

describe("Workspace editor zoom", () => {
  it("keeps every step when zoom is repeated", async () => {
    const { workspace } = await openWorkspace();

    const first = workspace.zoomEditorFont("in");
    const second = workspace.zoomEditorFont("in");

    expect(workspace.getSnapshot().settings?.editorFontSize).toBe(15);
    await Promise.all([first, second]);
    expect(workspace.getSnapshot().settings?.editorFontSize).toBe(15);
  });

  it("ignores the reply to a write that a newer zoom has replaced", async () => {
    const { workspace, api } = await openWorkspace();
    const replies: (() => void)[] = [];
    api.updateSettings = (patch) => {
      const reply = { projectLayouts: {}, vimMode: false, ...patch } as FakeSettings;
      return new Promise((resolve) => {
        replies.push(() => {
          resolve(reply);
        });
      });
    };

    const first = workspace.zoomEditorFont("in");
    const second = workspace.zoomEditorFont("in");
    replies[0]?.();
    await first;

    expect(workspace.getSnapshot().settings?.editorFontSize).toBe(15);
    replies[1]?.();
    await second;
    expect(workspace.getSnapshot().settings?.editorFontSize).toBe(15);
  });

  it("tells scroll sync that the editor is about to reflow", async () => {
    const { workspace } = await openWorkspace();
    const events: string[] = [];
    workspace.onEditorSync((event) => events.push(event));

    workspace.quietEditorSync();

    expect(events).toEqual(["quiet"]);
  });
});

const hasVim = (state: EditorState) => {
  const content = vimCompartment.get(state);
  return Array.isArray(content) && content.length > 0;
};

describe("Workspace vim mode", () => {
  it("applies to open and later files and keeps undo history", async () => {
    const { workspace, view, type } = await openWorkspace();
    await workspace.openFile("other.tex", "permanent");
    await workspace.openFile(PATH);
    type("x");

    await workspace.updateSettings({ vimMode: true });

    expect(hasVim(view.state)).toBe(true);
    expect(undoDepth(view.state)).toBe(1);
    await workspace.openFile("other.tex");
    expect(hasVim(view.state)).toBe(true);

    await workspace.updateSettings({ vimMode: false });
    expect(hasVim(view.state)).toBe(false);
    await workspace.openFile(PATH);
    expect(hasVim(view.state)).toBe(false);
  });

  it("applies to a file first opened after it is enabled", async () => {
    const { workspace, view } = await openWorkspace();
    await workspace.updateSettings({ vimMode: true });

    await workspace.openFile("other.tex");

    expect(hasVim(view.state)).toBe(true);
  });

  it("applies to a file opened before settings load", async () => {
    let load: (settings: FakeSettings) => void = () => undefined;
    const loading = new Promise<FakeSettings>((resolve) => {
      load = resolve;
    });
    const { view } = await openWorkspace({ getSettings: () => loading });
    expect(hasVim(view.state)).toBe(false);

    load({ projectLayouts: {}, editorFontSize: 13, vimMode: true });
    await loading;

    expect(hasVim(view.state)).toBe(true);
  });
});

describe("Workspace vim ex commands", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function openWithExCommands() {
    const defineEx = vi.spyOn(Vim, "defineEx");
    const editor = await openWorkspace();
    const ex = async (name: string) => {
      const command = defineEx.mock.calls.find(([defined]) => defined === name)?.[2] as
        (() => void) | undefined;
      if (command === undefined) {
        throw new Error(`:${name} is not defined`);
      }
      command();
      await vi.advanceTimersByTimeAsync(0);
    };
    return { ...editor, ex, openPaths: () => editor.workspace.getSnapshot().openPaths };
  }

  it("saves and compiles on write", async () => {
    const editor = await openWithExCommands();
    editor.workspace.setAutoCompile(false);
    editor.type("x");
    editor.requestCompile.mockClear();

    await editor.ex("write");

    expect(editor.disk.get(PATH)).toBe("xone");
    expect(editor.requestCompile).toHaveBeenCalled();
    expect(editor.openPaths()).toEqual([PATH]);
  });

  it("closes the active tab on quit", async () => {
    const editor = await openWithExCommands();

    await editor.ex("quit");

    expect(editor.openPaths()).toEqual([]);
  });

  it("saves and then closes on wq", async () => {
    const editor = await openWithExCommands();
    editor.type("x");

    await editor.ex("wq");

    expect(editor.disk.get(PATH)).toBe("xone");
    expect(editor.openPaths()).toEqual([]);
  });

  it("keeps a conflicted file open on wq", async () => {
    const editor = await openWithExCommands();
    editor.disk.set(PATH, "changed elsewhere");
    editor.type("x");

    await editor.ex("wq");

    expect(editor.openPaths()).toEqual([PATH]);
    expect(editor.conflicts()).toEqual([PATH]);
  });

  it("keeps a file open on wq when it cannot be written", async () => {
    const editor = await openWithExCommands();
    editor.writeFile.mockRejectedValue(new Error("denied"));
    editor.type("x");

    await editor.ex("wq");

    expect(editor.openPaths()).toEqual([PATH]);
    expect(editor.workspace.getSnapshot().error).toBe("denied");
  });

  it.each(["write", "quit", "wq"])("does nothing on %s without an active file", async (name) => {
    const editor = await openWithExCommands();
    await editor.workspace.closeFile(PATH);
    editor.requestCompile.mockClear();

    await editor.ex(name);

    expect(editor.requestCompile).not.toHaveBeenCalled();
    expect(editor.openPaths()).toEqual([]);
  });
});

describe("Workspace diff tabs", () => {
  const TARGET: GitDiffTarget = {
    kind: "working",
    path: "sub/a.tex",
    originalPath: null,
    staged: false,
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("openDiff adds a tab without calling readFile", async () => {
    const editor = await openWorkspace();
    const readFile = vi.spyOn(editor.api, "readFile");
    readFile.mockClear();

    editor.workspace.openDiff(TARGET);
    await vi.advanceTimersByTimeAsync(0);

    expect(readFile).not.toHaveBeenCalled();
    expect(editor.workspace.getSnapshot().activePath).toBe(encodeDiffKey(TARGET));
    expect(editor.workspace.getSnapshot().openPaths).toContain(encodeDiffKey(TARGET));
  });

  it("openDiff twice for the same target does not duplicate the tab", async () => {
    const editor = await openWorkspace();

    editor.workspace.openDiff(TARGET);
    editor.workspace.openDiff(TARGET);
    await vi.advanceTimersByTimeAsync(0);

    const key = encodeDiffKey(TARGET);
    expect(editor.workspace.getSnapshot().openPaths.filter((path) => path === key)).toHaveLength(1);
  });

  it("pins a diff tab on double click like file tabs", async () => {
    const editor = await openWorkspace();

    editor.workspace.openDiff(TARGET, "permanent");
    await vi.advanceTimersByTimeAsync(0);

    expect(editor.workspace.getSnapshot().previewPath).toBeNull();
  });

  it("diff keys are not written to saved layout", async () => {
    const editor = await openWorkspace();
    const updateSettings = vi.spyOn(editor.api, "updateSettings");

    editor.workspace.openDiff(TARGET, "permanent");
    await vi.advanceTimersByTimeAsync(600);

    const layouts = updateSettings.mock.calls.map(
      (call) =>
        (call[0] as { projectLayouts: Record<string, { openPaths: string[]; activePath: string }> })
          .projectLayouts[PROJECT.root],
    );
    expect(layouts.length).toBeGreaterThan(0);
    for (const layout of layouts) {
      expect(layout?.openPaths).toEqual([PATH]);
      expect(layout?.activePath).toBeNull();
    }
  });

  it("saveAll flushes dirty buffers and returns false on conflict", async () => {
    const editor = await openWorkspace();
    editor.type("x");
    editor.requestCompile.mockClear();

    expect(await editor.workspace.saveAll()).toBe(true);
    expect(editor.writeFile).toHaveBeenCalledTimes(1);
    expect(editor.requestCompile).not.toHaveBeenCalled();

    editor.disk.set(PATH, "changed elsewhere");
    editor.type("y");

    expect(await editor.workspace.saveAll()).toBe(false);
    expect(editor.conflicts()).toEqual([PATH]);
  });
});

describe("Workspace git gutter", () => {
  const ADDED: GitLineChange = { kind: "added", startLine: 1, endLine: 1 };

  function deferred<T>() {
    let resolve: (value: T) => void = () => undefined;
    const promise = new Promise<T>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }

  it("requests line changes for the active file on open", async () => {
    const editor = await openWorkspace();
    editor.api.gitLineChanges.mockResolvedValue([ADDED]);

    await editor.workspace.openFile("other.tex", "permanent");
    await vi.waitFor(() => {
      expect([...markedLines(editor.view.state)]).toEqual([[1, "added"]]);
    });

    expect(editor.api.gitLineChanges).toHaveBeenLastCalledWith("other.tex");
  });

  it("requests line changes again after a successful save", async () => {
    const editor = await openWorkspace();
    await vi.waitFor(() => {
      expect(editor.api.gitLineChanges).toHaveBeenCalled();
    });
    editor.api.gitLineChanges.mockClear();
    editor.api.gitLineChanges.mockResolvedValue([ADDED]);

    editor.type("more ");
    await editor.workspace.saveAll();

    await vi.waitFor(() => {
      expect([...markedLines(editor.view.state)]).toEqual([[1, "added"]]);
    });
    expect(editor.api.gitLineChanges).toHaveBeenCalledWith(PATH);
  });

  it("requests line changes when the repository changes", async () => {
    const editor = await openWorkspace();
    await vi.waitFor(() => {
      expect(editor.api.gitLineChanges).toHaveBeenCalled();
    });
    editor.api.gitLineChanges.mockClear();

    editor.notifyGitChanged();

    await vi.waitFor(() => {
      expect(editor.api.gitLineChanges).toHaveBeenCalledWith(PATH);
    });
  });

  it("ignores a stale response after switching tabs", async () => {
    const editor = await openWorkspace();
    await vi.waitFor(() => {
      expect(editor.api.gitLineChanges).toHaveBeenCalled();
    });
    const slow = deferred<readonly GitLineChange[]>();
    editor.api.gitLineChanges.mockReturnValueOnce(slow.promise);
    editor.notifyGitChanged();
    await editor.workspace.openFile("other.tex", "permanent");
    await vi.waitFor(() => {
      expect(editor.api.gitLineChanges).toHaveBeenLastCalledWith("other.tex");
    });

    slow.resolve([ADDED]);
    await slow.promise;
    await Promise.resolve();

    expect(markedLines(editor.view.state).size).toBe(0);
  });

  it("clears markers and stops requesting after a rejection", async () => {
    const editor = await openWorkspace();
    editor.api.gitLineChanges.mockResolvedValue([ADDED]);
    editor.notifyGitChanged();
    await vi.waitFor(() => {
      expect(markedLines(editor.view.state).size).toBe(1);
    });
    editor.api.gitLineChanges.mockRejectedValue(new Error("boom"));
    editor.notifyGitChanged();
    await vi.waitFor(() => {
      expect(markedLines(editor.view.state).size).toBe(0);
    });
    editor.api.gitLineChanges.mockClear();

    await editor.workspace.openFile("other.tex", "permanent");
    await Promise.resolve();

    expect(editor.api.gitLineChanges).not.toHaveBeenCalled();
  });

  it("does not request line changes when the project is not a repository", async () => {
    const editor = await openWorkspace({ repo: false });
    await vi.waitFor(() => {
      expect(editor.api.gitState).toHaveBeenCalled();
    });
    await editor.workspace.openFile("other.tex", "permanent");
    await editor.workspace.openFile(PATH, "permanent");
    await Promise.resolve();

    expect(editor.api.gitLineChanges).not.toHaveBeenCalled();
  });
});

describe("Workspace merge conflicts", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const settle = () => vi.advanceTimersByTimeAsync(0);

  it("does not compile on open while files are unresolved", async () => {
    const editor = await openWorkspace({ conflicts: [PATH] });

    await settle();

    expect(editor.requestCompile).not.toHaveBeenCalled();
  });

  it("does not auto compile after a save while unresolved", async () => {
    const editor = await openWorkspace({ conflicts: [PATH] });

    editor.type("x");
    await editor.autosave();
    editor.workspace.setAutoCompile(true);
    await settle();

    expect(editor.disk.get(PATH)).toBe("xone");
    expect(editor.requestCompile).not.toHaveBeenCalled();
  });

  it("manual compile still works while unresolved", async () => {
    const editor = await openWorkspace({ conflicts: [PATH] });

    editor.workspace.compileNow();
    await settle();
    expect(editor.requestCompile).toHaveBeenLastCalledWith({ force: true });
    await editor.workspace.cleanBuild();
    await settle();
    await editor.workspace.saveAllAndCompile();

    expect(editor.requestCompile).toHaveBeenCalledTimes(3);
  });

  it("compiles once when the last conflict is resolved", async () => {
    const editor = await openWorkspace({ conflicts: [PATH, "other.tex"] });
    editor.setConflicts([PATH]);
    editor.notifyGitChanged();
    await settle();
    expect(editor.requestCompile).not.toHaveBeenCalled();

    editor.setConflicts([]);
    editor.notifyGitChanged();
    await settle();
    editor.notifyGitChanged();
    await settle();

    expect(editor.requestCompile).toHaveBeenCalledTimes(1);
  });

  function holdGitState(editor: Awaited<ReturnType<typeof openWorkspace>>) {
    const loads: ((state: GitState) => void)[] = [];
    editor.api.gitState.mockImplementation(
      () =>
        new Promise<GitState>((resolve) => {
          loads.push(resolve);
        }),
    );
    editor.api.gitState.mockClear();
    return {
      answer: async (index: number, conflicts: readonly string[]) => {
        loads[index]?.(repoState(conflicts));
        await settle();
      },
    };
  }

  it("auto compiles without waiting for a queued status load", async () => {
    const editor = await openWorkspace();
    await settle();
    holdGitState(editor);
    editor.notifyGitChanged();
    editor.requestCompile.mockClear();

    editor.type("x");
    await editor.autosave();

    expect(editor.requestCompile).toHaveBeenCalledTimes(1);
  });

  it("gates on the last known status while a load is queued", async () => {
    const editor = await openWorkspace({ conflicts: [PATH] });
    await settle();
    holdGitState(editor);
    editor.notifyGitChanged();

    editor.type("x");
    await editor.autosave();

    expect(editor.requestCompile).not.toHaveBeenCalled();
  });

  it("collapses a burst of changes into one running and one pending load", async () => {
    const editor = await openWorkspace();
    await settle();
    const held = holdGitState(editor);

    for (let change = 0; change < 5; change += 1) {
      editor.notifyGitChanged();
    }
    await settle();
    expect(editor.api.gitState).toHaveBeenCalledTimes(1);

    await held.answer(0, []);
    expect(editor.api.gitState).toHaveBeenCalledTimes(2);

    await held.answer(1, [PATH]);
    expect(editor.api.gitState).toHaveBeenCalledTimes(2);
    expect(editor.workspace.getSnapshot().unresolved).toBe(1);
  });

  it("ignores a load that finishes after switching projects", async () => {
    const editor = await openWorkspace();
    await settle();
    const held = holdGitState(editor);
    editor.notifyGitChanged();
    editor.api.openProject.mockResolvedValue({ ...PROJECT, root: "/other" });
    editor.requestCompile.mockClear();

    await editor.workspace.openProject("/other");
    await held.answer(0, [PATH]);

    expect(editor.workspace.getSnapshot().unresolved).toBe(0);
    expect(editor.requestCompile).not.toHaveBeenCalled();
    expect(editor.api.gitState).toHaveBeenCalledTimes(2);

    await held.answer(1, []);

    expect(editor.requestCompile).toHaveBeenCalledTimes(1);
  });

  it("exposes conflicts by path", async () => {
    const editor = await openWorkspace({ conflicts: [PATH] });
    await settle();

    const snapshot = editor.workspace.getSnapshot();

    expect(snapshot).toMatchObject({ merging: true, unresolved: 1 });
    expect([...snapshot.conflicts]).toEqual([[PATH, BOTH_MODIFIED]]);
    editor.setConflicts([]);
    editor.notifyGitChanged();
    await settle();
    expect(editor.workspace.getSnapshot()).toMatchObject({ merging: false, unresolved: 0 });
    expect(editor.workspace.getSnapshot().conflicts.size).toBe(0);
  });
});

describe("Workspace locked git operations", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const settle = () => vi.advanceTimersByTimeAsync(0);

  function deferred() {
    let release: () => void = () => undefined;
    const promise = new Promise<void>((resolve) => {
      release = resolve;
    });
    return { promise, release };
  }

  it("editors are read-only while locked", async () => {
    const editor = await openWorkspace();

    await editor.workspace.runLocked(async () => {
      editor.view.dispatch({ changes: { from: 0, insert: "typed " } });
      editor.type("inserted ");
      expect(editor.view.state.readOnly).toBe(true);
      await editor.workspace.openFile("other.tex", "permanent");
      editor.type("other ");
      expect(editor.view.state.readOnly).toBe(true);
      expect(editor.text()).toBe("two");
    });

    expect(editor.text()).toBe("two");
    await editor.workspace.openFile(PATH, "permanent");
    expect(editor.text()).toBe("one");
    expect(editor.view.state.readOnly).toBe(false);
    editor.type("after ");
    expect(editor.text()).toBe("after one");
  });

  it("flushes unsaved text before the task runs", async () => {
    const editor = await openWorkspace();
    editor.type("mine ");
    const seen: (string | undefined)[] = [];

    await editor.workspace.runLocked(() => {
      seen.push(editor.disk.get(PATH));
      return Promise.resolve();
    });

    expect(seen).toEqual(["mine one"]);
  });

  it("does not run the task when a save conflicts", async () => {
    const editor = await openWorkspace();
    editor.type("mine ");
    editor.disk.set(PATH, "external");
    const task = vi.fn(() => Promise.resolve("ran"));

    await expect(editor.workspace.runLocked(task)).resolves.toBeNull();

    expect(task).not.toHaveBeenCalled();
    expect(editor.workspace.getSnapshot().error).toBe("Resolve save conflicts first");
    expect(editor.view.state.readOnly).toBe(false);
    expect(editor.text()).toBe("mine one");
  });

  it("returns the task value and refuses to nest", async () => {
    const editor = await openWorkspace();
    let nested: unknown = "unset";

    const result = await editor.workspace.runLocked(async () => {
      nested = await editor.workspace.runLocked(() => Promise.resolve("inner"));
      return "outer";
    });

    expect(result).toEqual({ value: "outer" });
    expect(nested).toBeNull();
  });

  it("reloads open files after the task", async () => {
    const editor = await openWorkspace();
    await editor.workspace.openFile("other.tex", "permanent");
    await editor.workspace.openFile(PATH, "permanent");
    editor.type("mine ");
    await editor.autosave();
    editor.api.gitState.mockClear();

    await editor.workspace.runLocked(() => {
      editor.disk.set("other.tex", "merged other");
      return Promise.resolve();
    });

    expect(editor.text()).toBe("mine one");
    expect(undoDepth(editor.view.state)).toBe(1);
    expect(editor.api.gitState).toHaveBeenCalled();
    await editor.workspace.openFile("other.tex", "permanent");
    expect(editor.text()).toBe("merged other");
    expect(editor.workspace.getSnapshot().dirtyPaths.size).toBe(0);
  });

  it("unlocks when the task throws", async () => {
    const editor = await openWorkspace();

    await expect(
      editor.workspace.runLocked(() => Promise.reject(new Error("merge failed"))),
    ).rejects.toThrow("merge failed");

    expect(editor.view.state.readOnly).toBe(false);
    editor.type("after ");
    expect(editor.text()).toBe("after one");
    await expect(editor.workspace.runLocked(() => Promise.resolve(1))).resolves.toEqual({
      value: 1,
    });
  });

  it("undo after a merge does not bring back pre-merge text", async () => {
    const editor = await openWorkspace();
    editor.type("mine ");
    editor.view.dispatch({ selection: { anchor: 8 } });

    await editor.workspace.runLocked(async () => {
      editor.disk.set(PATH, "merged");
      editor.notifyFileChanged(PATH);
      await settle();
    });

    expect(editor.text()).toBe("merged");
    expect(editor.view.state.selection.main.head).toBe(6);
    expect(undoDepth(editor.view.state)).toBe(0);
    expect(editor.text()).toBe("merged");
    await editor.autosave();
    expect(editor.disk.get(PATH)).toBe("merged");
  });

  it("closes a clean tab whose file the merge deleted", async () => {
    const editor = await openWorkspace();
    await editor.workspace.openFile("other.tex", "permanent");

    await editor.workspace.runLocked(() => {
      editor.disk.delete("other.tex");
      return Promise.resolve();
    });

    expect(editor.workspace.getSnapshot().openPaths).toEqual([PATH]);
    expect(editor.workspace.getSnapshot().activePath).toBe(PATH);
    expect(editor.text()).toBe("one");
  });

  it("flush for close waits for a running merge", async () => {
    const editor = await openWorkspace();
    const merge = deferred();
    let flushed = false;

    const running = editor.workspace.runLocked(() => merge.promise);
    await settle();
    void editor.workspace.flushForClose().then(() => {
      flushed = true;
    });
    await settle();
    expect(flushed).toBe(false);

    merge.release();
    await running;
    await settle();
    expect(flushed).toBe(true);
  });

  it("opening a project and adding a bib entry are refused while locked", async () => {
    const editor = await openWorkspace();
    editor.api.openProject.mockClear();

    await editor.workspace.runLocked(async () => {
      await editor.workspace.openProject("/other");
      expect(editor.workspace.getSnapshot().error).toBe("Wait for the merge to finish");
      editor.workspace.dismissError();
      await editor.workspace.createProject("article");
      expect(editor.workspace.getSnapshot().error).toBe("Wait for the merge to finish");
      await expect(
        editor.workspace.addBibEntry({ file: "refs.bib", bibtex: "@misc{key}" }),
      ).resolves.toEqual({ ok: false, kind: "dirty", message: "Wait for the merge to finish" });
    });

    expect(editor.api.openProject).not.toHaveBeenCalled();
    expect(editor.api.createProject).not.toHaveBeenCalled();
    expect(editor.api.addBibEntry).not.toHaveBeenCalled();
    expect(editor.workspace.getSnapshot().project?.root).toBe(PROJECT.root);
  });

  it("keep mine and reload from disk are refused while locked", async () => {
    const editor = await openWorkspace();
    editor.writeFile.mockClear();

    await editor.workspace.runLocked(async () => {
      editor.disk.set(PATH, "merged");
      await editor.workspace.reloadFromDisk(PATH);
      await editor.workspace.keepMine(PATH);
      expect(editor.text()).toBe("one");
      expect(editor.workspace.getSnapshot().error).toBe("Wait for the merge to finish");
    });

    expect(editor.backupFile).not.toHaveBeenCalled();
    expect(editor.writeFile).not.toHaveBeenCalled();
    expect(editor.text()).toBe("merged");
  });
});

describe("Workspace conflict mode", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const settle = () => vi.advanceTimersByTimeAsync(0);
  const MARKED = "<<<<<<< HEAD\nO\n=======\nT\n>>>>>>> other\n";

  it("parses conflicts only in conflicted files while merging", async () => {
    const editor = await openWorkspace({ conflicts: [PATH] });
    editor.disk.set("other.tex", MARKED);
    await editor.changeOnDisk(MARKED);
    await settle();
    expect(conflictBlocks(editor.view.state)).toHaveLength(1);

    await editor.workspace.openFile("other.tex", "permanent");
    expect(conflictBlocks(editor.view.state)).toHaveLength(0);

    await editor.workspace.openFile(PATH, "permanent");
    editor.setConflicts([]);
    editor.notifyGitChanged();
    await settle();
    expect(conflictBlocks(editor.view.state)).toHaveLength(0);
  });
});

describe("Workspace conflict count", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const settle = () => vi.advanceTimersByTimeAsync(0);
  const BLOCK = "<<<<<<< HEAD\nO\n=======\nT\n>>>>>>> other\n";

  it("counts the conflicts left in the active file", async () => {
    const editor = await openWorkspace({ conflicts: [PATH] });
    await editor.changeOnDisk(`${BLOCK}mid\n${BLOCK}`);
    await settle();
    expect(editor.workspace.getSnapshot().conflictCount).toBe(2);

    await editor.workspace.openFile("other.tex", "permanent");
    expect(editor.workspace.getSnapshot().conflictCount).toBeNull();

    await editor.workspace.openFile(PATH, "permanent");
    editor.view.dispatch({ changes: { from: 0, to: editor.view.state.doc.length, insert: "x" } });
    expect(editor.workspace.getSnapshot().conflictCount).toBe(0);
  });

  it("moves the cursor to the next and previous block", async () => {
    const editor = await openWorkspace({ conflicts: [PATH] });
    await editor.changeOnDisk(`${BLOCK}mid\n${BLOCK}`);
    await settle();
    const second = `${BLOCK}mid\n`.length;

    editor.workspace.stepConflict("next");
    expect(editor.view.state.selection.main.head).toBe(second);
    editor.workspace.stepConflict("previous");
    expect(editor.view.state.selection.main.head).toBe(0);
  });
});

describe("Workspace project name", () => {
  it("a name change updates the project and keeps open tabs", async () => {
    const editor = await openWorkspace();
    await editor.workspace.openFile("other.tex", "permanent");

    editor.notifyNameChanged("Thesis");

    expect(editor.workspace.getSnapshot()).toMatchObject({
      project: { ...PROJECT, name: "Thesis" },
      openPaths: [PATH, "other.tex"],
      activePath: "other.tex",
    });
  });

  it("a rename request opens the rename dialog", async () => {
    const editor = await openWorkspace();

    editor.requestRename();

    expect(editor.workspace.getSnapshot()).toMatchObject({
      dialog: "rename-project",
      renameRoot: PROJECT.root,
    });
  });

  it("a rename request for a recent project renames that root", async () => {
    const editor = await openWorkspace();
    editor.requestRename("/other");
    expect(editor.workspace.getSnapshot().renameRoot).toBe("/other");

    await expect(editor.workspace.renameProject("Thesis")).resolves.toBeNull();

    expect(editor.api.renameProject).toHaveBeenCalledWith("/other", "Thesis");
    expect(editor.workspace.getSnapshot().dialog).toBeNull();
  });

  it("renameProject flushes pending saves before calling the API", async () => {
    const editor = await openWorkspace();
    const seen: (string | undefined)[] = [];
    editor.api.renameProject.mockImplementation(() => {
      seen.push(editor.disk.get(PATH));
      return Promise.resolve();
    });
    editor.type("mine ");
    editor.requestRename();

    await editor.workspace.renameProject("Thesis");

    expect(seen).toEqual(["mine one"]);
    expect(editor.api.renameProject).toHaveBeenCalledWith(PROJECT.root, "Thesis");
  });

  it("renameProject returns the failure message and keeps the dialog open", async () => {
    const editor = await openWorkspace();
    editor.api.renameProject.mockRejectedValue(new Error("not saved"));
    editor.requestRename();

    await expect(editor.workspace.renameProject("Thesis")).resolves.toBe("not saved");

    expect(editor.workspace.getSnapshot().dialog).toBe("rename-project");
  });

  it("loads recent names with settings", async () => {
    const editor = await openWorkspace();
    editor.api.getRecentProjectNames.mockResolvedValue({ "/other": "Thesis" });

    await editor.workspace.refreshSettings();

    await vi.waitFor(() => {
      expect(editor.workspace.getSnapshot().recentNames).toEqual({ "/other": "Thesis" });
    });
  });
});

describe("Workspace markdown modes", () => {
  const NOTES = "notes.md";
  const mode = (workspace: Workspace) => workspace.getSnapshot().layout.markdownMode;

  async function openNotes() {
    const editor = await openWorkspace({ files: [NOTES] });
    await editor.workspace.openFile(NOTES, "permanent");
    return editor;
  }

  it("toggles between live and reading", async () => {
    const { workspace } = await openNotes();
    expect(mode(workspace)).toBe("live");

    workspace.toggleMarkdownReading();
    expect(mode(workspace)).toBe("reading");
    workspace.toggleMarkdownReading();
    expect(mode(workspace)).toBe("live");
  });

  it("keeps the spot inside a line when switching views", async () => {
    const editor = await openNotes();
    editor.view.dispatch({ changes: { from: 0, insert: "a\nb\nc\nd" } });
    const block = { from: 2, to: 3, top: 20, height: 40 };
    editor.view.lineBlockAtHeight = () => block;
    editor.view.lineBlockAt = () => block;
    editor.view.scrollDOM.scrollTop = 30;

    editor.workspace.setMarkdownMode("reading");
    expect(editor.workspace.readingLine(NOTES)).toBe(2.25);
    editor.view.scrollDOM.scrollTop = 0;
    editor.workspace.setMarkdownMode("live");
    editor.workspace.restoreEditorPosition();

    expect(editor.view.scrollDOM.scrollTop).toBe(30);
  });

  it("leaves reading to show a line or a search match", async () => {
    const { workspace } = await openNotes();

    workspace.setMarkdownMode("reading");
    await workspace.revealLine(NOTES, 1);
    expect(mode(workspace)).toBe("live");

    workspace.setMarkdownMode("reading");
    await workspace.openMatch(NOTES, {
      path: NOTES,
      line: 1,
      column: 0,
      length: 0,
      preview: "",
      previewColumn: 0,
    });
    expect(mode(workspace)).toBe("live");
  });

  it("stays in reading when a file is only opened", async () => {
    const { workspace } = await openNotes();
    workspace.setMarkdownMode("reading");

    await workspace.openMatch(NOTES);

    expect(mode(workspace)).toBe("reading");
  });
});

describe("Workspace markdown documents", () => {
  const NOTES = "notes.md";

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function openNotes() {
    const editor = await openWorkspace({ files: [NOTES, "b.md"] });
    await editor.workspace.openFile(NOTES, "permanent");
    const changed: string[] = [];
    editor.workspace.onDocumentChanged((path) => changed.push(path));
    const changeNotes = async (text: string) => {
      editor.disk.set(NOTES, text);
      editor.notifyFileChanged(NOTES);
      await vi.advanceTimersByTimeAsync(0);
    };
    return { ...editor, changed, changeNotes };
  }

  it("announces a disk change to the active file", async () => {
    const { workspace, changed, changeNotes } = await openNotes();

    await changeNotes("new");

    expect(changed).toContain(NOTES);
    expect(workspace.documentText(NOTES)).toBe("new");
  });

  it("announces a disk change to an inactive file", async () => {
    const { workspace, changed, changeNotes } = await openNotes();
    await workspace.openFile(PATH, "permanent");

    await changeNotes("new");

    expect(changed).toContain(NOTES);
    expect(workspace.documentText(NOTES)).toBe("new");
  });

  it("announces a reload after a locked task", async () => {
    const { workspace, disk, changed } = await openNotes();

    await workspace.runLocked(() => {
      disk.set(NOTES, "pulled");
      return Promise.resolve();
    });

    expect(changed).toContain(NOTES);
    expect(workspace.documentText(NOTES)).toBe("pulled");
  });

  it("opens web links outside and project links in a tab", async () => {
    const { workspace, api } = await openNotes();

    workspace.followLink(NOTES, "https://x.org");
    workspace.followLink(NOTES, "javascript:alert(1)");
    workspace.followLink(NOTES, "b.md");
    await vi.advanceTimersByTimeAsync(0);

    expect(api.openExternal).toHaveBeenCalledExactlyOnceWith("https://x.org");
    expect(workspace.getSnapshot().activePath).toBe("b.md");
  });

  it("scrolls the reading view to a linked heading", async () => {
    const { workspace, changeNotes } = await openNotes();
    await changeNotes("intro\n\n## Part two");
    workspace.setMarkdownMode("reading");
    const scrolled: string[] = [];
    workspace.onReadingScroll((path) => scrolled.push(path));

    workspace.followLink(NOTES, "#part-two");

    expect(scrolled).toEqual([NOTES]);
    expect(workspace.readingLine(NOTES)).toBe(3);
  });
});
