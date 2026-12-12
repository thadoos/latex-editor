const KEY_PATTERN = /^(\s*@[A-Za-z]+\s*[{(]\s*)([^,\s]*)(\s*,)/;

export function rewriteBibKey(bibtex: string, key: string): string {
  return bibtex.replace(KEY_PATTERN, (_match, head: string, _old: string, tail: string) => {
    return `${head}${key}${tail}`;
  });
}

export function isValidBibKey(key: string): boolean {
  return /^[^\s,{}()"#%'=~\\]+$/.test(key);
}
