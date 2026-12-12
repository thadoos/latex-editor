export const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  'button:not(:disabled):not([tabindex="-1"])',
  'input:not(:disabled):not([type="hidden"]):not([tabindex="-1"])',
  'select:not(:disabled):not([tabindex="-1"])',
  'textarea:not(:disabled):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

export function tabTrapTarget(
  count: number,
  activeIndex: number,
  backwards: boolean,
): number | null {
  if (count === 0) {
    return null;
  }
  if (backwards) {
    return activeIndex <= 0 ? count - 1 : null;
  }
  return activeIndex === -1 || activeIndex === count - 1 ? 0 : null;
}
