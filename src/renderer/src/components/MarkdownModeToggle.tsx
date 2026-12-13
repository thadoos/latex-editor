import type { ReactNode } from "react";
import type { MarkdownMode } from "../../../shared/api";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";
import { Segmented } from "./Segmented";

function ModeIcon({ d }: { readonly d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        d={d}
      />
    </svg>
  );
}

const MODES: readonly {
  readonly value: MarkdownMode;
  readonly label: string;
  readonly icon: ReactNode;
}[] = [
  {
    value: "live",
    label: "Edit",
    icon: <ModeIcon d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5ZM15 5l4 4" />,
  },
  {
    value: "reading",
    label: "Reading",
    icon: (
      <ModeIcon d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3Z" />
    ),
  },
];

export function MarkdownModeToggle() {
  const workspace = useWorkspace();
  const { layout } = useWorkspaceSnapshot();

  return (
    <div className="markdown-toggle">
      <Segmented
        label="Markdown view"
        value={layout.markdownMode}
        options={MODES}
        onChange={(mode) => {
          workspace.setMarkdownMode(mode);
        }}
      />
    </div>
  );
}
