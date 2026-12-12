import { useRef, useState, type KeyboardEvent } from "react";
import { parseZoomPercent, ZOOM_PRESET_PERCENTS } from "../preview/zoom-percent";
import { FloatingMenu } from "./git/FloatingMenu";
import { GitIcon } from "./git/GitIcons";

interface ZoomInputProps {
  readonly scale: number;
  readonly fitWidth: boolean;
  readonly disabled: boolean;
  readonly getFitWidthScale: () => number | null;
  readonly onSelectPercent: (percent: number) => void;
  readonly onSelectFitWidth: () => void;
}

interface ZoomChoice {
  readonly id: string;
  readonly label: string;
  readonly active: boolean;
  readonly select: () => void;
}

export function ZoomInput({
  scale,
  fitWidth,
  disabled,
  getFitWidthScale,
  onSelectPercent,
  onSelectFitWidth,
}: ZoomInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [fitScale, setFitScale] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState<number | null>(null);
  const percent = Math.round(scale * 100);
  const fitPercent = fitWidth ? percent : fitScale === null ? null : Math.round(fitScale * 100);

  const choices: readonly ZoomChoice[] = [
    {
      id: "fit",
      label: fitPercent === null ? "Fit width" : `Fit width (${String(fitPercent)}%)`,
      active: fitWidth,
      select: onSelectFitWidth,
    },
    ...ZOOM_PRESET_PERCENTS.map((preset) => ({
      id: String(preset),
      label: `${String(preset)}%`,
      active: !fitWidth && preset === percent,
      select: () => {
        onSelectPercent(preset);
      },
    })),
  ];

  const updateDraft = (next: string | null) => {
    draftRef.current = next;
    setDraft(next);
  };

  const openMenu = () => {
    if (open) return;
    setFitScale(getFitWidthScale());
    setHighlight(null);
    setOpen(true);
  };

  const closeMenu = () => {
    setOpen(false);
    setHighlight(null);
  };

  const commitDraft = () => {
    const parsed = draftRef.current === null ? null : parseZoomPercent(draftRef.current);
    updateDraft(null);
    if (parsed !== null) onSelectPercent(parsed);
  };

  const choose = (choice: ZoomChoice) => {
    updateDraft(null);
    choice.select();
    closeMenu();
    inputRef.current?.blur();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      updateDraft(null);
      closeMenu();
      event.currentTarget.blur();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const picked = highlight === null ? undefined : choices[highlight];
      if (picked !== undefined) {
        choose(picked);
      } else {
        event.currentTarget.blur();
      }
      return;
    }
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    openMenu();
    const start = highlight ?? (step === 1 ? -1 : 0);
    setHighlight((start + step + choices.length) % choices.length);
  };

  const highlightedId = highlight === null ? undefined : `zoom-choice-${String(highlight)}`;

  return (
    <>
      <input
        ref={inputRef}
        className="zoom-input"
        aria-label="Zoom"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-activedescendant={open ? highlightedId : undefined}
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        value={draft ?? `${String(percent)}%`}
        onChange={(event) => {
          updateDraft(event.target.value);
          setHighlight(null);
        }}
        onFocus={(event) => {
          event.currentTarget.select();
          openMenu();
        }}
        onClick={(event) => {
          event.currentTarget.select();
          openMenu();
        }}
        onBlur={() => {
          commitDraft();
          closeMenu();
        }}
        onKeyDown={onKeyDown}
      />
      {open && (
        <FloatingMenu
          anchorRef={inputRef}
          align="start"
          width={160}
          label="Zoom presets"
          role="menu"
          onClose={closeMenu}
        >
          {choices.map((choice, index) => (
            <button
              key={choice.id}
              id={`zoom-choice-${String(index)}`}
              type="button"
              role="menuitemradio"
              aria-checked={choice.active}
              tabIndex={-1}
              className={`menu__item zoom-menu__item ${index === highlight ? "zoom-menu__item--highlight" : ""}`}
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => {
                choose(choice);
              }}
            >
              <span className="branch-menu__check">
                {choice.active && <GitIcon name="check" size={13} />}
              </span>
              <span>{choice.label}</span>
            </button>
          ))}
        </FloatingMenu>
      )}
    </>
  );
}
