import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { createPortal } from "react-dom";
import { useModal } from "./use-modal";

export type ModalPlacement = "center" | "soft" | "top";

const OVERLAY_CLASS: Record<ModalPlacement, string> = {
  center: "overlay",
  soft: "overlay overlay--soft",
  top: "overlay overlay--top",
};

interface ModalProps {
  readonly placement: ModalPlacement;
  readonly panelClassName: string;
  readonly label?: string;
  readonly labelledBy?: string;
  readonly onClose: (() => void) | null;
  readonly initialFocusRef?: RefObject<HTMLElement | null> | undefined;
  readonly onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
  readonly children: ReactNode;
}

export function Modal({
  placement,
  panelClassName,
  label,
  labelledBy,
  onClose,
  initialFocusRef,
  onKeyDown,
  children,
}: ModalProps) {
  const { panelRef, onBackdropMouseDown, onPanelKeyDown } = useModal({ onClose, initialFocusRef });

  return createPortal(
    <div className={OVERLAY_CLASS[placement]} onMouseDown={onBackdropMouseDown}>
      <div
        ref={panelRef}
        className={panelClassName}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-labelledby={labelledBy}
        tabIndex={-1}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          onPanelKeyDown(event);
        }}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
