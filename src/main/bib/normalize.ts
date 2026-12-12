import type { StructuredBibEntry } from "./serialize";

const DROPPED_FIELDS = new Set(["abstract", "month", "keywords", "file", "copyright", "language"]);
const ARTICLE_DROPPED_FIELDS = new Set(["issn", "isbn", "publisher"]);
const SMALL_WORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "but",
  "nor",
  "of",
  "in",
  "on",
  "at",
  "to",
  "for",
  "by",
  "with",
  "from",
  "as",
  "via",
]);
const TITLE_TOKEN = /(\\[A-Za-z]+|\$[^$]*\$|\{[^{}]*\}|\p{L}[\p{L}\p{N}]*)/gu;
const DOI_PREFIX = /^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i;
const PAGE_RANGE = /^([^\s\-–—]+)\s*[-–—]+\s*([^\s\-–—]+)$/;

function isAllCaps(text: string): boolean {
  const letters = text.replace(/[^\p{L}]/gu, "");
  return (
    letters.length >= 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()
  );
}

function capitalise(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function titleCase(text: string): string {
  let first = true;
  return text.toLowerCase().replace(/\p{L}[\p{L}\p{N}]*/gu, (word) => {
    const isFirst = first;
    first = false;
    return isFirst || !SMALL_WORDS.has(word) ? capitalise(word) : word;
  });
}

function protectCapitals(title: string): string {
  return title.replace(TITLE_TOKEN, (token) => {
    if (!/^\p{L}/u.test(token)) {
      return token;
    }
    return /\p{Lu}/u.test(token.slice(1)) ? `{${token}}` : token;
  });
}

function normalizeTitle(title: string): string {
  return protectCapitals(isAllCaps(title) ? titleCase(title) : title);
}

function normalizeNames(names: string): string {
  return names
    .split(/\s+and\s+|\s*;\s*/i)
    .map((name) => name.trim())
    .filter((name) => name !== "")
    .join(" and ");
}

function normalizePages(pages: string): string {
  const match = PAGE_RANGE.exec(pages.trim());
  return match === null ? pages.trim() : `${match[1] ?? ""}--${match[2] ?? ""}`;
}

export function normalizeBibEntry(entry: StructuredBibEntry): StructuredBibEntry {
  const type = entry.type.toLowerCase();
  const fields: Record<string, string> = {};
  for (const [rawName, rawValue] of Object.entries(entry.fields)) {
    const name = rawName.toLowerCase();
    const value = rawValue.replace(/\s+/g, " ").trim();
    const dropped =
      value === "" ||
      DROPPED_FIELDS.has(name) ||
      (type === "article" && ARTICLE_DROPPED_FIELDS.has(name));
    if (!dropped) {
      fields[name] = value;
    }
  }
  const doi = fields.doi;
  if (doi !== undefined) {
    fields.doi = doi.replace(DOI_PREFIX, "");
    delete fields.url;
  }
  for (const name of ["author", "editor"]) {
    const names = fields[name];
    if (names !== undefined) {
      fields[name] = normalizeNames(names);
    }
  }
  const pages = fields.pages;
  if (pages !== undefined) {
    fields.pages = normalizePages(pages);
  }
  const title = fields.title;
  if (title !== undefined) {
    fields.title = normalizeTitle(title);
  }
  return { type, key: entry.key, fields };
}
