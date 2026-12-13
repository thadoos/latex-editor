import { EditorView } from "@codemirror/view";
import "katex/dist/katex.min.css";
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent } from "react";
import { isPdf } from "../workspace/workspace";
import { diffTabLabel, usesTextEditor } from "../workspace/tab-labels";
import { isMarkdown } from "../../../shared/file-types";
import "../markdown/markdown.css";
import { isDiffKey } from "../../../shared/git";
import { openEditorFind, stepEditorFind } from "../find/editor-find";
import { paneRegistry } from "../panes/pane-registry";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";
import { EditorFindBar } from "./find/EditorFindBar";
import { MarkdownModeToggle } from "./MarkdownModeToggle";
import { MarkdownReadingView } from "./MarkdownReadingView";
import { ConflictBar } from "./git/ConflictBar";
import { DiffView } from "./git/DiffView";
import { PdfFileView } from "./PdfFileView";

const LAST_TAB_SHORTCUT = 9;

interface DropTarget {
  readonly path: string;
  readonly side: "before" | "after";
}

function fileName(path: string): string {
  return isDiffKey(path) ? diffTabLabel(path) : (path.split("/").pop() ?? path);
}

function shortcutNumber(index: number, count: number): number | null {
  if (index < LAST_TAB_SHORTCUT - 1) {
    return index + 1;
  }
  return index === count - 1 ? LAST_TAB_SHORTCUT : null;
}

function dropSide(event: DragEvent<HTMLElement>): DropTarget["side"] {
  const rect = event.currentTarget.getBoundingClientRect();
  return event.clientX < rect.left + rect.width / 2 ? "before" : "after";
}

export function EditorPane() {
  const workspace = useWorkspace();
  const { openPaths, activePath, previewPath, dirtyPaths, settings, layout } =
    useWorkspaceSnapshot();
  const readingPath =
    layout.markdownMode === "reading" && activePath !== null && isMarkdown(activePath)
      ? activePath
      : null;
  const editorFontSize = settings?.editorFontSize;
  const hostRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    const view = new EditorView({ parent: host });
    workspace.attachView(view);
    const unregister = paneRegistry.register({
      kind: "editor",
      element: host,
      open: () => {
        openEditorFind(view);
      },
      next: () => {
        stepEditorFind(view, false);
      },
      previous: () => {
        stepEditorFind(view, true);
      },
      zoom: (action) => {
        void workspace.zoomEditorFont(action);
      },
    });
    return () => {
      unregister();
      workspace.attachView(null);
      view.destroy();
    };
  }, [workspace]);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (host === null || editorFontSize === undefined) {
      return;
    }
    workspace.quietEditorSync();
    host.style.setProperty("--editor-font-size", `${String(editorFontSize)}px`);
    workspace.editorView?.requestMeasure();
  }, [editorFontSize, workspace]);

  useLayoutEffect(() => {
    tabsRef.current
      ?.querySelector(".tab--active")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activePath, openPaths]);

  useLayoutEffect(() => {
    if (readingPath === null) {
      workspace.restoreEditorPosition();
    }
  }, [readingPath, activePath, workspace]);

  const endDrag = () => {
    setDragged(null);
    setDropTarget(null);
  };

  const drop = (target: DropTarget) => {
    if (dragged === null || dragged === target.path) {
      return;
    }
    const index = openPaths.indexOf(target.path);
    const before = target.side === "before" ? target.path : (openPaths[index + 1] ?? null);
    workspace.moveTab(dragged, before);
  };

  return (
    <section className="editor-pane">
      <div className="tabs" role="tablist" ref={tabsRef}>
        {openPaths.map((path, index) => {
          const number = shortcutNumber(index, openPaths.length);
          const indicator =
            dropTarget?.path === path && dragged !== path ? ` tab--drop-${dropTarget.side}` : "";
          return (
            <div
              key={path}
              role="tab"
              aria-selected={path === activePath}
              className={`tab ${path === activePath ? "tab--active" : ""} ${path === previewPath ? "tab--preview" : ""} ${dragged === path ? "tab--dragging" : ""}${indicator}`}
              title={isDiffKey(path) ? diffTabLabel(path) : path}
              draggable
              onDoubleClick={() => {
                workspace.pinTab(path);
              }}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", path);
                setDragged(path);
              }}
              onDragOver={(event) => {
                if (dragged === null) {
                  return;
                }
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                const side = dropSide(event);
                if (dropTarget?.path !== path || dropTarget.side !== side) {
                  setDropTarget({ path, side });
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                drop({ path, side: dropSide(event) });
                endDrag();
              }}
              onDragEnd={endDrag}
            >
              <button
                type="button"
                className="tab__label"
                onClick={() => void workspace.openFile(path)}
              >
                {number !== null && <span className="tab__number">{number}</span>}
                <span className="tab__name">{fileName(path)}</span>
                {dirtyPaths.has(path) && <span className="tab__dirty" aria-label="unsaved" />}
              </button>
              <button
                type="button"
                className="tab__close"
                aria-label={`Close ${fileName(path)}`}
                onClick={() => void workspace.closeFile(path)}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
      <div className="editor-stack">
        <ConflictBar />
        <div
          className={
            activePath !== null && isMarkdown(activePath)
              ? "editor-body editor-body--markdown"
              : "editor-body"
          }
        >
          <div
            className="editor-host"
            ref={hostRef}
            hidden={activePath === null || !usesTextEditor(activePath) || readingPath !== null}
          />
          <EditorFindBar />
          {readingPath !== null && <MarkdownReadingView key={readingPath} path={readingPath} />}
          {openPaths.filter(isPdf).map((path) => (
            <PdfFileView key={path} path={path} hidden={path !== activePath} />
          ))}
          {openPaths.filter(isDiffKey).map((path) => (
            <DiffView key={path} targetKey={path} hidden={path !== activePath} />
          ))}
          {activePath !== null && isMarkdown(activePath) && <MarkdownModeToggle />}
        </div>
      </div>
      {activePath === null && <div className="pane-empty">Select a file to edit.</div>}
    </section>
  );
}
