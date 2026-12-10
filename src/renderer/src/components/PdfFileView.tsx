import { useEffect, useRef, useState } from "react";
import { EMPTY_VIEW, PdfPreview, type PreviewViewState } from "../preview/pdf-preview";
import { useWorkspace } from "../workspace/workspace-context";
import { PdfToolbar } from "./PdfToolbar";

interface PdfFileViewProps {
  readonly path: string;
  readonly hidden: boolean;
}

export function PdfFileView({ path, hidden }: PdfFileViewProps) {
  const workspace = useWorkspace();
  const hostRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<PdfPreview | null>(null);
  const [view, setView] = useState<PreviewViewState>(EMPTY_VIEW);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    const preview = new PdfPreview(host, setView, () => undefined);
    previewRef.current = preview;
    const load = () => {
      window.latexApp.readPdfFile(path).then(
        (bytes) => {
          if (previewRef.current === preview) {
            setError(null);
            return preview.load(bytes);
          }
          return undefined;
        },
        (reason: unknown) => {
          if (previewRef.current === preview) {
            setError(reason instanceof Error ? reason.message : String(reason));
          }
        },
      );
    };
    load();
    const unsubscribe = workspace.onPdfFileChanged((changed) => {
      if (changed === path) {
        load();
      }
    });
    return () => {
      unsubscribe();
      preview.destroy();
      previewRef.current = null;
    };
  }, [path, workspace]);

  return (
    <div className="pdf-file" hidden={hidden}>
      <PdfToolbar view={view} previewRef={previewRef} />
      <div className="preview-host" ref={hostRef} />
      {error !== null && <div className="pane-empty pdf-file__error">{error}</div>}
    </div>
  );
}
