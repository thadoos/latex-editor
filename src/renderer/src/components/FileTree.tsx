import { useState } from "react";
import type { FileNode } from "../../../shared/api";
import { isEditable } from "../workspace/workspace";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";

interface TreeLevelProps {
  readonly nodes: readonly FileNode[];
  readonly depth: number;
  readonly collapsed: ReadonlySet<string>;
  readonly onToggle: (path: string) => void;
}

function TreeLevel({ nodes, depth, collapsed, onToggle }: TreeLevelProps) {
  const workspace = useWorkspace();
  const { activePath } = useWorkspaceSnapshot();

  return (
    <ul className="tree" role={depth === 0 ? "tree" : "group"}>
      {nodes.map((node) => {
        const isCollapsed = collapsed.has(node.path);
        const isDirectory = node.kind === "directory";
        const editable = !isDirectory && isEditable(node.path);
        return (
          <li
            key={node.path}
            role="treeitem"
            aria-expanded={isDirectory ? !isCollapsed : undefined}
          >
            <button
              type="button"
              className={[
                "tree__row",
                node.path === activePath ? "tree__row--active" : "",
                !isDirectory && !editable ? "tree__row--disabled" : "",
              ].join(" ")}
              style={{ paddingLeft: `${String(8 + depth * 14)}px` }}
              disabled={!isDirectory && !editable}
              onClick={() => {
                if (isDirectory) {
                  onToggle(node.path);
                } else {
                  void workspace.openFile(node.path);
                }
              }}
            >
              <span className="tree__chevron">{isDirectory ? (isCollapsed ? "▸" : "▾") : ""}</span>
              {node.name}
            </button>
            {isDirectory && !isCollapsed && (
              <TreeLevel
                nodes={node.children ?? []}
                depth={depth + 1}
                collapsed={collapsed}
                onToggle={onToggle}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function FileTree() {
  const { tree, project } = useWorkspaceSnapshot();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());

  if (project === null) {
    return <aside className="sidebar sidebar--empty">Open a folder to start.</aside>;
  }

  return (
    <aside className="sidebar">
      <div className="sidebar__heading">Files</div>
      <TreeLevel
        nodes={tree}
        depth={0}
        collapsed={collapsed}
        onToggle={(path) => {
          setCollapsed((current) => {
            const next = new Set(current);
            if (!next.delete(path)) {
              next.add(path);
            }
            return next;
          });
        }}
      />
    </aside>
  );
}
