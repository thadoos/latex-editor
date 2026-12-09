export interface ParsedBibEntry {
  readonly key: string;
  readonly type: string;
  readonly fields: Readonly<Record<string, string>>;
}

const SKIPPED_TYPES = new Set(["string", "comment", "preamble"]);

function readBalanced(text: string, start: number, open: string, close: string): number {
  let depth = 0;
  for (let index = start; index < text.length; index++) {
    const char = text[index];
    if (char === "\\") {
      index++;
    } else if (char === open) {
      depth++;
    } else if (char === close) {
      depth--;
      if (depth === 0) {
        return index;
      }
    }
  }
  return text.length;
}

function cleanValue(value: string): string {
  return value.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
}

function parseFields(body: string): Record<string, string> {
  const fields: Record<string, string> = {};
  let index = 0;
  while (index < body.length) {
    const nameMatch = /\s*,?\s*([A-Za-z][\w-]*)\s*=\s*/y;
    nameMatch.lastIndex = index;
    const match = nameMatch.exec(body);
    if (match?.[1] === undefined) {
      break;
    }
    index = nameMatch.lastIndex;
    let value: string;
    const first = body[index];
    if (first === "{") {
      const end = readBalanced(body, index, "{", "}");
      value = body.slice(index + 1, end);
      index = end + 1;
    } else if (first === '"') {
      const end = body.indexOf('"', index + 1);
      value = body.slice(index + 1, end === -1 ? body.length : end);
      index = end === -1 ? body.length : end + 1;
    } else {
      const end = body.slice(index).search(/[,\n}]/);
      value = end === -1 ? body.slice(index) : body.slice(index, index + end);
      index = end === -1 ? body.length : index + end;
    }
    fields[match[1].toLowerCase()] = cleanValue(value);
  }
  return fields;
}

export function parseBib(text: string): ParsedBibEntry[] {
  const entries: ParsedBibEntry[] = [];
  const header = /@\s*([A-Za-z]+)\s*([{(])/g;
  let match: RegExpExecArray | null;
  while ((match = header.exec(text)) !== null) {
    const type = (match[1] ?? "").toLowerCase();
    const open = match[2] === "(" ? "(" : "{";
    const openIndex = header.lastIndex - 1;
    const end = readBalanced(text, openIndex, open, open === "(" ? ")" : "}");
    header.lastIndex = end;
    if (SKIPPED_TYPES.has(type)) {
      continue;
    }
    const body = text.slice(openIndex + 1, end);
    const comma = body.indexOf(",");
    const key = (comma === -1 ? body : body.slice(0, comma)).trim();
    if (key === "" || /\s/.test(key)) {
      continue;
    }
    entries.push({ key, type, fields: comma === -1 ? {} : parseFields(body.slice(comma + 1)) });
  }
  return entries;
}
