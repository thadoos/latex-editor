import { useEffect, useRef, type KeyboardEvent, type MouseEvent, type RefObject } from "react";
import { modalStack } from "./modal-stack";
import { FOCUSABLE_SELECTOR, tabTrapTarget } from "./tab-trap";

interface UseModalOptions {
  readonly onClose: (() => void) | null;
  readonly initialFocusRef?: RefObject<HTMLElement | null> | undefined;
}

interface ModalBinding {
  readonly panelRef: RefObject<HTMLDivElement | null>;
  readonly onBackdropMouseDown: (event: MouseEvent<HTMLElement>) => void;
  readonly onPanelKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

export function useModal({ onClose, initialFocusRef }: UseModalOptions): ModalBinding {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const id = Symbol("modal");
    const previous = document.activeElement;
    modalStack.push(id);
    (initialFocusRef?.current ?? panelRef.current)?.focus();
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        event.isComposing ||
        !modalStack.isTop(id)
      ) {
        return;
      }
      const close = closeRef.current;
      if (close !== null) {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      modalStack.remove(id);
      if (previous instanceof HTMLElement && previous.isConnected) {
        previous.focus();
      }
    };
  }, [initialFocusRef]);

  const onBackdropMouseDown = (event: MouseEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) {
      return;
    }
    event.preventDefault();
    closeRef.current?.();
  };

  const onPanelKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Tab" || event.defaultPrevented || event.nativeEvent.isComposing) {
      return;
    }
    const panel = event.currentTarget;
    const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
    if (items.length === 0) {
      event.preventDefault();
      panel.focus();
      return;
    }
    const target = tabTrapTarget(
      items.length,
      items.findIndex((item) => item === document.activeElement),
      event.shiftKey,
    );
    if (target !== null) {
      event.preventDefault();
      items[target]?.focus();
    }
  };

  return { panelRef, onBackdropMouseDown, onPanelKeyDown };
}
