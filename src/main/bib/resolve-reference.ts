import type { ResolveBibErrorKind } from "../../shared/api";
import { parseBib } from "../project/bib-parser";
import type { StructuredBibEntry } from "./serialize";

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export type Reference =
  | { readonly kind: "bibtex"; readonly text: string }
  | { readonly kind: "doi"; readonly doi: string }
  | { readonly kind: "arxiv"; readonly id: string };

export interface ResolveOptions {
  readonly version?: string;
  readonly timeoutMs?: number;
}

export type ResolvedReference =
  | { readonly kind: "bibtex"; readonly raw: string; readonly entry: StructuredBibEntry }
  | { readonly kind: "fetched"; readonly entry: StructuredBibEntry };

export class BibResolveError extends Error {
  override readonly name = "BibResolveError";

  constructor(
    readonly kind: ResolveBibErrorKind,
    message: string,
  ) {
    super(message);
  }
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_VERSION = "1.0";
const DOI_PATTERN = /^10\.\d{4,9}\/\S+$/;
const ARXIV_DOI_PATTERN = /^10\.48550\/arxiv\.(.+)$/i;
const NEW_ARXIV_ID = /^\d{4}\.\d{4,5}(?:v\d+)?$/;
const OLD_ARXIV_ID = /^[a-z][a-z-]*(?:\.[A-Za-z]{2})?\/\d{7}(?:v\d+)?$/;
const ARXIV_URL = /^(?:https?:\/\/)?(?:www\.|export\.)?arxiv\.org\/(?:abs|pdf)\//i;
const DOI_URL = /^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i;

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function classifyArxiv(candidate: string): string | null {
  const stripped = candidate
    .replace(/^arxiv\s*:\s*/i, "")
    .replace(ARXIV_URL, "")
    .replace(/[?#].*$/, "")
    .replace(/\.pdf$/i, "")
    .replace(/\/+$/, "");
  return NEW_ARXIV_ID.test(stripped) || OLD_ARXIV_ID.test(stripped) ? stripped : null;
}

function classifyDoi(candidate: string): string | null {
  const stripped = safeDecode(candidate.replace(DOI_URL, "").replace(/^doi\s*:\s*/i, ""))
    .replace(/[?#].*$/, "")
    .replace(/[.,;]+$/, "");
  return DOI_PATTERN.test(stripped) ? stripped : null;
}

export function classifyReference(input: string): Reference | null {
  const trimmed = input.trim();
  if (trimmed.startsWith("@")) {
    return { kind: "bibtex", text: trimmed };
  }
  const doi = classifyDoi(trimmed);
  if (doi !== null) {
    const embedded = ARXIV_DOI_PATTERN.exec(doi)?.[1];
    return embedded === undefined ? { kind: "doi", doi } : { kind: "arxiv", id: embedded };
  }
  const id = classifyArxiv(trimmed);
  return id === null ? null : { kind: "arxiv", id };
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

async function fetchText(
  fetchFn: FetchFn,
  url: string,
  accept: string,
  options: ResolveOptions,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const response = await fetchFn(url, {
      headers: {
        Accept: accept,
        "User-Agent": `LatexEditor/${options.version ?? DEFAULT_VERSION}`,
      },
      redirect: "follow",
      signal: controller.signal,
    });
    if (response.status === 404) {
      throw new BibResolveError("notFound", "No record was found for that reference.");
    }
    if (response.status === 429) {
      throw new BibResolveError("rateLimited", "Too many requests. Try again in a moment.");
    }
    if (!response.ok) {
      throw new BibResolveError(
        "invalid",
        `The server responded with status ${String(response.status)}.`,
      );
    }
    return await response.text();
  } catch (error) {
    if (error instanceof BibResolveError) {
      throw error;
    }
    if (isAbort(error)) {
      throw new BibResolveError("timeout", "The request timed out.");
    }
    throw new BibResolveError("offline", "Could not reach the server. Check your connection.");
  } finally {
    clearTimeout(timer);
  }
}

function firstParsedEntry(text: string): StructuredBibEntry {
  const entry = parseBib(text)[0];
  if (entry === undefined) {
    throw new BibResolveError("invalid", "No BibTeX entry was found.");
  }
  return { type: entry.type, key: entry.key, fields: { ...entry.fields } };
}

const XML_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body.startsWith("#")) {
      const code =
        body[1]?.toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return XML_ENTITIES[body.toLowerCase()] ?? match;
  });
}

function xmlText(block: string, tag: string): string | null {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(block);
  return match?.[1] === undefined ? null : decodeXml(match[1]).replace(/\s+/g, " ").trim();
}

function escapeLatex(text: string): string {
  return text.replace(/(?<!\\)&/g, "\\&");
}

function toLastFirst(name: string): string {
  const words = name.trim().split(/\s+/);
  const last = words.pop();
  return words.length === 0 ? (last ?? "") : `${last ?? ""}, ${words.join(" ")}`;
}

export function parseArxivAtom(xml: string, id: string): StructuredBibEntry {
  const entry = /<entry>([\s\S]*?)<\/entry>/.exec(xml)?.[1];
  if (entry === undefined) {
    throw new BibResolveError("notFound", "No arXiv paper was found for that identifier.");
  }
  if (/<id>[^<]*\/api\/errors/.test(entry)) {
    throw new BibResolveError("invalid", xmlText(entry, "summary") ?? "Invalid arXiv identifier.");
  }
  const title = xmlText(entry, "title");
  if (title === null || title === "") {
    throw new BibResolveError("invalid", "The arXiv response had no title.");
  }
  const authors = [...entry.matchAll(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/g)]
    .map((match) => toLastFirst(escapeLatex(decodeXml(match[1] ?? "").replace(/\s+/g, " "))))
    .filter((name) => name !== "");
  const year = /^(\d{4})/.exec(xmlText(entry, "published") ?? "")?.[1];
  const primaryClass = /<arxiv:primary_category[^>]*\sterm="([^"]+)"/.exec(entry)?.[1];
  const fields: Record<string, string> = {
    title: escapeLatex(title),
    eprint: id,
    archiveprefix: "arXiv",
    url: `https://arxiv.org/abs/${id}`,
  };
  if (authors.length > 0) {
    fields.author = authors.join(" and ");
  }
  if (year !== undefined) {
    fields.year = year;
  }
  if (primaryClass !== undefined) {
    fields.primaryclass = primaryClass;
  }
  return { type: "misc", key: id, fields };
}

export async function resolveReference(
  input: string,
  fetchFn: FetchFn,
  options: ResolveOptions = {},
): Promise<ResolvedReference> {
  const reference = classifyReference(input);
  if (reference === null) {
    throw new BibResolveError(
      "unrecognized",
      "Enter a DOI, an arXiv identifier or link, or BibTeX starting with @.",
    );
  }
  if (reference.kind === "bibtex") {
    return { kind: "bibtex", raw: reference.text, entry: firstParsedEntry(reference.text) };
  }
  if (reference.kind === "doi") {
    const text = await fetchText(
      fetchFn,
      `https://doi.org/${encodeURIComponent(reference.doi).replace(/%2F/gi, "/")}`,
      "application/x-bibtex",
      options,
    );
    return { kind: "fetched", entry: firstParsedEntry(text) };
  }
  const xml = await fetchText(
    fetchFn,
    `http://export.arxiv.org/api/query?id_list=${encodeURIComponent(reference.id)}`,
    "application/atom+xml",
    options,
  );
  return { kind: "fetched", entry: parseArxivAtom(xml, reference.id) };
}
