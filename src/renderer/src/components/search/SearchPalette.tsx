import { useState, type KeyboardEvent } from "react";
import type { FileNode } from "../../../../shared/api";
import { isOpenable, isPdf } from "../../../../shared/file-types";
import { rankFiles } from "../../search/rank-files";
import { buildGroups, type ResultItem, type SearchType } from "../../search/search-items";
import { useTextSearch } from "../../search/use-text-search";
import { useWorkspace, useWorkspaceSnapshot } from "../../workspace/workspace-context";
import { handleListKey } from "../popup/list-keys";
import { PopupPanel } from "../popup/PopupPanel";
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

interface SearchPaletteProps {
  readonly onDismiss: () => void;
}

export function SearchPalette({ onDismiss }: SearchPaletteProps) {
  const workspace = useWorkspace();
  const { tree, openPaths } = useWorkspaceSnapshot();
  const [query, setQuery] = useState("");
  const [type, setType] = useState<SearchType>("all");
  const [highlighted, setHighlighted] = useState(0);

  const text = useTextSearch(type === "files" ? "" : query);
  const files =
    query === ""
      ? openPaths.map((path) => ({ path, positions: [] }))
      : rankFiles(openablePaths(tree), query);
  const groups = buildGroups(type, files, text.matches, query === "" ? "Open files" : "Files");
  const items = groups.flatMap((group) => group.items);
  const active = Math.max(0, Math.min(highlighted, items.length - 1));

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
    handleListKey(event, {
      count: items.length,
      active,
      onMove: setHighlighted,
      onChoose: (index) => {
        const item = items[index];
        if (item !== undefined) {
          choose(item);
        }
      },
      onEscape: onDismiss,
      onTab: (backwards) => {
        const offset = backwards ? TYPES.length - 1 : 1;
        const index = TYPES.findIndex((entry) => entry.id === type);
        showType(TYPES[(index + offset) % TYPES.length]?.id ?? "all");
      },
    });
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
    <PopupPanel
      label="Search"
      inputLabel="Search files and text"
      closeLabel="Close search"
      placeholder="Search"
      query={query}
      onQueryChange={(next) => {
        setQuery(next);
        setHighlighted(0);
      }}
      onKeyDown={onKeyDown}
      onDismiss={onDismiss}
      footer={
        <>
          <span>
            <kbd>↵</kbd> Open
          </span>
          <span>
            <kbd>Tab</kbd> Change type
          </span>
          <span>
            <kbd>Esc</kbd> Close
          </span>
        </>
      }
    >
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
    </PopupPanel>
  );
}
