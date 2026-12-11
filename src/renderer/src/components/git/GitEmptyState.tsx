import type { ReactNode } from "react";
import { GitIcon, type GitIconName } from "./GitIcons";

interface GitEmptyStateProps {
  readonly icon: GitIconName;
  readonly title: string;
  readonly hint?: string;
  readonly children?: ReactNode;
}

export function GitEmptyState({ icon, title, hint, children }: GitEmptyStateProps) {
  return (
    <div className="scm-empty">
      <span className="scm-empty__icon">
        <GitIcon name={icon} size={20} />
      </span>
      <p className="scm-empty__title">{title}</p>
      {hint !== undefined && <p className="scm-empty__hint">{hint}</p>}
      {children}
    </div>
  );
}
