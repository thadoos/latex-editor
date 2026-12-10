import { describe, expect, it } from "vitest";
import type { AppSettings, ProjectInfo } from "../../../shared/api";
import { DEFAULT_LAYOUT, type WorkspaceSnapshot } from "../workspace/workspace";
import { availableActions } from "./actions";

const PROJECT: ProjectInfo = { root: "/project", name: "project", tree: [], autoCompile: true };

const SETTINGS: AppSettings = {
  texSource: "auto",
  customTexPath: null,
  theme: "system",
  sidebarStyle: "translucent",
  sidebarCollapsed: false,
  scrollSync: true,
  editorFontSize: 13,
  updateChannel: "stable",
  recentProjects: [],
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
