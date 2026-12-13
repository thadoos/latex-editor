const EDITABLE_EXTENSIONS = new Set([
  "tex",
  "bib",
  "sty",
  "cls",
  "bst",
  "bbx",
  "cbx",
  "def",
  "txt",
  "md",
  "json",
]);

function extensionOf(path: string): string {
  return path.split(".").pop()?.toLowerCase() ?? "";
}

export function isEditable(path: string): boolean {
  return EDITABLE_EXTENSIONS.has(extensionOf(path));
}

export function isMarkdown(path: string): boolean {
  return extensionOf(path) === "md";
}

export function isPdf(path: string): boolean {
  return extensionOf(path) === "pdf";
}

export function isOpenable(path: string): boolean {
  return isEditable(path) || isPdf(path);
}
