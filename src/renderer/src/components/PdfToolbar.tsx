import { useState, type ReactNode, type RefObject } from "react";
import type { PdfPreview, PreviewViewState } from "../preview/pdf-preview";
import { ZoomInput } from "./ZoomInput";

interface PdfToolbarProps {
  readonly view: PreviewViewState;
  readonly previewRef: RefObject<PdfPreview | null>;
  readonly children?: ReactNode;
}

export function PdfToolbar({ view, previewRef, children }: PdfToolbarProps) {
  const [pageDraft, setPageDraft] = useState<string | null>(null);
  const hasPdf = view.pagesCount > 0;

  return (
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
      {children}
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
      <ZoomInput
        scale={view.scale}
        fitWidth={view.fitWidth}
        disabled={!hasPdf}
        getFitWidthScale={() => previewRef.current?.fitWidthScale() ?? null}
        onSelectPercent={(percent) => {
          previewRef.current?.setScale(percent);
        }}
        onSelectFitWidth={() => {
          previewRef.current?.fitWidth();
        }}
      />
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
  );
}
