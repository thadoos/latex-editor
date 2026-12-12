import type { ResolvedBibEntry, ResolveBibResult } from "../../../shared/api";
import type { DraftStorage } from "../git/git-store";

export type BibDraftStatus = "idle" | "resolving" | "resolved" | "error";

export interface BibDraftSnapshot {
  readonly input: string;
  readonly entry: ResolvedBibEntry | null;
  readonly key: string;
  readonly file: string | null;
  readonly status: BibDraftStatus;
  readonly error: string | null;
  readonly added: { readonly key: string } | null;
}

export type BibResolver = (input: string) => Promise<ResolveBibResult>;

export const BIB_DRAFT_KEY_PREFIX = "latexapp.bibDraft:";

const EMPTY: BibDraftSnapshot = {
  input: "",
  entry: null,
  key: "",
  file: null,
  status: "idle",
  error: null,
  added: null,
};

interface PersistedDraft {
  readonly input: string;
  readonly entry: ResolvedBibEntry | null;
  readonly key: string;
  readonly file: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isResolvedEntry(value: unknown): value is ResolvedBibEntry {
  return (
    isRecord(value) &&
    typeof value.key === "string" &&
    typeof value.bibtex === "string" &&
    typeof value.type === "string" &&
    typeof value.title === "string" &&
    typeof value.author === "string" &&
    typeof value.year === "string" &&
    (value.doi === undefined || typeof value.doi === "string") &&
    (value.duplicateOf === undefined || typeof value.duplicateOf === "string")
  );
}

function parsePersisted(raw: string | null): PersistedDraft | null {
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  const { input, entry, key, file } = parsed;
  if (typeof input !== "string" || typeof key !== "string") return null;
  if (entry !== null && !isResolvedEntry(entry)) return null;
  if (file !== null && typeof file !== "string") return null;
  return { input, entry, key, file };
}

export function hasBibDraft(snapshot: BibDraftSnapshot): boolean {
  return snapshot.input.trim() !== "" || snapshot.entry !== null;
}

export class BibDraftStore {
  readonly #storage: DraftStorage;
  readonly #listeners = new Set<() => void>();
  #snapshot: BibDraftSnapshot = EMPTY;
  #root: string | null = null;
  #requestId = 0;

  constructor(storage: DraftStorage) {
    this.#storage = storage;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  readonly getSnapshot = (): BibDraftSnapshot => this.#snapshot;

  bindRoot(root: string | null): void {
    if (root === this.#root) return;
    this.#root = root;
    this.#requestId += 1;
    const saved = root === null ? null : parsePersisted(this.#read(root));
    this.#snapshot =
      saved === null
        ? EMPTY
        : {
            ...EMPTY,
            input: saved.input,
            entry: saved.entry,
            key: saved.key,
            file: saved.file,
            status: saved.entry === null ? "idle" : "resolved",
          };
    this.#emit();
  }

  setInput(input: string): void {
    this.#requestId += 1;
    this.#update({ input, entry: null, key: "", status: "idle", error: null, added: null });
  }

  clearInput(): void {
    this.setInput("");
  }

  setKey(key: string): void {
    this.#update({ key });
  }

  setFile(file: string): void {
    this.#update({ file });
  }

  clear(): void {
    this.#requestId += 1;
    this.#snapshot = EMPTY;
    if (this.#root !== null) this.#remove(this.#root);
    this.#emit();
  }

  dismissAdded(): void {
    this.#update({ added: null });
  }

  completeAdd(key: string): void {
    this.#requestId += 1;
    const file = this.#snapshot.file;
    this.#snapshot = { ...EMPTY, file, added: { key } };
    this.#persist();
    this.#emit();
  }

  async resolve(resolver: BibResolver): Promise<void> {
    const input = this.#snapshot.input.trim();
    if (input === "" || this.#snapshot.status === "resolving") return;
    this.#requestId += 1;
    const requestId = this.#requestId;
    this.#update({ status: "resolving", error: null, added: null });
    const result = await resolver(input);
    if (requestId !== this.#requestId) return;
    if (result.ok) {
      this.#update({
        entry: result.entry,
        key: result.entry.key,
        status: "resolved",
        error: null,
      });
    } else {
      this.#update({ entry: null, key: "", status: "error", error: result.message });
    }
  }

  #update(patch: Partial<BibDraftSnapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...patch };
    this.#persist();
    this.#emit();
  }

  #persist(): void {
    if (this.#root === null) return;
    const { input, entry, key, file } = this.#snapshot;
    if (input === "" && entry === null) {
      this.#remove(this.#root);
      return;
    }
    const payload: PersistedDraft = { input, entry, key, file };
    try {
      this.#storage.set(`${BIB_DRAFT_KEY_PREFIX}${this.#root}`, JSON.stringify(payload));
    } catch {
      return;
    }
  }

  #read(root: string): string | null {
    try {
      return this.#storage.get(`${BIB_DRAFT_KEY_PREFIX}${root}`);
    } catch {
      return null;
    }
  }

  #remove(root: string): void {
    try {
      this.#storage.remove(`${BIB_DRAFT_KEY_PREFIX}${root}`);
    } catch {
      return;
    }
  }

  #emit(): void {
    for (const listener of this.#listeners) listener();
  }
}
