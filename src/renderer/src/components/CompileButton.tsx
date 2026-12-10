import { useEffect, useRef, useState } from "react";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";

export function CompileButton() {
  const workspace = useWorkspace();
  const { autoCompile } = useWorkspaceSnapshot();
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  return (
    <div ref={rootRef} className="compile-button">
      <button
        type="button"
        className="button button--primary compile-button__main"
        title={`Compile now (⌘↩). Auto-compile is ${autoCompile ? "on" : "off"}.`}
        onClick={() => {
          workspace.compileNow();
        }}
      >
        Compile
      </button>
      <button
        type="button"
        className="button button--primary compile-button__more"
        aria-label="Compile options"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => {
          setMenuOpen(!menuOpen);
        }}
      >
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            d="m7 10 5 5 5-5"
          />
        </svg>
      </button>
      {menuOpen && (
        <div className="menu compile-button__menu" role="menu">
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={autoCompile}
            className="menu__item"
            onClick={() => {
              workspace.setAutoCompile(!autoCompile);
            }}
          >
            <span className="menu__text">
              <span>Auto-compile</span>
              <span className="menu__hint">Compile a second after you stop typing</span>
            </span>
            <span className={`switch ${autoCompile ? "switch--on" : ""}`} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
