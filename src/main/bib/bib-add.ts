import { posix } from "node:path";
import type {
  AddBibEntryRequest,
  AddBibEntryResult,
  ResolveBibResult,
  ResolvedBibEntry,
  SaveResult,
} from "../../shared/api";
import { parseBib, type ParsedBibEntry } from "../project/bib-parser";
import { resolveRealProjectPath } from "../project/paths";
import { dedupeKey, makeKey } from "./make-key";
import { normalizeBibEntry } from "./normalize";
import {
  BibResolveError,
  resolveReference,
  type FetchFn,
  type ResolveOptions,
} from "./resolve-reference";
import { serializeBibEntry, type StructuredBibEntry } from "./serialize";

export interface BibSession {
  readonly root: string;
  readFile(relativePath: string): Promise<string>;
  writeFile(relativePath: string, text: string, baseText: string | null): Promise<SaveResult>;
  createEntry(parentDir: string, name: string, kind: "file"): Promise<string>;
}

const KEY_HEADER = /^(\s*@\s*[A-Za-z]+\s*[{(]\s*)([^,\s]+)/;

function normalizedTitle(title: string | undefined): string {
  return (title ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function normalizedDoi(doi: string | undefined): string {
  return (doi ?? "")
    .trim()
    .replace(/^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i, "")
    .toLowerCase();
}

function normalizedEprint(eprint: string | undefined): string {
  return (eprint ?? "")
    .trim()
    .replace(/^arxiv:/i, "")
    .replace(/v\d+$/i, "")
    .toLowerCase();
}

function findDuplicate(
  entry: StructuredBibEntry,
  existing: readonly ParsedBibEntry[],
): string | undefined {
  const doi = normalizedDoi(entry.fields.doi);
  const eprint = normalizedEprint(entry.fields.eprint);
  const title = normalizedTitle(entry.fields.title);
  return existing.find(
    (other) =>
      (doi !== "" && normalizedDoi(other.fields.doi) === doi) ||
      (eprint !== "" && normalizedEprint(other.fields.eprint) === eprint) ||
      (title !== "" && normalizedTitle(other.fields.title) === title),
  )?.key;
}

function describe(
  entry: StructuredBibEntry,
  bibtex: string,
  existing: readonly ParsedBibEntry[],
): ResolvedBibEntry {
  const doi = entry.fields.doi;
  const duplicateOf = findDuplicate(entry, existing);
  return {
    key: entry.key,
    bibtex,
    type: entry.type,
    title: entry.fields.title ?? "",
    author: entry.fields.author ?? "",
    year: entry.fields.year ?? "",
    ...(doi === undefined || doi === "" ? {} : { doi }),
    ...(duplicateOf === undefined ? {} : { duplicateOf }),
  };
}

export async function resolveBibEntry(
  input: string,
  existing: readonly ParsedBibEntry[],
  fetchFn: FetchFn,
  options: ResolveOptions = {},
): Promise<ResolveBibResult> {
  try {
    const resolved = await resolveReference(input, fetchFn, options);
    const keys = new Set(existing.map((entry) => entry.key));
    if (resolved.kind === "bibtex") {
      const key = dedupeKey(resolved.entry.key, keys);
      const raw = resolved.raw.replace(KEY_HEADER, (_match, head: string) => `${head}${key}`);
      return {
        ok: true,
        entry: describe({ ...resolved.entry, key }, `${raw.trim()}\n`, existing),
      };
    }
    const normalized = normalizeBibEntry(resolved.entry);
    const key = makeKey(
      {
        author: normalized.fields.author,
        year: normalized.fields.year,
        title: normalized.fields.title,
      },
      keys,
    );
    const entry = { ...normalized, key };
    return { ok: true, entry: describe(entry, serializeBibEntry(entry), existing) };
  } catch (error) {
    if (error instanceof BibResolveError) {
      return { ok: false, kind: error.kind, message: error.message };
    }
    throw error;
  }
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

function failure(kind: "invalid" | "conflict" | "duplicate" | "error", message: string) {
  return { ok: false, kind, message } as const;
}

function appendEntry(base: string, bibtex: string): string {
  const head = base.trimEnd();
  const entry = bibtex.trim();
  return head === "" ? `${entry}\n` : `${head}\n\n${entry}\n`;
}

export async function addBibEntry(
  session: BibSession,
  request: AddBibEntryRequest,
): Promise<AddBibEntryResult> {
  const file = request.file.trim();
  if (!file.toLowerCase().endsWith(".bib")) {
    return failure("invalid", "Choose a .bib file.");
  }
  const added = parseBib(request.bibtex)[0];
  if (added === undefined) {
    return failure("invalid", "No BibTeX entry was found.");
  }
  try {
    await resolveRealProjectPath(session.root, file);
    let base: string | null = null;
    try {
      base = await session.readFile(file);
    } catch (error) {
      if (!isNotFound(error)) {
        throw error;
      }
    }
    if (base === null) {
      const parent = posix.dirname(file);
      await session.createEntry(parent === "." ? "" : parent, posix.basename(file), "file");
    } else if (
      parseBib(base).some((entry) => entry.key.toLowerCase() === added.key.toLowerCase())
    ) {
      return failure("duplicate", `${file} already contains the key ${added.key}.`);
    }
    const baseText = base ?? "";
    const result = await session.writeFile(file, appendEntry(baseText, request.bibtex), baseText);
    if (result === "conflict") {
      return failure("conflict", `${posix.basename(file)} changed on disk. Try again.`);
    }
    return { ok: true, key: added.key };
  } catch (error) {
    return failure("error", error instanceof Error ? error.message : String(error));
  }
}
