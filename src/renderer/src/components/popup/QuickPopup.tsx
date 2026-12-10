import { useEffect, useState } from "react";
import { useWorkspace, useWorkspaceSnapshot } from "../../workspace/workspace-context";
import { CommandPalette } from "../palette/CommandPalette";
import { SearchPalette } from "../search/SearchPalette";

function focus(target: Element | null): void {
  if (target instanceof HTMLElement) {
    target.focus();
  }
}

export function QuickPopup() {
  const workspace = useWorkspace();
  const { dialog } = useWorkspaceSnapshot();
  const [restoreTarget] = useState(() => document.activeElement);

  useEffect(
    () => () => {
      if (document.activeElement === document.body) {
        focus(restoreTarget);
      }
    },
    [restoreTarget],
  );

  const dismiss = () => {
    workspace.setDialog(null);
    focus(restoreTarget);
  };

  return dialog === "search" ? (
    <SearchPalette onDismiss={dismiss} />
  ) : (
    <CommandPalette onDismiss={dismiss} />
  );
}
