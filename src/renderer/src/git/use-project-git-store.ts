import { useEffect, useState } from "react";
import { bindGitApi } from "./bind-git-api";
import { GitStore, type DraftStorage, type EditorSession } from "./git-store";

const DRAFT_KEY_PREFIX = "latexapp.commitDraft:";

const localDraftStorage: DraftStorage = {
  get: (key) => window.localStorage.getItem(key),
  set: (key, value) => {
    window.localStorage.setItem(key, value);
  },
  remove: (key) => {
    window.localStorage.removeItem(key);
  },
};

interface Entry {
  readonly root: string;
  readonly store: GitStore;
}

export function useProjectGitStore(root: string | null, editors: EditorSession): GitStore | null {
  const [entry, setEntry] = useState<Entry | null>(null);

  useEffect(() => {
    if (root === null) {
      return;
    }
    const store = new GitStore(bindGitApi(window.latexApp, root), editors, {
      storage: localDraftStorage,
      key: `${DRAFT_KEY_PREFIX}${root}`,
    });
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
  }, [root, editors]);

  return root !== null && entry !== null && entry.root === root ? entry.store : null;
}
