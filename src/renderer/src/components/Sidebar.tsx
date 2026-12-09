import { useState } from "react";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";
import { CompileStatus } from "./CompileStatus";
import { FileTree } from "./FileTree";

type SidebarView = "files" | "outline" | "bibliography";

const VIEWS: readonly { readonly id: SidebarView; readonly label: string }[] = [
  { id: "files", label: "Files" },
  { id: "outline", label: "Outline" },
  { id: "bibliography", label: "Bibliography" },
];

function Outline() {
  const workspace = useWorkspace();
  const { index } = useWorkspaceSnapshot();
  const outline = index?.outline ?? [];
  if (outline.length === 0) {
    return <p className="sidebar__empty">No sections yet.</p>;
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
  const entries = (index?.bibEntries ?? []).filter((entry) =>
    `${entry.key} ${entry.title} ${entry.author}`.toLowerCase().includes(filter.toLowerCase()),
  );
  return (
    <div className="bibliography">
      <input
        className="sidebar__filter"
        placeholder="Filter entries"
        value={filter}
        onChange={(event) => {
          setFilter(event.target.value);
        }}
      />
      {entries.length === 0 && <p className="sidebar__empty">No bibliography entries.</p>}
      <ul className="tree">
        {entries.map((entry) => (
          <li key={`${entry.file}:${entry.key}`}>
            <button
              type="button"
              className="bib-entry"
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

export function Sidebar() {
  const workspace = useWorkspace();
  const { project } = useWorkspaceSnapshot();
  const [view, setView] = useState<SidebarView>("files");

  if (project === null) {
    return <aside className="sidebar sidebar--empty">Open a folder to start.</aside>;
  }

  return (
    <aside className="sidebar">
      <div className="sidebar__titlebar">
        <button
          type="button"
          className="icon-button sidebar__settings"
          aria-label="Settings"
          title="Settings (⌘,)"
          onClick={() => {
            workspace.setDialog("settings");
          }}
        >
          ⚙︎
        </button>
      </div>
      <div className="sidebar__project">
        <span className="sidebar__project-name" title={project.root}>
          {project.name}
        </span>
        <CompileStatus />
      </div>
      <div className="sidebar__tabs" role="tablist">
        {VIEWS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={view === item.id}
            className={`segment ${view === item.id ? "segment--active" : ""}`}
            onClick={() => {
              setView(item.id);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="sidebar__content">
        {view === "files" && <FileTree />}
        {view === "outline" && <Outline />}
        {view === "bibliography" && <Bibliography />}
      </div>
    </aside>
  );
}
