import type { MenuCommand } from "../../../shared/api";
import {
  appShortcuts,
  commandDefinitions,
  formatAccelerator,
  type CommandDefinition,
} from "../../../shared/commands";
import { isMarkdown } from "../../../shared/file-types";
import { canSyncToPdf } from "../workspace/tab-labels";
import type { ZoomAction } from "../../../shared/zoom";
import { paneRegistry } from "../panes/pane-registry";
import type { Workspace, WorkspaceSnapshot } from "../workspace/workspace";

export type ActionId =
  | Exclude<MenuCommand, "command-palette">
  | "save-and-compile"
  | "toggle-auto-compile"
  | "pin-tab"
  | "shortcuts"
  | "check-for-updates"
  | "restart-to-update"
  | "install-tinytex";

export interface PaletteAction {
  readonly id: ActionId;
  readonly label: string;
  readonly keys: string | null;
  readonly run: (workspace: Workspace) => void;
}

interface ActionBehaviour {
  readonly available: (snapshot: WorkspaceSnapshot) => boolean;
  readonly run: (workspace: Workspace) => void;
}

const always = () => true;
const inProject = ({ project }: WorkspaceSnapshot) => project !== null;

const hasPane = ({ project, activePath, layout }: WorkspaceSnapshot) =>
  project !== null && (activePath !== null || layout.viewMode !== "source");

const isMarkdownActive = ({ project, activePath }: WorkspaceSnapshot) =>
  project !== null && activePath !== null && isMarkdown(activePath);

const zoomBehaviour = (action: ZoomAction): ActionBehaviour => ({
  available: hasPane,
  run: (workspace) => {
    if (workspace.getSnapshot().dialog === null) {
      paneRegistry.current()?.zoom(action);
    }
  },
});

