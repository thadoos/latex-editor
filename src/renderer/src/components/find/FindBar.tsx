import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { FindCount } from "../../find/find-count";

export interface FindToggle {
  readonly label: string;
  readonly title: string;
  readonly active: boolean;
  readonly onToggle: () => void;
}

export interface FindReplace {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onReplace: () => void;
  readonly onReplaceAll: () => void;
}

interface FindBarProps {
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
  readonly toggles: readonly FindToggle[];
  readonly count: FindCount;
  readonly focusRequest: number;
  readonly onNext: () => void;
  readonly onPrevious: () => void;
  readonly onClose: () => void;
  readonly replace?: FindReplace;
}

function countLabel(query: string, { current, total, capped }: FindCount): string {
  if (query === "") {
    return "";
  }
  if (total === 0) {
    return "No results";
  }
  return `${current === 0 ? "-" : String(current)}/${String(total)}${capped ? "+" : ""}`;
}

export function FindBar({
  query,
  onQueryChange,
  toggles,
  count,
  focusRequest,
  onNext,
  onPrevious,
  onClose,
  replace,
}: FindBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [replacing, setReplacing] = useState(false);

  useEffect(() => {
    if (focusRequest > 0) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [focusRequest]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "g") {
      event.preventDefault();
      (event.shiftKey ? onPrevious : onNext)();
    }
  };

  return (
    <div className="find-bar" role="search" onKeyDown={onKeyDown}>
      {replace !== undefined && (
        <button
          type="button"
          className={`find-bar__button find-bar__chevron ${replacing ? "find-bar__chevron--open" : ""}`}
          aria-label="Toggle replace"
          aria-expanded={replacing}
          onClick={() => {
            setReplacing(!replacing);
          }}
        >
          ›
        </button>
      )}
      <div className="find-bar__rows">
        <div className="find-bar__row">
          <input
            ref={inputRef}
            className="find-bar__input"
            main-field="true"
            placeholder="Find"
            aria-label="Find"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              onQueryChange(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                (event.shiftKey ? onPrevious : onNext)();
              }
            }}
          />
          {toggles.map((toggle) => (
            <button
              key={toggle.title}
              type="button"
              className={`find-bar__button ${toggle.active ? "find-bar__button--active" : ""}`}
              title={toggle.title}
              aria-label={toggle.title}
              aria-pressed={toggle.active}
              onClick={toggle.onToggle}
            >
              {toggle.label}
            </button>
          ))}
          <span className="find-bar__count" aria-live="polite">
            {countLabel(query, count)}
          </span>
          <button
            type="button"
            className="find-bar__button"
            aria-label="Previous match"
            disabled={count.total === 0}
            onClick={onPrevious}
          >
            ↑
          </button>
          <button
            type="button"
            className="find-bar__button"
            aria-label="Next match"
            disabled={count.total === 0}
            onClick={onNext}
          >
            ↓
          </button>
          <button type="button" className="find-bar__button" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
        {replace !== undefined && replacing && (
          <div className="find-bar__row">
            <input
              className="find-bar__input"
              placeholder="Replace"
              aria-label="Replace"
              spellCheck={false}
              value={replace.value}
              onChange={(event) => {
                replace.onChange(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  replace.onReplace();
                }
              }}
            />
            <button type="button" className="text-button" onClick={replace.onReplace}>
              Replace
            </button>
            <button type="button" className="text-button" onClick={replace.onReplaceAll}>
              All
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
