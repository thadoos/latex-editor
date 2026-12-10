import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { FileNode } from "../../../../shared/api";
import { isOpenable, isPdf } from "../../../../shared/file-types";
import { rankFiles } from "../../search/rank-files";
import { buildGroups, type ResultItem, type SearchType } from "../../search/search-items";
import { useTextSearch } from "../../search/use-text-search";
import { useWorkspace, useWorkspaceSnapshot } from "../../workspace/workspace-context";
import { SearchResultRow } from "./SearchResultRow";

const TYPES: readonly { readonly id: SearchType; readonly label: string }[] = [
  { id: "all", label: "All" },
  { id: "files", label: "Files" },
  { id: "text", label: "Text" },
];

function openablePaths(nodes: readonly FileNode[]): string[] {
  return nodes.flatMap((node) => {
    if (node.kind === "directory") {
      return openablePaths(node.children ?? []);
    }
    return isOpenable(node.path) ? [node.path] : [];
  });
}

function focusOpenPdf(): void {
  document.querySelector<HTMLElement>(".pdf-file:not([hidden]) .pdf-layer--front")?.focus();
}

function stepFor(event: KeyboardEvent): number {
  const control = event.ctrlKey && !event.metaKey && !event.altKey;
  if (event.key === "ArrowDown" || (control && event.code === "KeyN")) {
    return 1;
  }
  return event.key === "ArrowUp" || (control && event.code === "KeyP") ? -1 : 0;
}

export function SearchPalette() {
  const workspace = useWorkspace();
  const { tree, openPaths } = useWorkspaceSnapshot();
  const [query, setQuery] = useState("");
  const [type, setType] = useState<SearchType>("all");
  const [highlighted, setHighlighted] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const [restoreTarget] = useState(() => document.activeElement);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const text = useTextSearch(type === "files" ? "" : query);
  const files =
    query === ""
      ? openPaths.map((path) => ({ path, positions: [] }))
      : rankFiles(openablePaths(tree), query);
  const groups = buildGroups(type, files, text.matches, query === "" ? "Open files" : "Files");
  const items = groups.flatMap((group) => group.items);
  const active = Math.max(0, Math.min(highlighted, items.length - 1));

  const dismiss = () => {
    workspace.setDialog(null);
    if (restoreTarget instanceof HTMLElement) {
      restoreTarget.focus();
    }
  };

  const choose = (item: ResultItem) => {
    workspace.setDialog(null);
    if (item.kind === "text") {
      void workspace.openMatch(item.match.path, item.match);
      return;
    }
    const { path } = item.file;
    void workspace.openMatch(path).then(() => {
      if (isPdf(path)) {
        requestAnimationFrame(focusOpenPdf);
      }
    });
  };

  const showType = (next: SearchType) => {
    setType(next);
    setHighlighted(0);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    const step = stepFor(event);
    if (step !== 0) {
      event.preventDefault();
      if (items.length > 0) {
        setHighlighted((active + step + items.length) % items.length);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      dismiss();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = items[active];
      if (item !== undefined) {
        choose(item);
      }
    } else if (event.key === "Tab") {
      event.preventDefault();
      const offset = event.shiftKey ? TYPES.length - 1 : 1;
      const index = TYPES.findIndex((entry) => entry.id === type);
      showType(TYPES[(index + offset) % TYPES.length]?.id ?? "all");
    }
  };

  const emptyMessage =
    type === "text" && query.length < 2
      ? "Type at least 2 characters to search file contents."
      : text.pending
        ? "Searching…"
        : query === ""
          ? "Type to search."
          : "No results.";

  return (
    <div
      className="search-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          event.preventDefault();
          dismiss();
        }
      }}
    >
      <div
        className="search-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        onKeyDown={onKeyDown}
      >
        <div className="search-panel__header">
          <input
            ref={inputRef}
            className="search-panel__input"
            placeholder="Search"
            aria-label="Search files and text"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setHighlighted(0);
            }}
          />
          <button
            type="button"
            className="icon-button"
            aria-label="Close search"
            tabIndex={-1}
            onClick={dismiss}
          >
            ✕
          </button>
        </div>
        <div className="search-panel__types" role="tablist">
          {TYPES.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={entry.id === type}
              tabIndex={-1}
              className={`search-panel__type ${entry.id === type ? "search-panel__type--active" : ""}`}
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => {
                showType(entry.id);
              }}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <div className="search-panel__results" role="listbox">
          {groups.map((group) => (
            <section key={group.label}>
              <h2 className="search-panel__group">{group.label}</h2>
              {group.items.map((item) => {
                const index = items.indexOf(item);
                return (
                  <SearchResultRow
                    key={item.id}
                    item={item}
                    selected={index === active}
                    onHover={() => {
                      setHighlighted(index);
                    }}
                    onChoose={() => {
                      choose(item);
                    }}
                  />
                );
              })}
            </section>
          ))}
          {items.length === 0 && <p className="search-panel__empty">{emptyMessage}</p>}
          {text.truncated && type !== "files" && (
            <p className="search-panel__empty">More results exist. Refine the search.</p>
          )}
        </div>
        <div className="search-panel__footer">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> Move
          </span>
          <span>
            <kbd>↵</kbd> Open
          </span>
          <span>
            <kbd>Tab</kbd> Change type
          </span>
          <span>
            <kbd>Esc</kbd> Close
          </span>
        </div>
      </div>
    </div>
  );
}
