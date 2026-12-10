import { afterEach, describe, expect, it, vi } from "vitest";
import { PdfPreview } from "./pdf-preview";

const viewers: { readonly container: { scrollTop: number }; render: () => void }[] = [];

vi.mock("pdfjs-dist/web/pdf_viewer.css", () => ({}));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));
vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: {},
  getDocument: () => ({ promise: Promise.resolve({}), destroy: () => Promise.resolve() }),
}));
vi.mock("pdfjs-dist/web/pdf_viewer.mjs", () => {
  class EventBus {
    readonly listeners = new Map<string, Set<(event: unknown) => void>>();
    on(name: string, listener: (event: unknown) => void) {
      this.listeners.set(name, (this.listeners.get(name) ?? new Set()).add(listener));
    }
    off(name: string, listener: (event: unknown) => void) {
      this.listeners.get(name)?.delete(listener);
    }
    dispatch(name: string, event: unknown) {
      this.listeners.get(name)?.forEach((listener) => {
        listener(event);
      });
    }
  }
  class PDFViewer {
    currentScaleValue = "page-width";
    currentScale = 1;
    currentPageNumber = 1;
    pagesCount = 1;
    readonly container: { scrollTop: number };
    readonly eventBus: EventBus;
    constructor(options: { container: { scrollTop: number }; eventBus: EventBus }) {
      this.container = options.container;
      this.eventBus = options.eventBus;
      viewers.push({
        container: options.container,
        render: () => {
          this.eventBus.dispatch("pagerendered", { pageNumber: 1 });
        },
      });
    }
    setDocument(document: object | null) {
      if (document !== null) {
        queueMicrotask(() => {
          this.eventBus.dispatch("pagesinit", {});
        });
      }
    }
  }
  class PDFLinkService {
    setViewer() {
      return undefined;
    }
    setDocument() {
      return undefined;
    }
  }
  class PDFFindController {
    quiet = false;
  }
  return { EventBus, PDFViewer, PDFLinkService, PDFFindController };
});

const element = () => ({
  className: "",
  tabIndex: 0,
  scrollTop: 0,
  scrollLeft: 0,
  classList: { toggle: () => undefined },
  append: () => undefined,
  addEventListener: () => undefined,
  remove: () => undefined,
});

describe("PdfPreview.load", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    viewers.length = 0;
  });

  it("keeps a scroll made while the new PDF is still loading", async () => {
    vi.stubGlobal("document", { createElement: element, activeElement: null });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        readonly observe = () => undefined;
      },
    );
    const noop = () => undefined;
    const preview = new PdfPreview(element() as unknown as HTMLElement, noop, noop, noop);
    const [first, second] = viewers;
    preview.scroller.scrollTop = 100;

    const loading = preview.load(new Uint8Array());
    await new Promise((resolve) => setTimeout(resolve, 0));
    preview.scroller.scrollTop = 400;
    second?.render();
    first?.render();
    await loading;

    expect(preview.scroller.scrollTop).toBe(400);
  });
});
