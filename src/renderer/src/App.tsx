import { useEffect, useRef, useState } from "react";
import { runMenuCommand } from "./commands/actions";
import { attachTabSwitcherKeys } from "./commands/tab-switcher-keys";
import { isShiftedZoomIn } from "./commands/zoom-keys";
import { bibDraftStore } from "./bib/use-bib-draft";
import { AddBibEntryDialog } from "./components/bib/AddBibEntryDialog";
import { BottomPanel } from "./components/BottomPanel";
import { EditorPane } from "./components/EditorPane";
import { NewProjectDialog } from "./components/NewProjectDialog";
import { QuickPopup } from "./components/popup/QuickPopup";
import { PreviewPane } from "./components/PreviewPane";
import { RenameProjectDialog } from "./components/RenameProjectDialog";
import { SettingsDialog } from "./components/SettingsDialog";
import { commitTabSwitch } from "./components/switcher/commit-tab-switch";
import { Sidebar } from "./components/Sidebar";
import { Splitter } from "./components/Splitter";
import { TexSetup } from "./components/TexSetup";
import { Toolbar } from "./components/Toolbar";
import { UpdateToast } from "./components/UpdateToast";
import { Welcome } from "./components/Welcome";
import { GitContext, useGit } from "./git/git-context";
import { useProjectGitStore } from "./git/use-project-git-store";
import { paneRegistry } from "./panes/pane-registry";
import { useWindowButtons } from "./window/use-window-buttons";
import { DEFAULT_LAYOUT } from "./workspace/workspace";
import { useWorkspace, useWorkspaceSnapshot } from "./workspace/workspace-context";

const SIDEBAR_RANGE = [160, 420] as const;
const EDITOR_RANGE = [0.2, 0.8] as const;
const SPLITTER_WIDTH = 8;
const PEEK_HIDE_DELAY_MS = 350;

function clamp(value: number, [min, max]: readonly [number, number]): number {
  return Math.min(Math.max(value, min), max);
}

function ConflictBanner() {
  const workspace = useWorkspace();
  const { conflictPaths } = useWorkspaceSnapshot();
  const path = [...conflictPaths].at(0);

  if (path === undefined) {
    return null;
  }
  return (
    <div className="error-banner" role="alert">
      <span>{path} changed on disk while you had unsaved edits.</span>
      <div className="error-banner__actions">
        <button
          type="button"
          className="button"
          onClick={() => {
            void workspace.reloadFromDisk(path);
          }}
        >
          Reload from disk
        </button>
        <button
          type="button"
          className="button"
          onClick={() => {
            void workspace.keepMine(path);
          }}
        >
          Keep my version
        </button>
      </div>
    </div>
  );
}

function ProjectWorkspace() {
  const workspace = useWorkspace();
  const git = useGit();
  const { layout, error, settings, dialog } = useWorkspaceSnapshot();
  const shellRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number | null>(null);
  const [peeking, setPeeking] = useState(false);
  const collapsed = settings?.sidebarCollapsed ?? false;
  const revealed = collapsed && (peeking || dialog === "switch-project");

  const cancelHide = () => {
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  };
  const peek = () => {
    cancelHide();
    setPeeking(true);
  };
  const scheduleHide = () => {
    cancelHide();
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = null;
      setPeeking(false);
    }, PEEK_HIDE_DELAY_MS);
  };

  useEffect(() => cancelHide, []);
  useEffect(
    () =>
      window.latexApp.onFileHistoryRequested((path) => {
        workspace.showSidebarView("git");
        void git.showFileHistory(path);
      }),
    [workspace, git],
  );
  const contentRef = useRef<HTMLElement>(null);
  const showEditor = layout.viewMode !== "preview";
  const showPreview = layout.viewMode !== "source";

  const moveEditorSplit = (clientX: number) => {
    const rect = contentRef.current?.getBoundingClientRect();
    if (rect === undefined) {
      return;
    }
    const available = rect.width - SPLITTER_WIDTH;
    if (available > 0) {
      workspace.setLayout({
        editorFraction: clamp((clientX - rect.left) / available, EDITOR_RANGE),
      });
    }
  };

  const contentColumns =
    showEditor && showPreview
      ? `minmax(0, ${String(layout.editorFraction)}fr) ${String(SPLITTER_WIDTH)}px minmax(0, ${String(1 - layout.editorFraction)}fr)`
      : showEditor
        ? "minmax(0, 1fr) 0 0"
        : "0 0 minmax(0, 1fr)";

  return (
    <div
      ref={shellRef}
      className={`shell ${collapsed ? "shell--collapsed" : ""}`}
      style={{
        gridTemplateColumns: collapsed
          ? "minmax(0, 1fr)"
          : `min(${String(layout.sidebarWidth)}px, 50vw) ${String(SPLITTER_WIDTH)}px minmax(0, 1fr)`,
      }}
    >
      {collapsed && <div className="sidenav-hotzone" aria-hidden="true" onPointerEnter={peek} />}
      <Sidebar
        floating={collapsed}
        revealed={revealed}
        width={layout.sidebarWidth}
        onPointerEnter={peek}
        onPointerLeave={scheduleHide}
      />
      {!collapsed && (
        <Splitter
          label="Resize sidebar"
          onMove={(clientX) => {
            const left = shellRef.current?.getBoundingClientRect().left ?? 0;
            workspace.setLayout({ sidebarWidth: clamp(clientX - left, SIDEBAR_RANGE) });
          }}
          onStep={(direction) => {
            workspace.setLayout({
              sidebarWidth: clamp(layout.sidebarWidth + direction * 16, SIDEBAR_RANGE),
            });
          }}
        />
      )}
      <div className="main">
        <Toolbar />
        <ConflictBanner />
        {error !== null && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="button"
              onClick={() => {
                workspace.dismissError();
              }}
            >
              Dismiss
            </button>
          </div>
        )}
        <main
          ref={contentRef}
          className={`workspace workspace--${layout.viewMode}`}
          style={{ gridTemplateColumns: contentColumns }}
        >
          <div className="workspace__slot" hidden={!showEditor}>
            <EditorPane />
          </div>
          {showEditor && showPreview ? (
            <Splitter
              label="Resize editor and preview"
              onMove={moveEditorSplit}
              onStep={(direction) => {
                workspace.setLayout({
                  editorFraction: clamp(layout.editorFraction + direction * 0.04, EDITOR_RANGE),
                });
              }}
              onReset={() => {
                workspace.setLayout({ editorFraction: DEFAULT_LAYOUT.editorFraction });
              }}
            />
          ) : (
            <div />
          )}
          <div className="workspace__slot" hidden={!showPreview}>
            <PreviewPane />
          </div>
        </main>
        <BottomPanel />
      </div>
    </div>
  );
}

