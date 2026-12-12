const HOVER_REGION = { width: 90, height: 46 };
const POLL_INTERVAL_MS = 100;

interface Point {
  readonly x: number;
  readonly y: number;
}

export interface WindowWithButtons {
  getContentBounds(): Point;
  isFullScreen(): boolean;
  isDestroyed(): boolean;
  setWindowButtonVisibility(visible: boolean): void;
  once(event: "closed", listener: () => void): void;
}

function isInCorner(cursor: Point, corner: Point): boolean {
  const x = cursor.x - corner.x;
  const y = cursor.y - corner.y;
  return x >= 0 && x < HOVER_REGION.width && y >= 0 && y < HOVER_REGION.height;
}

export function revealWindowButtonsOnHover(
  window: WindowWithButtons,
  cursor: () => Point,
  onSpaceTaken: (taken: boolean) => void,
): void {
  let shown: boolean | null = null;
  let spaceTaken: boolean | null = null;
  const update = () => {
    if (window.isDestroyed()) {
      return;
    }
    const fullScreen = window.isFullScreen();
    const inCorner = isInCorner(cursor(), window.getContentBounds());
    const visible = fullScreen || inCorner;
    if (visible !== shown) {
      shown = visible;
      window.setWindowButtonVisibility(visible);
    }
    const taken = inCorner && !fullScreen;
    if (taken !== spaceTaken) {
      spaceTaken = taken;
      onSpaceTaken(taken);
    }
  };
  const timer = setInterval(update, POLL_INTERVAL_MS);
  window.once("closed", () => {
    clearInterval(timer);
  });
  update();
}