const BEHAVIOURS: Readonly<Record<ActionId, ActionBehaviour>> = {
  "new-project": {
    available: always,
    run: (workspace) => {
      workspace.setDialog("new-project");
    },
  },
  "open-project": {
    available: always,
    run: (workspace) => void workspace.openProject(),
  },
  "switch-project": {
    available: inProject,
    run: (workspace) => {
      if (workspace.getSnapshot().project !== null) {
        workspace.setDialog("switch-project");
      }
    },
  },
  compile: {
    available: inProject,
    run: (workspace) => {
      workspace.compileNow();
    },
  },
  "save-and-compile": {
    available: inProject,
    run: (workspace) => void workspace.saveAllAndCompile(),
  },
  "toggle-auto-compile": {
    available: inProject,
    run: (workspace) => {
      workspace.setAutoCompile(!workspace.getSnapshot().autoCompile);
    },
  },
  "save-pdf": {
    available: inProject,
    run: (workspace) => void workspace.savePdfAs(),
  },
  "clean-build": {
    available: inProject,
    run: (workspace) => void workspace.cleanBuild(),
  },
  "reveal-project": {
    available: inProject,
    run: (workspace) => {
      workspace.revealProject();
    },
  },
  "sync-to-pdf": {
    available: ({ project, activePath }) =>
      project !== null && activePath !== null && canSyncToPdf(activePath),
    run: (workspace) => void workspace.syncToPdf(),
  },
  "zoom-in": zoomBehaviour("in"),
  "zoom-out": zoomBehaviour("out"),
  "zoom-reset": zoomBehaviour("reset"),
  find: {
    available: hasPane,
    run: (workspace) => {
      if (workspace.getSnapshot().dialog === null) {
        paneRegistry.current()?.open();
      }
    },
  },
  "find-in-project": {
    available: inProject,
    run: (workspace) => {
      if (workspace.getSnapshot().project !== null) {
        workspace.setDialog("search");
      }
    },
  },
  "toggle-sidebar": {
    available: inProject,
    run: (workspace) => {
      workspace.toggleSidebar();
    },
  },
  "show-source-control": {
    available: inProject,
    run: (workspace) => {
      workspace.showSidebarView("git");
    },
  },
  "toggle-hidden-files": {
    available: inProject,
    run: (workspace) => {
      const { settings } = workspace.getSnapshot();
      if (settings !== null) {
        void workspace.updateSettings({ showHiddenFiles: !settings.showHiddenFiles });
      }
    },
  },
  "view-source": {
    available: inProject,
    run: (workspace) => {
      workspace.setLayout({ viewMode: "source" });
    },
  },
  "view-split": {
    available: inProject,
    run: (workspace) => {
      workspace.setLayout({ viewMode: "split" });
    },
  },
  "view-preview": {
    available: inProject,
    run: (workspace) => {
      workspace.setLayout({ viewMode: "preview" });
    },
  },
  "toggle-markdown-reading": {
    available: isMarkdownActive,
    run: (workspace) => {
      if (isMarkdownActive(workspace.getSnapshot())) {
        workspace.toggleMarkdownReading();
      }
    },
  },
  "pin-tab": {
    available: ({ activePath, previewPath }) => activePath !== null && activePath === previewPath,
    run: (workspace) => {
      const { activePath } = workspace.getSnapshot();
      if (activePath !== null) {
        workspace.pinTab(activePath);
      }
    },
  },
  "close-tab": {
    available: ({ activePath, dialog, layout }) =>
      activePath !== null &&
      layout.viewMode !== "preview" &&
      (dialog === null || dialog === "command-palette" || dialog === "search"),
    run: (workspace) => {
      const { activePath, dialog, layout } = workspace.getSnapshot();
      if (activePath !== null && dialog === null && layout.viewMode !== "preview") {
        void workspace.closeFile(activePath);
      }
    },
  },
  settings: {
    available: always,
    run: (workspace) => {
      workspace.setDialog("settings");
    },
  },
  shortcuts: {
    available: always,
    run: (workspace) => {
      workspace.setDialog("shortcuts");
    },
  },
  "check-for-updates": {
    available: ({ update }) =>
      update !== null && ["idle", "current", "error"].includes(update.state),
    run: () => {
      window.latexApp.checkForUpdates();
    },
  },
  "restart-to-update": {
    available: ({ update }) => update?.state === "ready",
    run: (workspace) => void workspace.installUpdate(),
  },
  "install-tinytex": {
    available: ({ tex }) =>
      tex?.managedInstallSupported === true &&
      tex.source !== "managed" &&
      tex.state !== "installing",
    run: () => {
      window.latexApp.installManagedTex();
    },
  },
};

function actionDefinitions(platform: string): Readonly<Record<ActionId, CommandDefinition>> {
  return {
    ...commandDefinitions(platform),
    "save-and-compile": appShortcuts["save-and-compile"],
    "toggle-auto-compile": { label: "Toggle Auto-Compile" },
    "pin-tab": { label: "Pin Current Tab" },
    shortcuts: { label: "Keyboard Shortcuts" },
    "check-for-updates": { label: "Check for Updates" },
    "restart-to-update": { label: "Restart to Update" },
    "install-tinytex": { label: "Install TinyTeX" },
  };
}

export function availableActions(snapshot: WorkspaceSnapshot, platform: string): PaletteAction[] {
  const definitions = actionDefinitions(platform);
  return (Object.keys(BEHAVIOURS) as ActionId[])
    .filter((id) => BEHAVIOURS[id].available(snapshot))
    .map((id) => {
      const { label, accelerator } = definitions[id];
      return {
        id,
        label,
        keys: accelerator === undefined ? null : formatAccelerator(accelerator, platform),
        run: BEHAVIOURS[id].run,
      };
    });
}

function togglePalette(workspace: Workspace): void {
  const { dialog } = workspace.getSnapshot();
  if (dialog === "command-palette") {
    workspace.setDialog(null);
  } else if (dialog === null || dialog === "search") {
    workspace.setDialog("command-palette");
  }
}

export function runMenuCommand(workspace: Workspace, command: MenuCommand): void {
  if (command === "command-palette") {
    togglePalette(workspace);
  } else {
    BEHAVIOURS[command].run(workspace);
  }
}
