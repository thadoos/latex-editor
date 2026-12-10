export interface TabSwitcher {
  readonly paths: readonly string[];
  readonly index: number;
}

export function startSwitcher(paths: readonly string[], backwards: boolean): TabSwitcher | null {
  if (paths.length === 0) {
    return null;
  }
  return { paths, index: backwards ? paths.length - 1 : Math.min(1, paths.length - 1) };
}

export function stepSwitcher({ paths, index }: TabSwitcher, backwards: boolean): TabSwitcher {
  const step = backwards ? paths.length - 1 : 1;
  return { paths, index: (index + step) % paths.length };
}

export function retainTabs(
  switcher: TabSwitcher,
  openPaths: readonly string[],
): TabSwitcher | null {
  const paths = switcher.paths.filter((path) => openPaths.includes(path));
  if (paths.length === switcher.paths.length) {
    return switcher;
  }
  if (paths.length === 0) {
    return null;
  }
  const kept = paths.indexOf(switcher.paths[switcher.index] ?? "");
  return { paths, index: kept < 0 ? Math.min(switcher.index, paths.length - 1) : kept };
}
