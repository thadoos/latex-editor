import { useEffect, useState } from "react";
import { hasBibDraft } from "../bib/bib-draft";
import { useBibDraft } from "../bib/use-bib-draft";
import type { SidebarView } from "../workspace/workspace";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";
import { AppMark } from "./AppMark";
import { domHoverRef } from "./dom-hover";
import { FileTree } from "./FileTree";
import { GitIcon } from "./git/GitIcons";
import { SourceControlView } from "./git/SourceControlView";
import { ProjectSwitcher } from "./ProjectSwitcher";
import { SidebarToggle } from "./SidebarToggle";

interface ViewTab {
  readonly id: SidebarView;
  readonly label: string;
  readonly icon: string;
}

const VIEWS: readonly ViewTab[] = [
  {
    id: "files",
    label: "Files",
    icon: "M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
  },
  {
    id: "git",
    label: "Source Control",
    icon: "M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM18 9a9 9 0 0 1-9 9",
  },
  {
    id: "outline",
    label: "Outline",
    icon: "M3 6h12M7 12h12M11 18h10",
  },
  {
    id: "bibliography",
    label: "Bibliography",
    icon: "M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3Z",
  },
];

const BIB_HIGHLIGHT_MS = 2000;

function Outline() {
  const workspace = useWorkspace();
  const { index } = useWorkspaceSnapshot();
  const outline = index?.outline ?? [];
  if (outline.length === 0) {
    return <p className="sidenav__empty">No sections yet.</p>;
  }
  const minLevel = Math.min(...outline.map((entry) => entry.level));
  return (
    <ul className="tree">
      {outline.map((entry) => (
        <li key={`${entry.file}:${String(entry.line)}`}>
          <button
            type="button"
            className="tree__row"
            style={{ paddingLeft: `${String(12 + (entry.level - minLevel) * 14)}px` }}
            title={`${entry.file}:${String(entry.line)}`}
            onClick={() => void workspace.revealLine(entry.file, entry.line)}
          >
            {entry.title}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Bibliography() {
  const workspace = useWorkspace();
  const { index, activePath } = useWorkspaceSnapshot();
  const [filter, setFilter] = useState("");
  const draft = useBibDraft();
  const [expired, setExpired] = useState<typeof draft.added>(null);
  const added = draft.added;
  useEffect(() => {
    if (added === null) return;
    const timer = window.setTimeout(() => {
      setExpired(added);
    }, BIB_HIGHLIGHT_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [added]);
  const highlighted = added !== null && added !== expired ? added.key : null;
  const entries = (index?.bibEntries ?? []).filter((entry) =>
    `${entry.key} ${entry.title} ${entry.author}`.toLowerCase().includes(filter.toLowerCase()),
  );
  return (
    <div className="bibliography">
      <div className="bibliography__toolbar">
        <input
          className="sidenav__filter"
          placeholder="Filter entries"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
          }}
        />
        <button
          type="button"
          className="tree__action bibliography__add"
          aria-label="Add entry"
          title={hasBibDraft(draft) ? "Add entry (draft in progress)" : "Add entry"}
          onClick={() => {
            workspace.setDialog("add-bib");
          }}
        >
          <GitIcon name="plus" />
          {hasBibDraft(draft) && (
            <span className="bibliography__dot" role="img" aria-label="Draft in progress" />
          )}
        </button>
      </div>
      {entries.length === 0 && <p className="sidenav__empty">No bibliography entries.</p>}
      <ul className="tree">
        {entries.map((entry) => (
          <li key={`${entry.file}:${entry.key}`}>
            <button
              type="button"
              className={`bib-entry ${highlighted === entry.key ? "bib-entry--added" : ""}`}
              disabled={activePath === null}
              title={
                activePath === null
                  ? "Open a file to insert a citation"
                  : `Insert \\cite{${entry.key}}`
              }
              onClick={() => {
                workspace.insertText(`\\cite{${entry.key}}`);
              }}
            >
              <span className="bib-entry__key">{entry.key}</span>
              <span className="bib-entry__title">{entry.title}</span>
              <span className="bib-entry__meta">
                {[entry.author, entry.year].filter(Boolean).join(", ")}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface SidebarProps {
  readonly floating: boolean;
  readonly revealed: boolean;
  readonly width: number;
  readonly onPointerEnter: () => void;
  readonly onPointerLeave: () => void;
}

export function Sidebar({
  floating,
  revealed,
  width,
  onPointerEnter,
  onPointerLeave,
}: SidebarProps) {
  const workspace = useWorkspace();
  const { project, dialog, sidebarView: view } = useWorkspaceSnapshot();

  if (project === null) {
    return <aside className="sidenav sidenav--empty">Open a folder to start.</aside>;
  }

  return (
    <aside
      className={[
        "sidenav",
        floating ? "sidenav--floating" : "",
        floating && revealed ? "sidenav--revealed" : "",
      ].join(" ")}
      style={floating ? { width: `${String(width)}px` } : undefined}
      aria-hidden={floating && !revealed ? true : undefined}
      inert={floating && !revealed}
      ref={floating ? domHoverRef(onPointerEnter, onPointerLeave) : undefined}
    >
      <div className="sidenav__titlebar">
        <AppMark />
        <SidebarToggle />
      </div>
      <div className="sidenav__project">
        <button
          type="button"
          className="sidenav__project-button"
          title={`${project.root}\nSwitch project (⇧⌘O)`}
          aria-haspopup="dialog"
          aria-expanded={dialog === "switch-project"}
          onClick={(event) => {
            if (event.ctrlKey && window.latexApp.platform === "darwin") {
              return;
            }
            workspace.setDialog(dialog === "switch-project" ? null : "switch-project");
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            void window.latexApp.showProjectMenu();
          }}
        >
          <span className="sidenav__project-name">{project.name}</span>
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
            <path
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              d="m7 15 5 5 5-5M7 9l5-5 5 5"
            />
          </svg>
        </button>
        {dialog === "switch-project" && <ProjectSwitcher />}
      </div>
      <div className="sidenav__tabs" role="tablist">
        {VIEWS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={view === item.id}
            aria-label={item.label}
            title={item.label}
            className={`segment ${view === item.id ? "segment--active" : ""}`}
            onClick={() => {
              workspace.setSidebarView(item.id);
            }}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                d={item.icon}
              />
            </svg>
          </button>
        ))}
      </div>
      <div className="sidenav__content">
        {view === "files" && <FileTree />}
        {view === "git" && <SourceControlView />}
        {view === "outline" && <Outline />}
        {view === "bibliography" && <Bibliography />}
      </div>
      <div className="sidenav__footer">
        <button
          type="button"
          className="sidenav__settings"
          title="Settings (⌘,)"
          onClick={() => {
            workspace.setDialog("settings");
          }}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
            />
          </svg>
          Settings
        </button>
      </div>
    </aside>
  );
}
