import type { Text } from "@codemirror/state";

export interface PdfTextHint {
  readonly before: string;
  readonly after: string;
}

export interface WordRange {
  readonly from: number;
  readonly to: number;
}

interface Word extends WordRange {
  readonly key: string;
}

const WORD = /[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu;
const LINE_BREAK_HYPHEN = /^[-‐]\n$/;
const UNPRINTED_SOURCE = [
  /(?<!\\)%.*/g,
  /\\hyperref\[[^\]]*\]/g,
  /\\(?:label|[a-z]*ref|[a-z]*cite[a-z]*|begin|end|input|include|includegraphics|usepackage)\*?(?:\[[^\]]*\])*\{[^}]*\}/gi,
  /(?<!\\)\\[a-z@]+\*?/gi,
];
const LINE_WINDOW = 25;
const CONTEXT_WORDS = 6;
const CONTEXT_REACH = 10;
const MIN_CONFIDENT_SCORE = 2;
const CONFIDENT_SHARE = 0.5;
const NEARBY_LINES = 2;

function wordsIn(text: string, offset: number): Word[] {
  return Array.from(text.matchAll(WORD), (match) => ({
    key: match[0].normalize("NFKC").toLowerCase().replaceAll("’", "'"),
    from: offset + match.index,
    to: offset + match.index + match[0].length,
  }));
}

function joinHyphenated(words: readonly Word[], text: string): Word[] {
  const joined: Word[] = [];
  for (const word of words) {
    const previous = joined.at(-1);
    if (previous !== undefined && LINE_BREAK_HYPHEN.test(text.slice(previous.to, word.from))) {
      joined[joined.length - 1] = {
        key: previous.key + word.key,
        from: previous.from,
        to: word.to,
      };
    } else {
      joined.push(word);
    }
  }
  return joined;
}

function printedPart(line: string): string {
  return UNPRINTED_SOURCE.reduce(
    (text, pattern) => text.replace(pattern, (match) => " ".repeat(match.length)),
    line,
  );
}

function sourceWords(doc: Text, line: number): Word[] {
  const first = Math.max(line - LINE_WINDOW, 1);
  const last = Math.min(line + LINE_WINDOW, doc.lines);
  return Array.from({ length: last - first + 1 }, (_, index) => doc.line(first + index)).flatMap(
    ({ from, text }) => wordsIn(printedPart(text), from),
  );
}

function sharedInOrder(left: readonly Word[], right: readonly Word[]): number {
  let row: number[] = [];
  for (const { key } of left) {
    const next: number[] = [];
    right.forEach((word, index) => {
      next.push(
        word.key === key
          ? (row[index - 1] ?? 0) + 1
          : Math.max(row[index] ?? 0, next[index - 1] ?? 0),
      );
    });
    row = next;
  }
  return row.at(-1) ?? 0;
}

function bestMatch(
  doc: Text,
  line: number,
  pdf: readonly Word[],
  caret: number,
  source: readonly Word[],
): WordRange | null {
  const at = pdf.findIndex((word) => word.from <= caret && caret <= word.to);
  const clicked = pdf[at];
  if (clicked === undefined) {
    return null;
  }
  const before = pdf.slice(Math.max(at - CONTEXT_WORDS, 0), at);
  const after = pdf.slice(at + 1, at + 1 + CONTEXT_WORDS);
  const confidentScore = Math.max(
    Math.ceil((before.length + after.length) * CONFIDENT_SHARE),
    MIN_CONFIDENT_SCORE,
  );
  const [best] = source
    .flatMap((word, index) => {
      if (word.key !== clicked.key) {
        return [];
      }
      const score =
        sharedInOrder(before, source.slice(Math.max(index - CONTEXT_REACH, 0), index)) +
        sharedInOrder(after, source.slice(index + 1, index + 1 + CONTEXT_REACH));
      const distance = Math.abs(doc.lineAt(word.from).number - line);
      return [{ from: word.from, to: word.to, score, distance }];
    })
    .sort((left, right) => right.score - left.score || left.distance - right.distance);
  if (best === undefined || (best.score < confidentScore && best.distance > NEARBY_LINES)) {
    return null;
  }
  return { from: best.from, to: best.to };
}

export function locateWord(doc: Text, line: number, hint: PdfTextHint): WordRange | null {
  const reported = Math.min(Math.max(line, 1), doc.lines);
  const text = hint.before + hint.after;
  const caret = hint.before.length;
  const pdf = wordsIn(text, 0);
  const source = sourceWords(doc, reported);
  return (
    bestMatch(doc, reported, joinHyphenated(pdf, text), caret, source) ??
    bestMatch(doc, reported, pdf, caret, source)
  );
}
