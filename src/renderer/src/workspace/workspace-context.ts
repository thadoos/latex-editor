import { createContext, useContext, useSyncExternalStore } from "react";
import type { Workspace, WorkspaceSnapshot } from "./workspace";

export const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const workspace = useContext(WorkspaceContext);
  if (workspace === null) {
    throw new Error("useWorkspace must be used inside WorkspaceContext");
  }
  return workspace;
}

export function useWorkspaceSnapshot(): WorkspaceSnapshot {
  const workspace = useWorkspace();
  return useSyncExternalStore(workspace.subscribe, workspace.getSnapshot);
}
