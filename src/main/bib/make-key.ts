const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "on",
  "of",
  "for",
  "and",
  "or",
  "in",
  "to",
  "with",
  "by",
  "at",
  "from",
  "as",
  "is",
  "are",
  "its",
  "via",
  "using",
  "towards",
  "toward",
]);

const LETTER_FOLDS: Readonly<Record<string, string>> = {
  ß: "ss",
  ø: "o",
  æ: "ae",
  œ: "oe",
  đ: "d",
  ł: "l",
  ð: "d",
  þ: "th",
  ı: "i",
};

export interface KeySource {
  readonly author?: string | undefined;
  readonly year?: string | undefined;
  readonly title?: string | undefined;
}

export function foldToAscii(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[ßøæœđłðþı]/g, (letter) => LETTER_FOLDS[letter] ?? letter);
}

function alphanumeric(text: string): string {
  return foldToAscii(text).replace(/[^a-z0-9]/g, "");
}

function lastName(author: string | undefined): string {
  const first = (author ?? "").split(/\s+and\s+/i)[0] ?? "";
  const comma = first.indexOf(",");
  if (comma !== -1) {
    return alphanumeric(first.slice(0, comma));
  }
  const words = first.trim().split(/\s+/);
  return alphanumeric(words[words.length - 1] ?? "");
}

function firstTitleWord(title: string | undefined): string {
  for (const word of (title ?? "").split(/[^\p{L}\p{N}]+/u)) {
    const folded = alphanumeric(word);
    if (folded !== "" && !STOPWORDS.has(folded)) {
      return folded;
    }
  }
  return "";
}

function yearDigits(year: string | undefined): string {
  return /\d{4}/.exec(year ?? "")?.[0] ?? "";
}

function letterSuffix(index: number): string {
  let suffix = "";
  let remaining = index;
  do {
    suffix = String.fromCharCode(97 + (remaining % 26)) + suffix;
    remaining = Math.floor(remaining / 26) - 1;
  } while (remaining >= 0);
  return suffix;
}

export function dedupeKey(base: string, existing: ReadonlySet<string>): string {
  const taken = new Set([...existing].map((key) => key.toLowerCase()));
  if (!taken.has(base.toLowerCase())) {
    return base;
  }
  for (let index = 0; ; index++) {
    const candidate = `${base}${letterSuffix(index)}`;
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
}

export function makeKey(source: KeySource, existing: ReadonlySet<string>): string {
  const base = `${lastName(source.author)}${yearDigits(source.year)}${firstTitleWord(source.title)}`;
  return dedupeKey(base === "" ? "ref" : base, existing);
}
