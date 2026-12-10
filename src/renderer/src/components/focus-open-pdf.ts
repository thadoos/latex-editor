export function focusOpenPdf(): void {
  document.querySelector<HTMLElement>(".pdf-file:not([hidden]) .pdf-layer--front")?.focus();
}
