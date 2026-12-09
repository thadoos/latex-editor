import { watch, type FSWatcher } from "node:fs";
import { isIgnoredRelativePath } from "./ignore";

export interface ProjectWatcher {
  close(): void;
}

export function watchProject(
  root: string,
  onChange: (relativePaths: ReadonlySet<string>) => void,
  debounceMs = 150,
): ProjectWatcher {
  const pending = new Set<string>();
  let timer: NodeJS.Timeout | null = null;

  const flush = () => {
    timer = null;
    const batch = new Set(pending);
    pending.clear();
    onChange(batch);
  };

  const watcher: FSWatcher = watch(root, { recursive: true }, (_event, filename) => {
    if (filename === null) {
      return;
    }
    const relativePath = filename.split(/[\\/]/).join("/");
    if (isIgnoredRelativePath(relativePath)) {
      return;
    }
    pending.add(relativePath);
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(flush, debounceMs);
  });

  return {
    close() {
      if (timer !== null) {
        clearTimeout(timer);
      }
      watcher.close();
    },
  };
}
