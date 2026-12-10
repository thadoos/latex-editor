import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentLoadingTask,
  type PDFDocumentProxy,
} from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { EventBus, PDFLinkService, PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import "pdfjs-dist/web/pdf_viewer.css";
import type { SyncTexBox } from "../../../shared/api";

GlobalWorkerOptions.workerSrc = workerUrl;

export interface PreviewViewState {
  readonly pageNumber: number;
  readonly pagesCount: number;
  readonly scale: number;
  readonly fitWidth: boolean;
}

export const EMPTY_VIEW: PreviewViewState = {
  pageNumber: 0,
  pagesCount: 0,
  scale: 1,
  fitWidth: true,
};

interface Layer {
  readonly container: HTMLDivElement;
  readonly eventBus: EventBus;
  readonly linkService: PDFLinkService;
  readonly viewer: PDFViewer;
  loaded: LoadedDocument | null;
}

interface PageViewLike {
  readonly div: HTMLDivElement;
  readonly viewport: {
    readonly viewBox: readonly [number, number, number, number];
    convertToPdfPoint(x: number, y: number): [number, number];
  };
}

interface ZoomAnchor {
  readonly page: HTMLElement;
  readonly clientX: number;
  readonly clientY: number;
  readonly fractionX: number;
  readonly fractionY: number;
}

interface LoadedDocument {
  readonly task: PDFDocumentLoadingTask;
  readonly proxy: PDFDocumentProxy;
}

const FIT_WIDTH = "page-width";
const SWAP_TIMEOUT_MS = 1500;
const RELATIVE_SCALE_VALUES = new Set([FIT_WIDTH, "page-fit", "auto"]);
const HIGHLIGHT_MS = 1600;
const PINCH_SCALE_RANGE = [0.25, 8] as const;
const PINCH_SENSITIVITY = 0.01;
const PINCH_IDLE_MS = 250;
const PINCH_DRAWING_DELAY_MS = 400;
const LINE_HEIGHT_PX = 16;

export type InverseSearchHandler = (page: number, x: number, y: number) => void;

function createLayer(host: HTMLElement): Layer {
  const container = document.createElement("div");
  container.className = "pdf-layer";
  const viewerElement = document.createElement("div");
  viewerElement.className = "pdfViewer";
  container.append(viewerElement);
  host.append(container);
  const eventBus = new EventBus();
  const linkService = new PDFLinkService({ eventBus });
  const viewer = new PDFViewer({ container, viewer: viewerElement, eventBus, linkService });
  linkService.setViewer(viewer);
  return { container, eventBus, linkService, viewer, loaded: null };
}

function waitForEvent(eventBus: EventBus, name: string, predicate: (event: unknown) => boolean) {
  return new Promise<void>((resolve) => {
    const listener = (event: unknown) => {
      if (predicate(event)) {
        eventBus.off(name, listener);
        resolve();
      }
    };
    eventBus.on(name, listener);
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class PdfPreview {
  readonly #layers: readonly [Layer, Layer];
  readonly #resizeObserver: ResizeObserver;
  #frontIndex: 0 | 1 = 0;
  #loadToken = 0;
  #pinchScale: number | null = null;
  #pinchLastEvent = 0;

  constructor(
    host: HTMLElement,
    private readonly onViewChange: (state: PreviewViewState) => void,
    private readonly onInverseSearch: InverseSearchHandler,
  ) {
    this.#layers = [createLayer(host), createLayer(host)];
    for (const layer of this.#layers) {
      layer.container.addEventListener("click", (event) => {
        if ((event.metaKey || event.ctrlKey) && layer === this.#front) {
          event.preventDefault();
          this.#inverseSearch(layer, event);
        }
      });
      layer.container.addEventListener(
        "wheel",
        (event) => {
          if (event.ctrlKey && layer === this.#front) {
            event.preventDefault();
            this.#pinch(layer, event);
          }
        },
        { passive: false },
      );
      layer.container.addEventListener("dblclick", (event) => {
        if (layer === this.#front) {
          this.#inverseSearch(layer, event);
        }
      });
      const report = () => {
        if (layer === this.#front) {
          this.#reportView();
        }
      };
      layer.eventBus.on("pagechanging", report);
      layer.eventBus.on("scalechanging", report);
      layer.eventBus.on("pagesloaded", report);
    }
    this.#showFront();
    this.#resizeObserver = new ResizeObserver(() => {
      for (const layer of this.#layers) {
        const scaleValue = layer.viewer.currentScaleValue;
        if (layer.loaded !== null && RELATIVE_SCALE_VALUES.has(scaleValue)) {
          layer.viewer.currentScaleValue = scaleValue;
        }
      }
    });
    this.#resizeObserver.observe(host);
  }

  get #front(): Layer {
    return this.#layers[this.#frontIndex];
  }

  get #back(): Layer {
    return this.#layers[this.#frontIndex === 0 ? 1 : 0];
  }

  async load(data: Uint8Array): Promise<void> {
    const token = ++this.#loadToken;
    const task = getDocument({ data });
    const loaded: LoadedDocument = { task, proxy: await task.promise };
    if (token !== this.#loadToken) {
      void task.destroy();
      return;
    }
    const front = this.#front;
    const back = this.#back;
    const previous = {
      scaleValue: front.loaded === null ? FIT_WIDTH : front.viewer.currentScaleValue,
      scrollTop: front.container.scrollTop,
      scrollLeft: front.container.scrollLeft,
    };

    const pagesInit = waitForEvent(back.eventBus, "pagesinit", () => true);
    this.#replaceDocument(back, loaded);
    await pagesInit;
    if (token !== this.#loadToken) {
      return;
    }

    back.viewer.currentScaleValue = previous.scaleValue;
    back.container.scrollTop = previous.scrollTop;
    back.container.scrollLeft = previous.scrollLeft;
    const visiblePage = back.viewer.currentPageNumber;
    await Promise.race([
      waitForEvent(
        back.eventBus,
        "pagerendered",
        (event) => (event as { pageNumber?: number }).pageNumber === visiblePage,
      ),
      delay(SWAP_TIMEOUT_MS),
    ]);
    if (token !== this.#loadToken) {
      return;
    }

    this.#frontIndex = this.#frontIndex === 0 ? 1 : 0;
    this.#showFront();
    this.#replaceDocument(front, null);
    this.#reportView();
  }

  zoomIn(): void {
    this.#front.viewer.increaseScale();
  }

  zoomOut(): void {
    this.#front.viewer.decreaseScale();
  }

  fitWidth(): void {
    this.#front.viewer.currentScaleValue = FIT_WIDTH;
  }

  goToPage(pageNumber: number): void {
    const { viewer } = this.#front;
    if (pageNumber >= 1 && pageNumber <= viewer.pagesCount) {
      viewer.currentPageNumber = pageNumber;
    }
  }

  highlight(boxes: readonly SyncTexBox[]): void {
    const layer = this.#front;
    const first = boxes[0];
    if (first === undefined || layer.loaded === null) {
      return;
    }
    const pageView = layer.viewer.getPageView(first.page - 1) as PageViewLike | undefined;
    if (pageView === undefined) {
      return;
    }
    const [x0, y0, x1, y1] = pageView.viewport.viewBox;
    const pageWidth = x1 - x0;
    const pageHeight = y1 - y0;
    layer.viewer.scrollPageIntoView({
      pageNumber: first.page,
      destArray: [null, { name: "XYZ" }, x0, y1 - first.y, null],
    });
    layer.container.scrollTop = Math.max(
      0,
      layer.container.scrollTop - layer.container.clientHeight / 3,
    );

    requestAnimationFrame(() => {
      for (const box of boxes) {
        const marker = document.createElement("div");
        marker.className = "synctex-highlight";
        marker.style.left = `${String((box.x / pageWidth) * 100)}%`;
        marker.style.top = `${String((box.y / pageHeight) * 100)}%`;
        marker.style.width = `${String((box.width / pageWidth) * 100)}%`;
        marker.style.height = `${String((Math.max(box.height, 8) / pageHeight) * 100)}%`;
        pageView.div.append(marker);
        setTimeout(() => {
          marker.remove();
        }, HIGHLIGHT_MS);
      }
    });
  }

  destroy(): void {
    this.#loadToken++;
    this.#resizeObserver.disconnect();
    for (const layer of this.#layers) {
      this.#replaceDocument(layer, null);
      layer.container.remove();
    }
  }

  #replaceDocument(layer: Layer, loaded: LoadedDocument | null): void {
    const old = layer.loaded;
    layer.loaded = loaded;
    layer.viewer.setDocument(loaded?.proxy ?? null);
    layer.linkService.setDocument(loaded?.proxy ?? null);
    if (old !== null) {
      void old.task.destroy();
    }
  }

  #pinch(layer: Layer, event: WheelEvent): void {
    if (layer.loaded === null) {
      return;
    }
    const now = performance.now();
    if (this.#pinchScale === null || now - this.#pinchLastEvent > PINCH_IDLE_MS) {
      this.#pinchScale = layer.viewer.currentScale;
    }
    this.#pinchLastEvent = now;
    const deltaY =
      event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * LINE_HEIGHT_PX : event.deltaY;
    const [min, max] = PINCH_SCALE_RANGE;
    this.#pinchScale = Math.min(
      Math.max(this.#pinchScale * Math.exp(-deltaY * PINCH_SENSITIVITY), min),
      max,
    );
    const scaleFactor = this.#pinchScale / layer.viewer.currentScale;
    if (Math.abs(scaleFactor - 1) < 0.005) {
      return;
    }
    const anchor = this.#anchorAt(layer, event.clientX, event.clientY);
    layer.viewer.updateScale({ scaleFactor, drawingDelay: PINCH_DRAWING_DELAY_MS });
    this.#restoreAnchor(layer, anchor);
  }

  #anchorAt(layer: Layer, clientX: number, clientY: number): ZoomAnchor | null {
    const target = document.elementFromPoint(clientX, clientY);
    const page = target?.closest<HTMLElement>(".page") ?? null;
    if (page === null || !layer.container.contains(page)) {
      return null;
    }
    const rect = page.getBoundingClientRect();
    return {
      page,
      clientX,
      clientY,
      fractionX: (clientX - rect.left) / rect.width,
      fractionY: (clientY - rect.top) / rect.height,
    };
  }

  #restoreAnchor(layer: Layer, anchor: ZoomAnchor | null): void {
    if (!anchor?.page.isConnected) {
      return;
    }
    const rect = anchor.page.getBoundingClientRect();
    layer.container.scrollLeft += rect.left + anchor.fractionX * rect.width - anchor.clientX;
    layer.container.scrollTop += rect.top + anchor.fractionY * rect.height - anchor.clientY;
  }

  #showFront(): void {
    for (const layer of this.#layers) {
      layer.container.classList.toggle("pdf-layer--front", layer === this.#front);
    }
  }

  #inverseSearch(layer: Layer, event: MouseEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    const pageElement = target?.closest<HTMLElement>(".page") ?? null;
    const pageNumber = Number(pageElement?.dataset.pageNumber);
    if (pageElement === null || !Number.isInteger(pageNumber)) {
      return;
    }
    const pageView = layer.viewer.getPageView(pageNumber - 1) as PageViewLike | undefined;
    if (pageView === undefined) {
      return;
    }
    const rect = pageElement.getBoundingClientRect();
    const [pdfX, pdfY] = pageView.viewport.convertToPdfPoint(
      event.clientX - rect.left - pageElement.clientLeft,
      event.clientY - rect.top - pageElement.clientTop,
    );
    const [x0, , , y1] = pageView.viewport.viewBox;
    this.onInverseSearch(pageNumber, pdfX - x0, y1 - pdfY);
  }

  #reportView(): void {
    const { viewer, loaded } = this.#front;
    this.onViewChange({
      pageNumber: loaded === null ? 0 : viewer.currentPageNumber,
      pagesCount: loaded === null ? 0 : viewer.pagesCount,
      scale: loaded === null ? 1 : viewer.currentScale,
      fitWidth: viewer.currentScaleValue === FIT_WIDTH,
    });
  }
}
