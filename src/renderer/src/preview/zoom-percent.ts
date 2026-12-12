export const MIN_ZOOM_PERCENT = 25;
export const MAX_ZOOM_PERCENT = 800;
export const ZOOM_PRESET_PERCENTS: readonly number[] = [50, 75, 100, 125, 150, 200, 300];

const PERCENT_PATTERN = /^(\d+(?:\.\d+)?)\s*%?$/;

export function clampZoomPercent(percent: number): number {
  return Math.min(Math.max(percent, MIN_ZOOM_PERCENT), MAX_ZOOM_PERCENT);
}

export function parseZoomPercent(text: string): number | null {
  const match = PERCENT_PATTERN.exec(text.trim());
  if (match === null) {
    return null;
  }
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }
  return clampZoomPercent(Math.round(value));
}
