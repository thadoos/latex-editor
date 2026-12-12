import { watch, type FSWatcher } from "node:fs";
import { sep } from "node:path";

const DEFAULT_DEBOUNCE_MS = 150;
const RELEVANT_FILES = new Set(["HEAD", "index", "MERGE_HEAD"]);

function isRelevant(filename: string | null): boolean {
  if (filename === null) return true;
  if (filename.endsWith(".lock")) return false;
  return RELEVANT_FILES.has(filename) || filename.startsWith(`refs${sep}`);
}

export function watchGitMetadata(
  dirs: readonly string[],
  onChange: () => void,
  debounceMs: number = DEFAULT_DEBOUNCE_MS,
): { close(): void } {
  let timer: NodeJS.Timeout | null = null;
  const schedule = (_event: string, filename: string | null) => {
    if (!isRelevant(filename)) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      onChange();
    }, debounceMs);
  };
  let watchers: FSWatcher[] = dirs.flatMap((dir) => {
    try {
      const watcher = watch(dir, { recursive: true }, schedule);
      watcher.on("error", () => undefined);
      return [watcher];
    } catch {
      return [];
    }
  });
  return {
    close() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      for (const watcher of watchers) watcher.close();
      watchers = [];
    },
  };
}
