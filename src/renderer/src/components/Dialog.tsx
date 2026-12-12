import type { ReactNode } from "react";
import { Modal } from "./Modal";

interface DialogProps {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly footer: ReactNode;
  readonly wide?: boolean;
}

export function Dialog({ title, onClose, children, footer, wide = false }: DialogProps) {
  return (
    <Modal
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
