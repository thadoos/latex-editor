import { useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import type { FileNode } from "../../../shared/api";
import { isOpenable } from "../workspace/workspace";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";
import { FileIcon } from "./FileIcon";

type EntryKind = "file" | "directory";

interface Draft {
  readonly parentDir: string;
  readonly kind: EntryKind;
}

interface TreeContext {
  readonly collapsed: ReadonlySet<string>;
  readonly draft: Draft | null;
  readonly dropDir: string | null;
  readonly toggle: (path: string) => void;
  readonly startDraft: (parentDir: string, kind: EntryKind) => void;
  readonly finishDraft: (name: string | null) => void;
}

function parentOf(path: string): string {
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
}

function Chevron({ open }: { readonly open: boolean }) {
  return (
    <svg
      className={`tree__chevron ${open ? "tree__chevron--open" : ""}`}
      viewBox="0 0 24 24"
      width="12"
      height="12"
      aria-hidden="true"
    >
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m9 6 6 6-6 6"
      />
    </svg>
  );
}

function PlusIcon({ kind }: { readonly kind: EntryKind }) {
  const path =
    kind === "file"
      ? "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM14 2v4a2 2 0 0 0 2 2h4M12 12v6M9 15h6"
      : "M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2ZM12 10v6M9 13h6";
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        d={path}
      />
    </svg>
  );
}

function CreateButtons({
  parentDir,
  context,
}: {
  readonly parentDir: string;
  readonly context: TreeContext;
}) {
  const where = parentDir === "" ? "" : ` in ${parentDir}`;
  return (
    <>
      <button
        type="button"
        className="tree__action"
        aria-label={`New file${where}`}
        title={`New file${where}`}
        onClick={() => {
          context.startDraft(parentDir, "file");
        }}
      >
        <PlusIcon kind="file" />
      </button>
      <button
        type="button"
        className="tree__action"
        aria-label={`New folder${where}`}
        title={`New folder${where}`}
        onClick={() => {
          context.startDraft(parentDir, "directory");
        }}
      >
        <PlusIcon kind="directory" />
      </button>
    </>
  );
}

function DraftRow({ draft, context }: { readonly draft: Draft; readonly context: TreeContext }) {
  const [name, setName] = useState("");
  const finished = useRef(false);
  const finish = (value: string | null) => {
    if (!finished.current) {
      finished.current = true;
      context.finishDraft(value);
    }
  };
  const commit = () => {
    finish(name.trim() === "" ? null : name);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      finish(null);
    }
  };
  return (
    <li role="none">
      <div className="tree__row tree__row--draft">
        <span className="tree__chevron-space" />
        <FileIcon path={name} kind={draft.kind} />
        <input
          className="tree__input"
          aria-label={draft.kind === "file" ? "New file name" : "New folder name"}
          placeholder={draft.kind === "file" ? "File name" : "Folder name"}
          autoFocus
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
          onKeyDown={onKeyDown}
          onBlur={commit}
        />
      </div>
    </li>
  );
}

interface TreeLevelProps {
  readonly nodes: readonly FileNode[];
  readonly depth: number;
  readonly parentDir: string;
  readonly context: TreeContext;
}

function TreeLevel({ nodes, depth, parentDir, context }: TreeLevelProps) {
  const workspace = useWorkspace();
  const { activePath } = useWorkspaceSnapshot();
  const draft = context.draft?.parentDir === parentDir ? context.draft : null;

  return (
    <ul className="tree" role={depth === 0 ? "tree" : "group"}>
      {draft !== null && <DraftRow draft={draft} context={context} />}
      {nodes.map((node) => {
        const isDirectory = node.kind === "directory";
        const isOpen = isDirectory && !context.collapsed.has(node.path);
        const openable = !isDirectory && isOpenable(node.path);
        const dropDir = isDirectory ? node.path : parentOf(node.path);
        return (
          <li
            key={node.path}
            role="treeitem"
            aria-expanded={isDirectory ? isOpen : undefined}
            aria-selected={node.path === activePath}
            data-drop-dir={dropDir}
          >
            <div
              className={[
                "tree__row",
                node.path === activePath ? "tree__row--active" : "",
                !isDirectory && !openable ? "tree__row--inert" : "",
                isDirectory && context.dropDir === node.path ? "tree__row--drop" : "",
              ].join(" ")}
              onContextMenu={(event) => {
                if (!isDirectory) {
                  event.preventDefault();
                  void window.latexApp.showFileMenu(node.path);
                }
              }}
            >
              <button
                type="button"
                className="tree__main"
                title={openable || isDirectory ? undefined : `${node.name} can't be shown here`}
                onClick={() => {
                  if (isDirectory) {
                    context.toggle(node.path);
                  } else if (openable) {
                    void workspace.openFile(node.path);
                  }
                }}
                onDoubleClick={() => {
                  if (openable) {
                    void workspace.openFile(node.path, "permanent");
                  }
                }}
              >
                {isDirectory ? <Chevron open={isOpen} /> : <span className="tree__chevron-space" />}
                <FileIcon path={node.path} kind={node.kind} open={isOpen} />
                <span className="tree__name">{node.name}</span>
              </button>
              {isDirectory && (
                <span className="tree__actions">
                  <CreateButtons parentDir={node.path} context={context} />
                </span>
              )}
            </div>
            {isOpen && (
              <TreeLevel
                nodes={node.children ?? []}
                depth={depth + 1}
                parentDir={node.path}
                context={context}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function hasFiles(event: DragEvent<HTMLElement>): boolean {
  return event.dataTransfer.types.includes("Files");
}

function dropDirFor(event: DragEvent<HTMLElement>): string {
  const target = event.target instanceof Element ? event.target : null;
  return target?.closest<HTMLElement>("[data-drop-dir]")?.dataset.dropDir ?? "";
}

export function FileTree() {
  const workspace = useWorkspace();
  const { tree } = useWorkspaceSnapshot();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dropDir, setDropDir] = useState<string | null>(null);

  const context: TreeContext = {
    collapsed,
    draft,
    dropDir,
    toggle: (path) => {
      setCollapsed((current) => {
        const next = new Set(current);
        if (!next.delete(path)) {
          next.add(path);
        }
        return next;
      });
    },
    startDraft: (parentDir, kind) => {
      setCollapsed((current) => {
        const next = new Set(current);
        next.delete(parentDir);
        return next;
      });
      setDraft({ parentDir, kind });
    },
    finishDraft: (name) => {
      const current = draft;
      setDraft(null);
      if (current !== null && name !== null) {
        void workspace.createEntry(current.parentDir, name, current.kind);
      }
    },
  };

  return (
    <div
      className={`file-tree ${dropDir === "" ? "file-tree--drop" : ""}`}
      onDragOver={(event) => {
        if (!hasFiles(event)) {
          return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        const target = dropDirFor(event);
        if (target !== dropDir) {
          setDropDir(target);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDropDir(null);
        }
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) {
          return;
        }
        event.preventDefault();
        const target = dropDirFor(event);
        setDropDir(null);
        void workspace.importFiles(Array.from(event.dataTransfer.files), target);
      }}
    >
      <div className="file-tree__actions">
        <CreateButtons parentDir="" context={context} />
      </div>
      <TreeLevel nodes={tree} depth={0} parentDir="" context={context} />
      {dropDir === "" && <p className="file-tree__hint">Drop to add to the project</p>}
    </div>
  );
}
