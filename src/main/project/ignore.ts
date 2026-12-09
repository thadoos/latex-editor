export const BUILD_DIR_NAME = ".latexapp-build";
export const SETTINGS_FILE_NAME = ".latexapp.json";

const IGNORED_NAMES = new Set([BUILD_DIR_NAME, ".git", "node_modules", ".DS_Store"]);

const TEMPORARY_SAVE_FILE = /^\..+\.[0-9a-f]{12}\.tmp$/;

export function temporarySaveFileName(name: string, suffix: string): string {
  return `.${name}.${suffix}.tmp`;
}

export function isIgnoredName(name: string): boolean {
  return IGNORED_NAMES.has(name) || TEMPORARY_SAVE_FILE.test(name);
}

export function isIgnoredRelativePath(relativePath: string): boolean {
  return relativePath.split(/[\\/]/).some(isIgnoredName);
}
