import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { displayPath, folderName } from "../project-paths";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";

interface SwitcherItem {
  readonly id: string;
  readonly label: string;
  readonly detail: string | null;
  readonly stacked: boolean;
  readonly run: () => void;
  readonly showMenu: (() => void) | null;
}

const SHORTCUT_PREFIX = window.latexApp.platform === "darwin" ? "⌘" : "Ctrl+";

export function ProjectSwitcher() {
  const workspace = useWorkspace();
  const { settings, project, recentNames } = useWorkspaceSnapshot();
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const close = () => {
    workspace.setDialog(null);
  };

  useEffect(() => {
    inputRef.current?.focus();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element;
      if (
        !rootRef.current?.contains(target) &&
        target.closest(".sidenav__project-button") === null
      ) {
        workspace.setDialog(null);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [workspace]);

  const needle = query.trim().toLowerCase();
  const recent: SwitcherItem[] = (settings?.recentProjects ?? [])
    .filter((root) => root !== project?.root)
    .map((root) => ({ root, label: recentNames[root] ?? folderName(root) }))
    .filter(
      ({ root, label }) =>
        needle === "" ||
        label.toLowerCase().includes(needle) ||
        root.toLowerCase().includes(needle),
    )
    .map(({ root, label }) => ({
      id: root,
      label,
      detail: displayPath(root),
      stacked: true,
      run: () => {
        close();
        void workspace.openProject(root);
      },
      showMenu: () => {
        inputRef.current?.focus();
        void workspace.showRecentProjectMenu(root);
      },
    }));
  const actions: SwitcherItem[] = [
    {
      id: "open",
      label: "Open Folder…",
      detail: `${SHORTCUT_PREFIX}O`,
      stacked: false,
      run: () => {
        close();
        void workspace.openProject();
      },
      showMenu: null,
    },
    {
      id: "new",
      label: "New Project…",
      detail: `${SHORTCUT_PREFIX}N`,
      stacked: false,
      run: () => {
        workspace.setDialog("new-project");
      },
      showMenu: null,
    },
  ];
  const items = [...recent, ...actions];
  const active = Math.min(highlighted, items.length - 1);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setHighlighted((active + step + items.length) % items.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      items[active]?.run();
    }
  };

  const renderItem = (item: SwitcherItem, index: number) => (
    <li key={item.id}>
      <button
        type="button"
        className={`switcher__item ${item.stacked ? "switcher__item--stacked" : ""} ${index === active ? "switcher__item--active" : ""}`}
        onPointerMove={() => {
          setHighlighted(index);
        }}
        onClick={(event) => {
          if (event.ctrlKey && window.latexApp.platform === "darwin") {
            return;
          }
          item.run();
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          item.showMenu?.();
        }}
      >
        <span className="switcher__label">{item.label}</span>
        {item.detail !== null && <span className="switcher__detail">{item.detail}</span>}
      </button>
    </li>
  );

  return (
    <div
      ref={rootRef}
      className="switcher"
      role="dialog"
      aria-label="Switch project"
      onKeyDown={onKeyDown}
    >
      <input
        ref={inputRef}
        className="switcher__filter"
        placeholder="Switch project…"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setHighlighted(0);
        }}
      />
      {recent.length > 0 && (
        <ul className="switcher__list" aria-label="Recent projects">
          {recent.map(renderItem)}
        </ul>
      )}
      {recent.length === 0 && needle !== "" && (
        <p className="switcher__empty">No recent project matches.</p>
      )}
      <ul className="switcher__list switcher__list--actions">
        {actions.map((item, index) => renderItem(item, recent.length + index))}
      </ul>
    </div>
  );
}
