import { useEffect, useRef, useState } from "react";
import { EMPTY_VIEW, PdfPreview, type PreviewViewState } from "../preview/pdf-preview";
import { isPdf } from "../workspace/workspace";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";
import { PdfFind } from "./find/PdfFind";
import { PdfToolbar } from "./PdfToolbar";
import { NO_MATCHES } from "../find/find-count";

export function PreviewPane() {
  const workspace = useWorkspace();
  const { compile, project, activePath } = useWorkspaceSnapshot();
  const hostRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<PdfPreview | null>(null);
  const loadedVersion = useRef(0);
  const [view, setView] = useState<PreviewViewState>(EMPTY_VIEW);
  const [findCount, setFindCount] = useState(NO_MATCHES);
  const surfaceRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    const preview = new PdfPreview(
      host,
      setView,
      (page, x, y) => {
        void workspace.syncToSource(page, x, y);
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
        return preview.load(result.pdf);
      }
      return undefined;
    });
  }, [compile.pdfVersion, workspace]);

  const hasPdf = view.pagesCount > 0;

  return (
    <section className="preview-pane" ref={surfaceRef}>
      <PdfToolbar view={view} previewRef={previewRef}>
        <button
          type="button"
          className="text-button"
          disabled={!hasPdf || activePath === null || isPdf(activePath)}
          title="Show the cursor position in the PDF (⌥⌘J). Double-click the PDF to jump back."
          onClick={() => void workspace.syncToPdf()}
        >
          Sync
        </button>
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
