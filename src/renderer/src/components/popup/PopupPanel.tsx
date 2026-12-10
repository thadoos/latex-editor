import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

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
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (inputRef.current ?? panelRef.current)?.focus();
  }, []);

  return (
    <div
      className="search-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          event.preventDefault();
          onDismiss();
        }
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="search-panel"
        role="dialog"
        aria-modal="true"
        aria-label={label}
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
      </div>
    </div>
  );
}
