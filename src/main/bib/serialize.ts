export interface StructuredBibEntry {
  readonly type: string;
  readonly key: string;
  readonly fields: Readonly<Record<string, string>>;
}

const LEADING_FIELDS: readonly string[] = [
  "author",
  "title",
  "journal",
  "booktitle",
  "year",
  "volume",
  "number",
  "pages",
  "doi",
  "eprint",
  "archivePrefix",
  "primaryClass",
  "url",
];

const CANONICAL_NAMES = new Map(LEADING_FIELDS.map((name) => [name.toLowerCase(), name]));

function balanceBraces(value: string): string {
  const open: number[] = [];
  const unmatched = new Set<number>();
  for (let index = 0; index < value.length; index++) {
    const character = value.charAt(index);
    if (character === "\\") {
      index++;
    } else if (character === "{") {
      open.push(index);
    } else if (character === "}") {
      if (open.pop() === undefined) {
        unmatched.add(index);
      }
    }
  }
  open.forEach((index) => unmatched.add(index));
  let result = "";
  for (let index = 0; index < value.length; index++) {
    result += unmatched.has(index) ? `\\${value.charAt(index)}` : value.charAt(index);
  }
  return result;
}

function fieldRank(name: string): number {
  const rank = LEADING_FIELDS.findIndex((leading) => leading.toLowerCase() === name.toLowerCase());
  return rank === -1 ? LEADING_FIELDS.length : rank;
}

function compareFields(left: string, right: string): number {
  const byRank = fieldRank(left) - fieldRank(right);
  if (byRank !== 0) {
    return byRank;
  }
  const leftName = left.toLowerCase();
  const rightName = right.toLowerCase();
  if (leftName === rightName) {
    return 0;
  }
  return leftName < rightName ? -1 : 1;
}

export function serializeBibEntry(entry: StructuredBibEntry): string {
  const lines = Object.keys(entry.fields)
    .sort(compareFields)
    .map((name) => {
      const value = balanceBraces((entry.fields[name] ?? "").replace(/\s+/g, " ").trim());
      return `  ${CANONICAL_NAMES.get(name.toLowerCase()) ?? name} = {${value}}`;
    });
  const body = lines.length === 0 ? "" : `,\n${lines.join(",\n")}`;
  return `@${entry.type.toLowerCase()}{${entry.key}${body}\n}\n`;
}
