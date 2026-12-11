import { useState, type ReactNode } from "react";
import { GitIcon } from "./GitIcons";

interface ChangeSectionProps {
  readonly title: string;
  readonly count: number;
  readonly actions: ReactNode;
  readonly children: ReactNode;
}

export function ChangeSection({ title, count, actions, children }: ChangeSectionProps) {
  const [open, setOpen] = useState(true);
  return (
    <section className="scm-section">
      <div className="scm-section__header">
        <button
          type="button"
          className="scm-section__toggle"
          aria-expanded={open}
          title={open ? `Collapse ${title}` : `Expand ${title}`}
          onClick={() => {
            setOpen(!open);
          }}
        >
          <GitIcon
            name="chevron"
            size={12}
            className={`tree__chevron ${open ? "tree__chevron--open" : ""}`}
          />
          <span className="scm-section__title">{title}</span>
          <span className="scm-section__count">{count}</span>
        </button>
        <div className="scm-section__actions">{actions}</div>
      </div>
      {open && <ul className="tree scm-section__list">{children}</ul>}
    </section>
  );
}
