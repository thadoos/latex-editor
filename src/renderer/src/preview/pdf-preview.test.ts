import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { PdfPreview } from "./pdf-preview";

const viewers: {
  readonly container: { scrollTop: number };
  readonly viewer: {
    currentScaleValue: string;
    increaseScale: Mock;
    decreaseScale: Mock;
    getPageView: Mock;
  };
  render: () => void;
}[] = [];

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
    pagesCount = 0;
    increaseScale = vi.fn();
    decreaseScale = vi.fn();
    getPageView = vi.fn(() => ({
      div: { isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0 }) },
    }));
    readonly container: { scrollTop: number };
    readonly eventBus: EventBus;
    constructor(options: { container: { scrollTop: number }; eventBus: EventBus }) {
      this.container = options.container;
      this.eventBus = options.eventBus;
      viewers.push({
        container: options.container,
        viewer: this,
        render: () => {
          this.eventBus.dispatch("pagerendered", { pageNumber: 1 });
        },
      });
    }
    setDocument(document: object | null) {
      if (document !== null) {
        this.pagesCount = 1;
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
  clientWidth: 800,
  clientHeight: 600,
  getBoundingClientRect: () => ({ left: 0, top: 0 }),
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

describe("PdfPreview.zoom", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    viewers.length = 0;
  });

  const create = () => {
    vi.stubGlobal("document", { createElement: element, activeElement: null });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        readonly observe = () => undefined;
      },
    );
    const noop = () => undefined;
    return new PdfPreview(element() as unknown as HTMLElement, noop, noop, noop);
  };

  const calls = (spy: "increaseScale" | "decreaseScale") =>
    viewers.map(({ viewer }) => viewer[spy].mock.calls.length);

  it("zooms the front viewer and resets to fit width", async () => {
    const preview = create();
    const loading = preview.load(new Uint8Array());
    await new Promise((resolve) => setTimeout(resolve, 0));
    viewers.forEach(({ render }) => {
      render();
    });
    await loading;
    const front = viewers[1]?.viewer;

    preview.zoom("in");
    preview.zoom("out");
    if (front !== undefined) {
      front.currentScaleValue = "2";
    }
    preview.zoom("reset");

    expect(calls("increaseScale")).toEqual([0, 1]);
    expect(calls("decreaseScale")).toEqual([0, 1]);
    expect(front?.currentScaleValue).toBe("page-width");
  });

  it("keeps the middle of the view in place", async () => {
    const preview = create();
    const loading = preview.load(new Uint8Array());
    await new Promise((resolve) => setTimeout(resolve, 0));
    viewers.forEach(({ render }) => {
      render();
    });
    await loading;
    const front = viewers[1]?.viewer;
    const scroller = preview.scroller;
    let scale = 1;
    front?.getPageView.mockReturnValue({
      div: {
        isConnected: true,
        getBoundingClientRect: () => ({
          left: -scroller.scrollLeft,
          top: -scroller.scrollTop,
          width: 800 * scale,
          height: 1000 * scale,
        }),
      },
    });
    front?.increaseScale.mockImplementation(() => {
      scale *= 2;
    });
    front?.decreaseScale.mockImplementation(() => {
      scale /= 2;
    });
    scroller.scrollTop = 100;

    preview.zoom("in");
    expect([scroller.scrollLeft, scroller.scrollTop]).toEqual([400, 500]);

    preview.zoom("out");
    expect([scroller.scrollLeft, scroller.scrollTop]).toEqual([0, 100]);
  });

  const loadFront = async () => {
    const preview = create();
    const loading = preview.load(new Uint8Array());
    await new Promise((resolve) => setTimeout(resolve, 0));
    viewers.forEach(({ render }) => {
      render();
    });
    await loading;
    return { preview, front: viewers[1]?.viewer };
  };

  it("sets an explicit scale and leaves fit width", async () => {
    const { preview, front } = await loadFront();

    preview.setScale(150);

    expect(front?.currentScaleValue).toBe("1.5");
  });

  it("clamps an explicit scale to the zoom range", async () => {
    const { preview, front } = await loadFront();

    preview.setScale(99999);
    expect(front?.currentScaleValue).toBe("8");

    preview.setScale(1);
    expect(front?.currentScaleValue).toBe("0.25");
  });

  it("derives the fit width scale without changing the zoom", async () => {
    const { preview, front } = await loadFront();
    front?.getPageView.mockReturnValue({
      div: { isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0 }) },
      width: 1520,
      scale: 2,
    });

    expect(preview.fitWidthScale()).toBe(1);
    expect(front?.currentScaleValue).toBe("page-width");
  });

  it("has no fit width scale before a page view is measured", async () => {
    const { preview } = await loadFront();

    expect(preview.fitWidthScale()).toBeNull();
  });

  it("does nothing without a document", () => {
    const preview = create();

    preview.zoom("in");
    preview.zoom("out");
    preview.setScale(150);

    expect(viewers[0]?.viewer.currentScaleValue).toBe("page-width");
    expect(calls("increaseScale")).toEqual([0, 0]);
    expect(calls("decreaseScale")).toEqual([0, 0]);
  });
});
