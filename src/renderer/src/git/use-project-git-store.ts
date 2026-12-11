import { useEffect, useState } from "react";
import { GitStore } from "./git-store";

interface Entry {
  readonly root: string;
  readonly store: GitStore;
}

export function useProjectGitStore(root: string | null): GitStore | null {
  const [entry, setEntry] = useState<Entry | null>(null);

  useEffect(() => {
    if (root === null) {
      return;
    }
    const store = new GitStore(window.latexApp);
    const onFocus = () => {
      void store.refresh();
    };
    window.addEventListener("focus", onFocus);
    void store.refresh();
    let live = true;
    queueMicrotask(() => {
      if (live) {
        setEntry({ root, store });
      }
    });
    return () => {
      live = false;
      window.removeEventListener("focus", onFocus);
      store.dispose();
      setEntry(null);
    };
  }, [root]);

  return root !== null && entry !== null && entry.root === root ? entry.store : null;
}
