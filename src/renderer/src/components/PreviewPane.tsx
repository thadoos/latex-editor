import { useEffect, useRef, useState } from "react";
import { PdfPreview, type PreviewViewState } from "../preview/pdf-preview";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";

const EMPTY_VIEW: PreviewViewState = { pageNumber: 0, pagesCount: 0, scale: 1, fitWidth: true };

export function PreviewPane() {
  const workspace = useWorkspace();
  const { compile, project, activePath } = useWorkspaceSnapshot();
  const hostRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<PdfPreview | null>(null);
  const loadedVersion = useRef(0);
  const [view, setView] = useState<PreviewViewState>(EMPTY_VIEW);
  const [pageDraft, setPageDraft] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    const preview = new PdfPreview(host, setView, (page, x, y) => {
      void workspace.syncToSource(page, x, y);
    });
    previewRef.current = preview;
    const unsubscribe = workspace.onSyncToPdf((boxes) => {
      preview.highlight(boxes);
    });
    return () => {
      unsubscribe();
      preview.destroy();
      previewRef.current = null;
      loadedVersion.current = 0;
    };
  }, [project?.root, workspace]);

  useEffect(() => {
    const preview = previewRef.current;
    if (preview === null || compile.pdfVersion <= loadedVersion.current) {
      return;
    }
    const version = compile.pdfVersion;
    loadedVersion.current = version;
    void window.latexApp.readPdf().then((bytes) => {
      if (bytes !== null && previewRef.current === preview && loadedVersion.current === version) {
        return preview.load(bytes);
      }
      return undefined;
    });
  }, [compile.pdfVersion, workspace]);

  const hasPdf = view.pagesCount > 0;

  return (
    <section className="preview-pane">
      <div className="preview-toolbar">
        <button
          type="button"
          className="icon-button"
          aria-label="Previous page"
          disabled={!hasPdf || view.pageNumber <= 1}
          onClick={() => {
            previewRef.current?.goToPage(view.pageNumber - 1);
          }}
        >
          ‹
        </button>
        <form
          className="page-input"
          onSubmit={(event) => {
            event.preventDefault();
            if (pageDraft !== null) {
              previewRef.current?.goToPage(Number(pageDraft));
            }
            setPageDraft(null);
          }}
        >
          <input
            aria-label="Page number"
            inputMode="numeric"
            value={pageDraft ?? (view.pageNumber === 0 ? "" : String(view.pageNumber))}
            disabled={!hasPdf}
            onChange={(event) => {
              setPageDraft(event.target.value);
            }}
            onBlur={() => {
              setPageDraft(null);
            }}
          />
          <span>/ {view.pagesCount}</span>
        </form>
        <button
          type="button"
          className="icon-button"
          aria-label="Next page"
          disabled={!hasPdf || view.pageNumber >= view.pagesCount}
          onClick={() => {
            previewRef.current?.goToPage(view.pageNumber + 1);
          }}
        >
          ›
        </button>
        <div className="toolbar__spacer" />
        <button
          type="button"
          className="text-button"
          disabled={!hasPdf || activePath === null}
          title="Show the cursor position in the PDF (⌥⌘J). Double-click the PDF to jump back."
          onClick={() => void workspace.syncToPdf()}
        >
          Sync
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Zoom out"
          disabled={!hasPdf}
          onClick={() => {
            previewRef.current?.zoomOut();
          }}
        >
          −
        </button>
        <span className="preview-toolbar__zoom">{Math.round(view.scale * 100)}%</span>
        <button
          type="button"
          className="icon-button"
          aria-label="Zoom in"
          disabled={!hasPdf}
          onClick={() => {
            previewRef.current?.zoomIn();
          }}
        >
          +
        </button>
        <button
          type="button"
          className={`text-button ${view.fitWidth ? "text-button--active" : ""}`}
          disabled={!hasPdf}
          onClick={() => {
            previewRef.current?.fitWidth();
          }}
        >
          Fit width
        </button>
      </div>
      <div className="preview-host" ref={hostRef} />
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
