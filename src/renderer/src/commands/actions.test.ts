import { describe, expect, it, vi } from "vitest";
import type { AppSettings, ProjectInfo } from "../../../shared/api";
import { DEFAULT_LAYOUT, type WorkspaceSnapshot } from "../workspace/workspace";
import { paneRegistry } from "../panes/pane-registry";
import type { Workspace } from "../workspace/workspace";
import { availableActions, runMenuCommand } from "./actions";

const PROJECT: ProjectInfo = { root: "/project", name: "project", tree: [], autoCompile: true };

const SETTINGS: AppSettings = {
  texSource: "auto",
  customTexPath: null,
  theme: "system",
  sidebarStyle: "translucent",
  interfaceStyle: "cards",
  appIcon: "xl",
  sidebarCollapsed: false,
  scrollSync: true,
  vimMode: false,
  showHiddenFiles: true,
  editorFontSize: 13,
  updateChannel: "stable",
  recentProjects: [],
  trustedFolders: [],
  projectLayouts: {},
};

const WELCOME: WorkspaceSnapshot = {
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
  compile: {
    status: "idle",
    rootFile: null,
    pdfVersion: 0,
    durationMs: null,
    message: null,
    problems: [],
  },
  autoCompile: true,
  error: null,
  index: null,
  tex: null,
  settings: SETTINGS,
  update: null,
  layout: DEFAULT_LAYOUT,
  dialog: null,
  tabSwitcher: null,
  sidebarView: "files",
  recentNames: {},
  renameRoot: null,
};

const EDITING: WorkspaceSnapshot = {
  ...WELCOME,
  project: PROJECT,
  openPaths: ["main.tex"],
  activePath: "main.tex",
};

const ids = (snapshot: WorkspaceSnapshot, platform = "darwin") =>
  availableActions(snapshot, platform).map((action) => action.id);

describe("availableActions", () => {
  it("offers only what works on the welcome screen", () => {
    const available = ids(WELCOME);

    expect(available).toEqual(expect.arrayContaining(["new-project", "open-project", "settings"]));
    expect(available).not.toContain("compile");
    expect(available).not.toContain("close-tab");
    expect(available).not.toContain("find-in-project");
  });

  it("offers project commands once a project is open", () => {
    expect(ids(EDITING)).toEqual(
      expect.arrayContaining([
        "new-project",
        "open-project",
        "settings",
        "compile",
        "close-tab",
        "find-in-project",
      ]),
    );
  });

  it("hides close tab without an active tab", () => {
    expect(ids({ ...EDITING, openPaths: [], activePath: null })).not.toContain("close-tab");
  });

  it("hides close tab in the preview-only view", () => {
    const layout = { ...DEFAULT_LAYOUT, viewMode: "preview" as const };

    expect(ids({ ...EDITING, layout })).not.toContain("close-tab");
  });

  it.each(["darwin", "win32", "linux"] as const)("never lists the palette on %s", (platform) => {
    expect(ids(WELCOME, platform)).not.toContain("command-palette");
    expect(ids(EDITING, platform)).not.toContain("command-palette");
  });

  it("gives every action its own id", () => {
    const available = ids(EDITING);

    expect(new Set(available).size).toBe(available.length);
  });
});

describe("toggle hidden files", () => {
  it("is offered only inside a project", () => {
    expect(ids(EDITING)).toContain("toggle-hidden-files");
    expect(ids(WELCOME)).not.toContain("toggle-hidden-files");
  });

  it("is labelled Toggle Hidden Files with Cmd+Shift+.", () => {
    const action = availableActions(EDITING, "darwin").find(
      ({ id }) => id === "toggle-hidden-files",
    );

    expect(action).toMatchObject({ label: "Toggle Hidden Files", keys: "⇧⌘." });
  });

  it.each([true, false])("flips the setting from %s", (current) => {
    const updateSettings = vi.fn();
    const workspace = {
      getSnapshot: () => ({ ...EDITING, settings: { ...SETTINGS, showHiddenFiles: current } }),
      updateSettings,
    } as unknown as Workspace;

    runMenuCommand(workspace, "toggle-hidden-files");

    expect(updateSettings).toHaveBeenCalledExactlyOnceWith({ showHiddenFiles: !current });
  });
});

describe("zoom commands", () => {
  it("offers zoom only when a pane is open", () => {
    expect(ids(EDITING)).toEqual(expect.arrayContaining(["zoom-in", "zoom-out", "zoom-reset"]));
    expect(ids(WELCOME)).not.toContain("zoom-in");
  });

  it("zooms the current pane unless a dialog is open", () => {
    const zoom = vi.fn();
    const unregister = paneRegistry.register({
      kind: "editor",
      element: Object.assign(new EventTarget(), {
        checkVisibility: () => true,
      }) as unknown as HTMLElement,
      open: () => undefined,
      next: () => undefined,
      previous: () => undefined,
      zoom,
    });
    const run = (snapshot: WorkspaceSnapshot) => {
      const workspace = { getSnapshot: () => snapshot } as unknown as Workspace;
      runMenuCommand(workspace, "zoom-in");
      runMenuCommand(workspace, "zoom-out");
      runMenuCommand(workspace, "zoom-reset");
    };

    run({ ...EDITING, dialog: "settings" });
    expect(zoom).not.toHaveBeenCalled();
    run(EDITING);
    expect(zoom.mock.calls).toEqual([["in"], ["out"], ["reset"]]);

    unregister();
  });
});
