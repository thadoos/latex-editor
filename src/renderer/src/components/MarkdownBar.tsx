import type { MarkdownMode } from "../../../shared/api";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";
import { Segmented } from "./Segmented";

const MODES: readonly { readonly value: MarkdownMode; readonly label: string }[] = [
  { value: "source", label: "Source" },
  { value: "live", label: "Live" },
  { value: "reading", label: "Reading" },
];

export function MarkdownBar({ path }: { readonly path: string }) {
  const workspace = useWorkspace();
  const { layout } = useWorkspaceSnapshot();

  return (
    <div className="markdown-bar">
      <span className="markdown-bar__name" title={path}>
        {path.split("/").pop()}
      </span>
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
