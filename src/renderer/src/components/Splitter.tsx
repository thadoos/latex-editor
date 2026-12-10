import { useRef, type KeyboardEvent, type PointerEvent } from "react";

interface SplitterProps {
  readonly label: string;
  readonly onMove: (clientX: number) => void;
  readonly onStep: (direction: -1 | 1) => void;
  readonly onReset?: () => void;
}

export function Splitter({ label, onMove, onStep, onReset }: SplitterProps) {
  const dragging = useRef(false);

  return (
    <div
      className="splitter"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      tabIndex={0}
      onDoubleClick={onReset}
      onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
        dragging.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        document.body.classList.add("is-resizing");
      }}
      onPointerMove={(event) => {
        if (dragging.current) {
          onMove(event.clientX);
        }
      }}
      onPointerUp={(event) => {
        dragging.current = false;
        event.currentTarget.releasePointerCapture(event.pointerId);
        document.body.classList.remove("is-resizing");
      }}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          onStep(event.key === "ArrowLeft" ? -1 : 1);
        }
      }}
    />
  );
}
