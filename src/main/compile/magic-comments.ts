const MAGIC_COMMENT = /^%\s*!\s*TEX\s+([\w-]+)\s*=\s*(.+?)\s*$/i;
const HEADER_LINES = 20;

export interface MagicComments {
  readonly root: string | null;
  readonly program: string | null;
}

export function parseMagicComments(source: string): MagicComments {
  let root: string | null = null;
  let program: string | null = null;
  for (const line of source.split("\n", HEADER_LINES)) {
    const match = MAGIC_COMMENT.exec(line.trim());
    if (match === null) {
      continue;
    }
    const key = match[1]?.toLowerCase();
    const value = match[2] ?? "";
    if (key === "root" && root === null) {
      root = value;
    } else if ((key === "program" || key === "ts-program") && program === null) {
      program = value.toLowerCase();
    }
  }
  return { root, program };
}

export function hasDocumentClass(source: string): boolean {
  return /^[^%\n]*\\documentclass\b/m.test(source);
}
