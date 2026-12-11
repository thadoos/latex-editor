import { createContext, useContext, useSyncExternalStore } from "react";
import type { GitStore, GitStoreSnapshot } from "./git-store";

export const GitContext = createContext<GitStore | null>(null);

export function useGit(): GitStore {
  const store = useContext(GitContext);
  if (store === null) {
    throw new Error("useGit must be used inside GitContext");
  }
  return store;
}

export function useGitSnapshot(): GitStoreSnapshot {
  const store = useGit();
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
