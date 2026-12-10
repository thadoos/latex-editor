import type { ZoomAction } from "../../../shared/zoom";

export type PaneKind = "editor" | "pdf-tab" | "preview";

export interface PaneTarget {
  readonly kind: PaneKind;
  readonly element: HTMLElement;
  readonly open: () => void;
  readonly next: () => void;
  readonly previous: () => void;
  readonly zoom: (action: ZoomAction) => void;
}

const FALLBACK_ORDER: readonly PaneKind[] = ["editor", "pdf-tab", "preview"];
const ACTIVATING_EVENTS = ["pointerdown", "focusin"] as const;

export class PaneRegistry {
  readonly #targets = new Set<PaneTarget>();
  #last: PaneTarget | null = null;

  register(target: PaneTarget): () => void {
    const activate = () => {
      this.#last = target;
    };
    this.#targets.add(target);
    for (const type of ACTIVATING_EVENTS) {
      target.element.addEventListener(type, activate, true);
    }
    return () => {
      for (const type of ACTIVATING_EVENTS) {
        target.element.removeEventListener(type, activate, true);
      }
      this.#targets.delete(target);
      if (this.#last === target) {
        this.#last = null;
      }
    };
  }

  current(): PaneTarget | null {
    const visible = Array.from(this.#targets).filter((target) => target.element.checkVisibility());
    if (this.#last !== null && visible.includes(this.#last)) {
      return this.#last;
    }
    const rank = (target: PaneTarget) => FALLBACK_ORDER.indexOf(target.kind);
    return visible.sort((a, b) => rank(a) - rank(b))[0] ?? null;
  }
}

export const paneRegistry = new PaneRegistry();
