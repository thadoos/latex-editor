import { useEffect, useRef, useState } from "react";
import { EMPTY_VIEW, PdfPreview, type PreviewViewState } from "../preview/pdf-preview";
import { usesTextEditor } from "../workspace/tab-labels";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";
import { PdfFind } from "./find/PdfFind";
import { PdfToolbar } from "./PdfToolbar";
import type { SyncMap } from "../../../shared/api";
import { useScrollSync } from "../sync/use-scroll-sync";
import { NO_MATCHES } from "../find/find-count";

export function PreviewPane() {
  const workspace = useWorkspace();
  const { compile, project, activePath, layout, settings } = useWorkspaceSnapshot();
  const hostRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<PdfPreview | null>(null);
  const loadedVersion = useRef(0);
  const [view, setView] = useState<PreviewViewState>(EMPTY_VIEW);
  const [findCount, setFindCount] = useState(NO_MATCHES);
  const surfaceRef = useRef<HTMLElement>(null);
  const [syncMap, setSyncMap] = useState<SyncMap | null>(null);
  const isSplit = layout.viewMode === "split";
  const follows = settings?.scrollSync ?? false;

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    const preview = new PdfPreview(
      host,
      setView,
      (page, x, y, hint) => {
        void workspace.syncToSource(page, x, y, hint);
      },
      setFindCount,
    );
    previewRef.current = preview;
    const unsubscribe = workspace.onSyncToPdf((boxes) => {
      preview.highlight(boxes);
    });
    return () => {
      unsubscribe();
      preview.destroy();
      previewRef.current = null;
      loadedVersion.current = 0;
      setSyncMap(null);
    };
  }, [project?.root, workspace]);

  useEffect(() => {
    const preview = previewRef.current;
    if (preview === null || compile.pdfVersion <= loadedVersion.current) {
      return;
    }
    const version = compile.pdfVersion;
    loadedVersion.current = version;
    void window.latexApp.readPdf().then((result) => {
      if (result !== null && previewRef.current === preview && loadedVersion.current === version) {
        return preview.load(result.pdf).then(() => {
          if (previewRef.current === preview && loadedVersion.current === version) {
            setSyncMap(result.syncMap);
          }
        });
      }
      return undefined;
    });
  }, [compile.pdfVersion, workspace]);

  useScrollSync(previewRef, syncMap, isSplit && follows);

  const hasPdf = view.pagesCount > 0;

  return (
    <section className="preview-pane" ref={surfaceRef}>
      <PdfToolbar view={view} previewRef={previewRef}>
        <button
          type="button"
          className="text-button"
          disabled={!hasPdf || activePath === null || !usesTextEditor(activePath)}
          title="Show the cursor position in the PDF (⌥⌘J). Double-click the PDF to jump back."
          onClick={() => void workspace.syncToPdf()}
        >
          Sync
        </button>
        {isSplit && (
          <button
            type="button"
            className={`text-button ${follows ? "text-button--active" : ""}`}
            aria-pressed={follows}
            disabled={syncMap === null}
            title={
              syncMap === null
                ? "Scroll sync needs a successful compile"
                : "Scroll the editor and PDF together"
            }
            onClick={() => void workspace.updateSettings({ scrollSync: !follows })}
          >
            Follow
          </button>
        )}
      </PdfToolbar>
      <div className="preview-host" ref={hostRef} />
      <PdfFind
        key={project?.root ?? ""}
        kind="preview"
        surfaceRef={surfaceRef}
        previewRef={previewRef}
        count={findCount}
        hasPdf={hasPdf}
      />
      {!hasPdf && (
        <div className="pane-empty">
          {project === null
            ? "No project open."
            : "The PDF appears here after a successful compile."}
        </div>
      )}
    </section>
  );
}
