import { useEffect, useRef, type ReactNode } from "react";

interface PopupRowProps {
  readonly selected: boolean;
  readonly onHover: () => void;
  readonly onChoose: () => void;
  readonly children: ReactNode;
}

export function PopupRow({ selected, onHover, onChoose, children }: PopupRowProps) {
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (selected) {
      ref.current?.scrollIntoView({ block: "nearest" });
    }
  }, [selected]);

  return (
    <button
      ref={ref}
      type="button"
      role="option"
      aria-selected={selected}
      tabIndex={-1}
      className={`search-row ${selected ? "search-row--selected" : ""}`}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onPointerMove={onHover}
      onClick={onChoose}
      onContextMenu={(event) => {
        if (event.ctrlKey) {
          event.preventDefault();
          onChoose();
        }
      }}
    >
      {children}
    </button>
  );
}
