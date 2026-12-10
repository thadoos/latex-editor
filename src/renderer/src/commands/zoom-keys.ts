export function isShiftedZoomIn(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">,
): boolean {
  const modifier = event.metaKey || event.ctrlKey;
  return modifier && !event.altKey && (event.key === "+" || (event.shiftKey && event.key === "="));
}
