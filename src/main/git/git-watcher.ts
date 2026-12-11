import { watch, type FSWatcher } from "node:fs";
import { join, sep } from "node:path";

const DEFAULT_DEBOUNCE_MS = 150;

function isRelevant(filename: string | null): boolean {
  if (filename === null) return true;
  if (filename.endsWith(".lock")) return false;
  return filename === "HEAD" || filename === "index" || filename.startsWith(`refs${sep}`);
}

export function watchGitMetadata(
  root: string,
  onChange: () => void,
  debounceMs: number = DEFAULT_DEBOUNCE_MS,
): { close(): void } {
  let timer: NodeJS.Timeout | null = null;
  let watcher: FSWatcher | null = null;
  try {
    watcher = watch(join(root, ".git"), { recursive: true }, (_event, filename) => {
      if (!isRelevant(filename)) return;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        onChange();
      }, debounceMs);
    });
    watcher.on("error", () => undefined);
  } catch {
    watcher = null;
  }
  return {
    close() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      watcher?.close();
      watcher = null;
    },
  };
}
