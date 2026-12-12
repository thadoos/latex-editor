import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { Modal } from "../Modal";

interface PopupInput {
  readonly label: string;
  readonly placeholder: string;
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
}

interface PopupPanelProps {
  readonly label: string;
  readonly closeLabel: string;
  readonly input?: PopupInput;
  readonly scope?: string | null;
  readonly divided?: boolean;
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly onDismiss: () => void;
  readonly children: ReactNode;
  readonly footer: ReactNode;
}

export function PopupPanel({
  label,
  closeLabel,
  input,
  scope = null,
  divided = false,
  onKeyDown,
  onDismiss,
  children,
  footer,
}: PopupPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <Modal
      placement="top"
      panelClassName="search-panel"
      label={label}
      onClose={onDismiss}
      initialFocusRef={inputRef}
      onKeyDown={onKeyDown}
    >
      <div className={`search-panel__header ${divided ? "search-panel__header--divided" : ""}`}>
        {scope !== null && <span className="search-panel__scope">{scope}</span>}
        {input === undefined ? (
          <h2 className="search-panel__title">{label}</h2>
        ) : (
          <input
            ref={inputRef}
            className="search-panel__input"
            placeholder={input.placeholder}
            aria-label={input.label}
            spellCheck={false}
            value={input.query}
            onChange={(event) => {
              input.onQueryChange(event.target.value);
            }}
          />
        )}
        <button
          type="button"
          className="icon-button"
          aria-label={closeLabel}
          tabIndex={-1}
          onClick={onDismiss}
          onContextMenu={(event) => {
            if (event.ctrlKey) {
              event.preventDefault();
              onDismiss();
            }
          }}
        >
          ✕
        </button>
      </div>
      {children}
      <div className="search-panel__footer">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> Move
        </span>
        {footer}
      </div>
    </Modal>
  );
}
