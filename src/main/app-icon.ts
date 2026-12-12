export interface IconTarget {
  setIcon(path: string): void;
}

export interface IconSurfaces {
  readonly dock: IconTarget | undefined;
  readonly windows: readonly IconTarget[];
}

export function applyAppIcon(path: string, { dock, windows }: IconSurfaces): void {
  if (dock !== undefined) {
    dock.setIcon(path);
    return;
  }
  for (const window of windows) {
    window.setIcon(path);
  }
}
