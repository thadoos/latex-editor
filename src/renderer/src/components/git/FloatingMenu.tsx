import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

const GAP = 6;
const MARGIN = 8;

interface FloatingMenuProps {
  readonly anchorRef: RefObject<HTMLElement | null>;
  readonly align: "start" | "end";
  readonly width: number;
  readonly label: string;
  readonly role: "dialog" | "menu";
  readonly className?: string;
  readonly onClose: () => void;
  readonly onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  readonly children: ReactNode;
}

function placement(anchor: HTMLElement, align: "start" | "end", width: number): CSSProperties {
  const rect = anchor.getBoundingClientRect();
  const fitted = Math.min(width, window.innerWidth - MARGIN * 2);
  const wanted = align === "start" ? rect.left : rect.right - fitted;
  const left = Math.max(MARGIN, Math.min(wanted, window.innerWidth - fitted - MARGIN));
  const top = rect.bottom + GAP;
  return {
    top,
    left,
    width: fitted,
    maxHeight: Math.max(160, window.innerHeight - top - MARGIN),
    transformOrigin: align === "start" ? "top left" : "top right",
  };
}

export function FloatingMenu({
  anchorRef,
  align,
  width,
  label,
  role,
  className = "",
  onClose,
  onKeyDown,
  children,
}: FloatingMenuProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties | null>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  });

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (anchor === null) return;
    const update = () => {
      setStyle(placement(anchor, align, width));
    };
    update();
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("resize", update);
    };
  }, [anchorRef, align, width]);

  useEffect(() => {
    const inside = (target: EventTarget | null) =>
      target instanceof Node &&
      (panelRef.current?.contains(target) === true || anchorRef.current?.contains(target) === true);
    const onPointerDown = (event: PointerEvent) => {
      if (!inside(event.target)) closeRef.current();
    };
    const onScroll = (event: Event) => {
      if (!inside(event.target)) closeRef.current();
    };
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      closeRef.current();
      anchorRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onEscape);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onEscape);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [anchorRef]);

  return createPortal(
    <div
      ref={panelRef}
      className={`menu menu--floating ${className}`}
      role={role}
      aria-label={label}
      style={style ?? { visibility: "hidden" }}
      onKeyDown={onKeyDown}
    >
      {children}
    </div>,
    document.body,
  );
}