export function App() {
  const workspace = useWorkspace();
  const { error, project, dialog, settings, renameRoot } = useWorkspaceSnapshot();
  const git = useProjectGitStore(project?.root ?? null, workspace);
  const windowButtons = useWindowButtons();
  const projectRoot = project?.root ?? null;

  useEffect(() => {
    bibDraftStore.bindRoot(projectRoot);
  }, [projectRoot]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const modifier = event.metaKey || event.ctrlKey;
      if (modifier && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void workspace.saveAllAndCompile();
        return;
      }
      if (modifier && event.key.toLowerCase() === "g" && !event.defaultPrevented) {
        const target = workspace.getSnapshot().dialog === null ? paneRegistry.current() : null;
        if (target !== null) {
          event.preventDefault();
          (event.shiftKey ? target.previous : target.next)();
        }
        return;
      }
      if (isShiftedZoomIn(event)) {
        event.preventDefault();
        runMenuCommand(workspace, "zoom-in");
        return;
      }
      const digit = /^Digit([1-9])$/.exec(event.code);
      if (modifier && !event.altKey && !event.shiftKey && digit !== null) {
        event.preventDefault();
        workspace.selectTab(Number(digit[1]));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const detachTabSwitcher = attachTabSwitcherKeys(window, workspace, {
      isBlocked: () => document.querySelector('[role="dialog"], [role="menu"]') !== null,
      commit: () => {
        commitTabSwitch(workspace);
      },
    });
    const unsubscribe = window.latexApp.onMenuCommand((command) => {
      runMenuCommand(workspace, command);
    });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      detachTabSwitcher();
      unsubscribe();
    };
  }, [workspace]);

  return (
    <div
      className="app"
      data-platform={window.latexApp.platform}
      data-window-buttons={windowButtons ? "shown" : "hidden"}
      data-sidebar={settings?.sidebarStyle ?? "translucent"}
      data-interface={settings?.interfaceStyle ?? "cards"}
    >
      {project === null ? (
        <>
          <div className="window-drag" />
          {error !== null && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="button"
                onClick={() => {
                  workspace.dismissError();
                }}
              >
                Dismiss
              </button>
            </div>
          )}
          <Welcome />
        </>
      ) : (
        git !== null && (
          <GitContext.Provider value={git}>
            <ProjectWorkspace />
          </GitContext.Provider>
        )
      )}
      {dialog === "new-project" && <NewProjectDialog />}
      {dialog === "add-bib" && project !== null && <AddBibEntryDialog />}
      {dialog === "rename-project" && renameRoot !== null && (
        <RenameProjectDialog key={renameRoot} />
      )}
      {(dialog === "settings" || dialog === "shortcuts") && <SettingsDialog />}
      {(dialog === "command-palette" ||
        dialog === "tab-switcher" ||
        (dialog === "search" && project !== null)) && <QuickPopup />}
      <UpdateToast />
      <TexSetup />
    </div>
  );
}
