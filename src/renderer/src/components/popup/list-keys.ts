import type { KeyboardEvent } from "react";

interface ListKeyHandlers {
  readonly count: number;
  readonly active: number;
  readonly onMove: (index: number) => void;
  readonly onChoose: (index: number) => void;
  readonly onEscape: () => void;
  readonly onTab?: (backwards: boolean) => void;
}

function stepFor(event: KeyboardEvent): number {
  const control = event.ctrlKey && !event.metaKey && !event.altKey;
  if (event.key === "ArrowDown" || (control && event.code === "KeyN")) {
    return 1;
  }
  return event.key === "ArrowUp" || (control && event.code === "KeyP") ? -1 : 0;
}

export function handleListKey(event: KeyboardEvent, handlers: ListKeyHandlers): void {
  const { count, active, onMove, onChoose, onEscape, onTab } = handlers;
  if (event.nativeEvent.isComposing) {
    return;
  }
  const step = stepFor(event);
  if (step !== 0) {
    event.preventDefault();
    if (count > 0) {
      onMove((active + step + count) % count);
    }
  } else if (event.key === "Escape") {
    event.preventDefault();
    onEscape();
  } else if (event.key === "Enter") {
    event.preventDefault();
    onChoose(active);
  } else if (event.key === "Tab" && onTab !== undefined) {
    event.preventDefault();
    onTab(event.shiftKey);
  }
}
