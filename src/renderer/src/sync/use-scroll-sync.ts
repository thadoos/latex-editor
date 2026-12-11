import { useEffect, type RefObject } from "react";
import type { SyncAnchor, SyncMap } from "../../../shared/api";
import type { PdfPreview } from "../preview/pdf-preview";
import { usesTextEditor } from "../workspace/tab-labels";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";
import { ScrollSync } from "./scroll-sync";
import { anchorPoints, orderedAnchors } from "./sync-map";

export function useScrollSync(
  previewRef: RefObject<PdfPreview | null>,
  syncMap: SyncMap | null,
  enabled: boolean,
): void {
  const workspace = useWorkspace();
  const { project } = useWorkspaceSnapshot();

  useEffect(() => {
    const view = workspace.editorView;
    const preview = previewRef.current;
    if (!enabled || syncMap === null || view === null || preview === null) {
      return;
    }
    const ordered = new Map<string, readonly SyncAnchor[]>();
    const anchorsOf = (path: string) => {
      const known = ordered.get(path) ?? orderedAnchors(syncMap[path] ?? []);
      ordered.set(path, known);
      return known;
    };
    const lineTop = (line: number) =>
      view.lineBlockAt(view.state.doc.line(Math.max(line, 1)).from).top + view.documentPadding.top;

    const sync = new ScrollSync(
      {
        box: (side) => (side === "editor" ? view.scrollDOM : preview.scroller),
        points: () => {
          const { activePath, compile } = workspace.getSnapshot();
          if (activePath === null || !usesTextEditor(activePath)) {
            return null;
          }
          return {
            points: anchorPoints(anchorsOf(activePath), view.state.doc.lines, lineTop, (page, y) =>
              preview.offsetOf(page, y),
            ),
            pinEnds: activePath === compile.rootFile,
          };
        },
      },
      (run) => requestAnimationFrame(run),
      () => performance.now(),
    );

    const onEditorScroll = () => {
      sync.scrolled("editor");
    };
    view.scrollDOM.addEventListener("scroll", onEditorScroll, { passive: true });
    const stopPreview = preview.onSyncEvent((event) => {
      if (event === "scroll") {
        sync.scrolled("preview");
      } else {
        sync.quiet("preview");
      }
    });
    const stopEditor = workspace.onEditorSync((event) => {
      if (event === "jump") {
        sync.jump();
      } else {
        sync.quiet("editor");
      }
    });
    const resizeObserver = new ResizeObserver(() => {
      sync.quiet("editor");
      sync.quiet("preview");
    });
    resizeObserver.observe(view.scrollDOM);

    return () => {
      sync.destroy();
      view.scrollDOM.removeEventListener("scroll", onEditorScroll);
      stopPreview();
      stopEditor();
      resizeObserver.disconnect();
    };
  }, [enabled, syncMap, project?.root, workspace, previewRef]);
}
