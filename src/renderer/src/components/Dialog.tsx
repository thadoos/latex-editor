import type { ReactNode, RefObject } from "react";
import { Modal } from "./Modal";

interface DialogProps {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly footer: ReactNode;
  readonly wide?: boolean;
  readonly initialFocusRef?: RefObject<HTMLElement | null>;
}

export function Dialog({
  title,
  onClose,
  children,
  footer,
  wide = false,
  initialFocusRef,
}: DialogProps) {
  return (
    <Modal
      initialFocusRef={initialFocusRef}
      placement="center"
      panelClassName={`dialog ${wide ? "dialog--wide" : ""}`}
      label={title}
      onClose={onClose}
    >
      <h1>{title}</h1>
      <div className="dialog__body">{children}</div>
      <div className="dialog__actions">{footer}</div>
    </Modal>
  );
}
