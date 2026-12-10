export type FindKind = "editor" | "pdf-tab" | "preview";

export interface FindTarget {
  readonly kind: FindKind;
  readonly element: HTMLElement;
  readonly open: () => void;
  readonly next: () => void;
  readonly previous: () => void;
}

const FALLBACK_ORDER: readonly FindKind[] = ["editor", "pdf-tab", "preview"];
const ACTIVATING_EVENTS = ["pointerdown", "focusin"] as const;

export class FindRegistry {
  readonly #targets = new Set<FindTarget>();
  #last: FindTarget | null = null;

  register(target: FindTarget): () => void {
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

  current(): FindTarget | null {
    const visible = Array.from(this.#targets).filter((target) => target.element.checkVisibility());
    if (this.#last !== null && visible.includes(this.#last)) {
      return this.#last;
    }
    const rank = (target: FindTarget) => FALLBACK_ORDER.indexOf(target.kind);
    return visible.sort((a, b) => rank(a) - rank(b))[0] ?? null;
  }
}

export const findRegistry = new FindRegistry();
