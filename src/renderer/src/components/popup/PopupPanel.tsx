import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

interface PopupPanelProps {
  readonly label: string;
  readonly inputLabel: string;
  readonly closeLabel: string;
  readonly placeholder: string;
  readonly query: string;
  readonly scope?: string | null;
  readonly divided?: boolean;
  readonly onQueryChange: (query: string) => void;
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly onDismiss: () => void;
  readonly children: ReactNode;
  readonly footer: ReactNode;
}

export function PopupPanel({
  label,
  inputLabel,
  closeLabel,
  placeholder,
  query,
  scope = null,
  divided = false,
  onQueryChange,
  onKeyDown,
  onDismiss,
  children,
  footer,
}: PopupPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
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
        className="search-panel"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onKeyDown={onKeyDown}
      >
        <div className={`search-panel__header ${divided ? "search-panel__header--divided" : ""}`}>
          {scope !== null && <span className="search-panel__scope">{scope}</span>}
          <input
            ref={inputRef}
            className="search-panel__input"
            placeholder={placeholder}
            aria-label={inputLabel}
            spellCheck={false}
            value={query}
            onChange={(event) => {
              onQueryChange(event.target.value);
            }}
          />
          <button
            type="button"
            className="icon-button"
            aria-label={closeLabel}
            tabIndex={-1}
            onClick={onDismiss}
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
