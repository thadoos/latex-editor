export type ZoomAction = "in" | "out" | "reset";

export const DEFAULT_EDITOR_FONT_SIZE = 13;
const MIN_EDITOR_FONT_SIZE = 8;
const MAX_EDITOR_FONT_SIZE = 32;

export function clampEditorFontSize(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_EDITOR_FONT_SIZE;
  }
  return Math.min(Math.max(Math.round(value), MIN_EDITOR_FONT_SIZE), MAX_EDITOR_FONT_SIZE);
}

export function zoomedFontSize(size: number, action: ZoomAction): number {
  if (action === "reset") {
    return DEFAULT_EDITOR_FONT_SIZE;
  }
  return clampEditorFontSize(size + (action === "in" ? 1 : -1));
}
