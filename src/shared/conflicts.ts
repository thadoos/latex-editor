import { isEditable } from "./file-types";
import type { GitConflict, GitConflictChoice, GitConflictCode } from "./git";

export const DEFAULT_MARKER_SIZE = 7;

export interface TextRange {
  readonly from: number;
  readonly to: number;
}

export interface ConflictBlock {
  readonly from: number;
  readonly to: number;
  readonly ours: TextRange;
  readonly base: TextRange | null;
  readonly theirs: TextRange;
}

export type BlockChoice = "ours" | "theirs" | "both";

type MarkerKind = "<" | "|" | "=" | ">";

interface MarkerLine extends TextRange {
  readonly kind: MarkerKind;
}

interface OpenBlock {
  readonly from: number;
  readonly oursFrom: number;
  base: MarkerLine | null;
  separator: MarkerLine | null;
}

const MARKER_KINDS: readonly MarkerKind[] = ["<", "|", "=", ">"];

function markerKind(line: string, markerSize: number): MarkerKind | null {
  if (line.length < markerSize) return null;
  const kind = MARKER_KINDS.find((candidate) => line.startsWith(candidate.repeat(markerSize)));
  if (!kind) return null;
  const rest = line.slice(markerSize);
  const isLabelled = kind !== "=" && rest.startsWith(" ");
  return rest === "" || rest === "\r" || isLabelled ? kind : null;
}

function* markerLines(text: string, markerSize: number): Generator<MarkerLine> {
  let from = 0;
  while (from < text.length) {
    const newline = text.indexOf("\n", from);
    const end = newline === -1 ? text.length : newline;
    const to = newline === -1 ? text.length : newline + 1;
    const kind = markerKind(text.slice(from, end), markerSize);
    if (kind) yield { kind, from, to };
    from = to;
  }
}

export function parseConflicts(text: string, markerSize = DEFAULT_MARKER_SIZE): ConflictBlock[] {
  const blocks: ConflictBlock[] = [];
  let open: OpenBlock | null = null;
  for (const line of markerLines(text, markerSize)) {
    if (line.kind === "<") {
      open = { from: line.from, oursFrom: line.to, base: null, separator: null };
    } else if (!open) {
      continue;
    } else if (line.kind === "|" && !open.base && !open.separator) {
      open.base = line;
    } else if (line.kind === "=" && !open.separator) {
      open.separator = line;
    } else {
      if (line.kind === ">" && open.separator) {
        const { base, separator } = open;
        blocks.push({
          from: open.from,
          to: line.to,
          ours: { from: open.oursFrom, to: (base ?? separator).from },
          base: base && { from: base.to, to: separator.from },
          theirs: { from: separator.to, to: line.from },
        });
      }
      open = null;
    }
  }
  return blocks;
}

export function hasConflictMarkers(text: string, markerSize = DEFAULT_MARKER_SIZE): boolean {
  for (const line of markerLines(text, markerSize)) {
    if (line.kind !== "=") return true;
  }
  return false;
}

export function resolveBlock(
  text: string,
  block: ConflictBlock,
  choice: BlockChoice,
): { readonly from: number; readonly to: number; readonly insert: string } {
  const ours = text.slice(block.ours.from, block.ours.to);
  const theirs = text.slice(block.theirs.from, block.theirs.to);
  const insert = { ours, theirs, both: ours + theirs }[choice];
  return { from: block.from, to: block.to, insert };
}

const WHOLE_FILE_CHOICES: Record<GitConflictCode, readonly GitConflictChoice[]> = {
  UU: ["ours", "theirs"],
  AA: ["ours", "theirs"],
  UD: ["ours", "delete"],
  AU: ["ours", "delete"],
  DU: ["theirs", "delete"],
  UA: ["theirs", "delete"],
  DD: ["delete"],
};

export function conflictChoices(code: GitConflictCode): readonly GitConflictChoice[] {
  return WHOLE_FILE_CHOICES[code];
}

export function needsWholeFileChoice(path: string, conflict: GitConflict): boolean {
  if (conflict.resolution === "terminal") return false;
  return conflict.resolution === "choose" || !isEditable(path);
}
