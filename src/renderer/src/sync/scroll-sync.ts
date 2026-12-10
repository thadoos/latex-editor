import { buildKnots, interpolate, type Knot } from "./sync-map";

export type SyncSide = "editor" | "preview";

export interface ScrollBox {
  scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
}

export interface SyncSurfaces {
  readonly box: (side: SyncSide) => ScrollBox | null;
  readonly points: () => { readonly points: readonly Knot[]; readonly pinEnds: boolean } | null;
}

export const QUIET_MS = 150;

const TOLERANCE_PX = 1;

function maxScroll(box: ScrollBox): number {
  return Math.max(0, box.scrollHeight - box.clientHeight);
}

export class ScrollSync {
  readonly #quietUntil: Record<SyncSide, number> = { editor: 0, preview: 0 };
  #leader: SyncSide = "editor";
  #pending = false;
  #destroyed = false;

  constructor(
    private readonly surfaces: SyncSurfaces,
    private readonly nextFrame: (run: () => void) => void,
    private readonly now: () => number,
  ) {}

  scrolled(side: SyncSide): void {
    if (this.#isQuiet(side)) {
      return;
    }
    this.#leader = side;
    if (this.#pending) {
      return;
    }
    this.#pending = true;
    this.nextFrame(() => {
      this.#pending = false;
      const leader = this.#leader;
      if (this.#isQuiet(leader) || !this.#follow(leader)) {
        return;
      }
      this.nextFrame(() => {
        if (!this.#isQuiet(leader)) {
          this.#follow(leader);
        }
      });
    });
  }

  quiet(side: SyncSide): void {
    this.#quietUntil[side] = this.now() + QUIET_MS;
  }

  jump(): void {
    this.nextFrame(() => {
      this.nextFrame(() => {
        if (this.#follow("editor")) {
          this.nextFrame(() => {
            this.#follow("editor");
          });
        }
      });
    });
  }

  destroy(): void {
    this.#destroyed = true;
  }

  #isQuiet(side: SyncSide): boolean {
    return this.now() < this.#quietUntil[side];
  }

  #follow(leader: SyncSide): boolean {
    if (this.#destroyed) {
      return false;
    }
    const follower = leader === "editor" ? "preview" : "editor";
    const source = this.surfaces.box(leader);
    const target = this.surfaces.box(follower);
    const anchored = this.surfaces.points();
    if (source === null || target === null || anchored === null || anchored.points.length === 0) {
      return false;
    }
    const range = (box: ScrollBox) => ({ viewport: box.clientHeight, max: maxScroll(box) });
    const editor = leader === "editor" ? source : target;
    const preview = leader === "editor" ? target : source;
    const knots = buildKnots(anchored.points, range(editor), range(preview), anchored.pinEnds);
    const mapped = interpolate(knots, source.scrollTop, leader === "editor" ? 0 : 1);
    if (mapped === null) {
      return false;
    }
    const position = Math.min(Math.max(mapped, 0), maxScroll(target));
    if (Math.abs(target.scrollTop - position) <= TOLERANCE_PX) {
      return false;
    }
    this.quiet(follower);
    target.scrollTop = position;
    return true;
  }
}
