import type { TextMatch, TextSearchResults } from "../../shared/api";

const MIN_QUERY_LENGTH = 2;
const PREVIEW_LEAD = 32;
const PREVIEW_TRAIL = 96;

export interface TextSearchRequest {
  readonly files: readonly string[];
  readonly query: string;
  readonly readText: (path: string) => Promise<string | null>;
  readonly buffers: Readonly<Record<string, string>>;
  readonly limit: number;
}

function matchesInFile(path: string, text: string, pattern: RegExp): TextMatch[] {
  return text.split(/\r\n?|\n/).flatMap((content, index) =>
    Array.from(content.matchAll(pattern), (found): TextMatch => {
      const start = Math.max(0, found.index - PREVIEW_LEAD);
      const lead = content.slice(start, found.index).trimStart();
      const end = found.index + found[0].length;
      return {
        path,
        line: index + 1,
        column: found.index,
        length: found[0].length,
        preview: `${lead}${content.slice(found.index, end + PREVIEW_TRAIL)}`.trimEnd(),
        previewColumn: lead.length,
      };
    }),
  );
}

export async function searchText({
  files,
  query,
  readText,
  buffers,
  limit,
}: TextSearchRequest): Promise<TextSearchResults> {
  if (query.length < MIN_QUERY_LENGTH) {
    return { matches: [], truncated: false };
  }
  const pattern = new RegExp(query.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"), "giu");
  const matches: TextMatch[] = [];
  for (const path of files) {
    const text = buffers[path] ?? (await readText(path));
    if (text === null) {
      continue;
    }
    matches.push(...matchesInFile(path, text, pattern));
    if (matches.length > limit) {
      return { matches: matches.slice(0, limit), truncated: true };
    }
  }
  return { matches, truncated: false };
}
