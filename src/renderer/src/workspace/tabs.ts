export interface Tabs {
  readonly openPaths: readonly string[];
  readonly previewPath: string | null;
}

export type OpenMode = "preview" | "permanent";

export function replacedByOpen(tabs: Tabs, path: string, mode: OpenMode): string | null {
  return mode === "preview" && !tabs.openPaths.includes(path) ? tabs.previewPath : null;
}

export function pinTab(tabs: Tabs, path: string): Tabs {
  return tabs.previewPath === path ? { openPaths: tabs.openPaths, previewPath: null } : tabs;
}

export function openTab(tabs: Tabs, path: string, mode: OpenMode): Tabs {
  const { openPaths, previewPath } = tabs;
  if (openPaths.includes(path)) {
    return mode === "permanent" ? pinTab(tabs, path) : tabs;
  }
  const replaced = replacedByOpen(tabs, path, mode);
  return {
    openPaths:
      replaced === null
        ? [...openPaths, path]
        : openPaths.map((open) => (open === replaced ? path : open)),
    previewPath: mode === "preview" ? path : previewPath,
  };
}

export function closeTab(tabs: Tabs, path: string): Tabs {
  return {
    openPaths: tabs.openPaths.filter((open) => open !== path),
    previewPath: tabs.previewPath === path ? null : tabs.previewPath,
  };
}

export function reorderTab(tabs: Tabs, path: string, before: string | null): Tabs {
  const current = tabs.openPaths;
  const rest = current.filter((open) => open !== path);
  const index = before === null ? rest.length : rest.indexOf(before);
  if (index < 0 || rest.length === current.length) {
    return tabs;
  }
  const openPaths = [...rest.slice(0, index), path, ...rest.slice(index)];
  if (openPaths.every((open, position) => open === current[position])) {
    return tabs;
  }
  return pinTab({ openPaths, previewPath: tabs.previewPath }, path);
}

export function recentOrder(
  recent: readonly string[],
  openPaths: readonly string[],
  activePath: string | null,
): readonly string[] {
  return [...new Set([activePath, ...recent, ...openPaths])].filter(
    (path): path is string => path !== null && openPaths.includes(path),
  );
}
