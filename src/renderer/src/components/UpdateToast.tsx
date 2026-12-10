import { useState } from "react";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";

export function UpdateToast() {
  const workspace = useWorkspace();
  const { update } = useWorkspaceSnapshot();
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (update?.state !== "ready" || update.version === dismissed) {
    return null;
  }
  return (
    <div className="toast" role="status">
      <span>Version {update.version} is ready.</span>
      <button
        type="button"
        className="button button--primary"
        onClick={() => {
          void workspace.installUpdate();
        }}
      >
        Restart to Update
      </button>
      <button
        type="button"
        className="button"
        onClick={() => {
          setDismissed(update.version);
        }}
      >
        Later
      </button>
    </div>
  );
}
