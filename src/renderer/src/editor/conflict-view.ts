import { presentableDiff } from "@codemirror/merge";
import {
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
  type Range,
  type StateCommand,
  type TransactionSpec,
} from "@codemirror/state";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";
import {
  parseConflicts,
  resolveBlock,
  type BlockChoice,
  type ConflictBlock,
  type TextRange,
} from "../../../shared/conflicts";

export const setConflictMode = StateEffect.define<number | null>();

const MAX_WORD_DIFF_LENGTH = 20000;
const OURS_LABEL = "This computer";
const THEIRS_LABEL = "Other machine";
const BLOCK_CHOICES: readonly (readonly [BlockChoice, string])[] = [
  ["ours", "Keep this computer"],
  ["theirs", "Keep other"],
  ["both", "Keep both"],
];

interface ConflictState {
  readonly markerSize: number | null;
  readonly blocks: readonly ConflictBlock[];
  readonly decorations: DecorationSet;
}

const NO_CONFLICTS: ConflictState = { markerSize: null, blocks: [], decorations: Decoration.none };

class ConflictBar extends WidgetType {
  constructor(
    private readonly label: string,
    private readonly blockFrom: number | null,
  ) {
    super();
  }

  override eq(other: ConflictBar): boolean {
    return other.label === this.label && other.blockFrom === this.blockFrom;
  }

  override toDOM(view: EditorView): HTMLElement {
    const bar = document.createElement("div");
    bar.className = "cm-conflict-bar";
    const label = bar.appendChild(document.createElement("span"));
    label.className = "cm-conflict-bar-label";
    label.textContent = this.label;
    if (this.blockFrom === null) return bar;
    for (const [choice, text] of BLOCK_CHOICES) {
      const button = bar.appendChild(document.createElement("button"));
      button.type = "button";
      button.className = "button";
      button.textContent = text;
      button.addEventListener("mousedown", (event) => {
        event.preventDefault();
      });
      button.addEventListener("click", () => {
        const block = conflictBlocks(view.state).find((each) => each.from === this.blockFrom);
        if (block !== undefined) view.dispatch(conflictResolution(view.state, block, choice));
      });
    }
    return bar;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

function barAt(position: number, label: string, blockFrom: number | null): Range<Decoration> {
  const widget = new ConflictBar(label, blockFrom);
  return Decoration.widget({ widget, block: true, side: -1 }).range(position);
}

function lineRanges(state: EditorState, range: TextRange, name: string): Range<Decoration>[] {
  const decorations: Range<Decoration>[] = [];
  let position = range.from;
  while (position < range.to) {
    const line = state.doc.lineAt(position);
    decorations.push(Decoration.line({ class: name }).range(line.from));
    position = line.to + 1;
  }
  return decorations;
}

function wordRanges(state: EditorState, block: ConflictBlock): Range<Decoration>[] {
  if (block.to - block.from > MAX_WORD_DIFF_LENGTH) return [];
  const ours = state.sliceDoc(block.ours.from, block.ours.to);
  const theirs = state.sliceDoc(block.theirs.from, block.theirs.to);
  const ourMark = Decoration.mark({ class: "cm-conflict-word-ours" });
  const theirMark = Decoration.mark({ class: "cm-conflict-word-theirs" });
  return presentableDiff(ours, theirs).flatMap((change) => [
    ...(change.toA > change.fromA
      ? [ourMark.range(block.ours.from + change.fromA, block.ours.from + change.toA)]
      : []),
    ...(change.toB > change.fromB
      ? [theirMark.range(block.theirs.from + change.fromB, block.theirs.from + change.toB)]
      : []),
  ]);
}

function blockRanges(state: EditorState, block: ConflictBlock): Range<Decoration>[] {
  const separator = (block.base ?? block.ours).to;
  const markers = [block.from, block.ours.to, separator, block.theirs.to];
  return [
    barAt(block.from, OURS_LABEL, block.from),
    barAt(separator, THEIRS_LABEL, null),
    ...[...new Set(markers)].map((position) =>
      Decoration.line({ class: "cm-conflict-marker" }).range(state.doc.lineAt(position).from),
    ),
    ...lineRanges(state, block.ours, "cm-conflict-ours"),
    ...(block.base === null ? [] : lineRanges(state, block.base, "cm-conflict-base")),
    ...lineRanges(state, block.theirs, "cm-conflict-theirs"),
    ...wordRanges(state, block),
  ];
}

function build(state: EditorState, markerSize: number | null): ConflictState {
  if (markerSize === null) return NO_CONFLICTS;
  const blocks = parseConflicts(state.doc.toString(), markerSize);
  const ranges = blocks.flatMap((block) => blockRanges(state, block));
  return { markerSize, blocks, decorations: Decoration.set(ranges, true) };
}

const conflictField = StateField.define<ConflictState>({
  create: () => NO_CONFLICTS,
  update(value, transaction) {
    let { markerSize } = value;
    for (const effect of transaction.effects) {
      if (effect.is(setConflictMode)) markerSize = effect.value;
    }
    if (markerSize === value.markerSize && !transaction.docChanged) return value;
    return build(transaction.state, markerSize);
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});

export function conflictBlocks(state: EditorState): readonly ConflictBlock[] {
  return state.field(conflictField, false)?.blocks ?? [];
}

export function conflictResolution(
  state: EditorState,
  block: ConflictBlock,
  choice: BlockChoice,
): TransactionSpec {
  return {
    changes: resolveBlock(state.doc.toString(), block, choice),
    selection: { anchor: block.from },
    userEvent: "input",
  };
}

function stepTo(
  pick: (blocks: readonly ConflictBlock[], head: number) => ConflictBlock | undefined,
): StateCommand {
  return ({ state, dispatch }) => {
    const target = pick(conflictBlocks(state), state.selection.main.head);
    if (target === undefined) return false;
    dispatch(
      state.update({
        selection: { anchor: target.from },
        scrollIntoView: true,
        userEvent: "select",
      }),
    );
    return true;
  };
}

export const nextConflict: StateCommand = stepTo(
  (blocks, head) => blocks.find((block) => block.from > head) ?? blocks[0],
);

export const previousConflict: StateCommand = stepTo(
  (blocks, head) => blocks.findLast((block) => block.from < head) ?? blocks.at(-1),
);

export const tint = (token: string, share: number) =>
  `color-mix(in srgb, var(${token}) ${String(share)}%, transparent)`;

const conflictTheme = EditorView.theme({
  ".cm-conflict-bar": {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "2px 8px",
    backgroundColor: "var(--hover)",
    border: "1px solid var(--hairline)",
    borderRadius: "var(--radius)",
    fontFamily: "var(--font-ui)",
    fontSize: "12px",
  },
  ".cm-conflict-bar-label": { color: "var(--muted)", marginRight: "auto" },
  ".cm-conflict-bar .button": { height: "22px", fontSize: "12px" },
  ".cm-conflict-ours": { backgroundColor: tint("--accent", 8) },
  ".cm-conflict-theirs": { backgroundColor: tint("--success", 8) },
  ".cm-conflict-base": { backgroundColor: "var(--active-line)" },
  ".cm-conflict-marker, .cm-conflict-marker span": { color: "var(--faint)" },
  ".cm-conflict-word-ours": { backgroundColor: tint("--accent", 22), borderRadius: "2px" },
  ".cm-conflict-word-theirs": { backgroundColor: tint("--success", 22), borderRadius: "2px" },
});

export function conflictExtension(): Extension {
  return [conflictField, conflictTheme];
}
