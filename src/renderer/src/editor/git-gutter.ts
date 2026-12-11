import {
  RangeSet,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
} from "@codemirror/state";
import { gutter, GutterMarker, type EditorView } from "@codemirror/view";
import type { GitLineChange, GitLineChangeKind } from "../../../shared/git";

export const setGitLineChanges = StateEffect.define<readonly GitLineChange[]>();

const PRECEDENCE: Record<GitLineChangeKind, number> = { deleted: 0, added: 1, modified: 2 };

export function lineMarkers(
  changes: readonly GitLineChange[],
  lineCount: number,
): ReadonlyMap<number, GitLineChangeKind> {
  const markers = new Map<number, GitLineChangeKind>();
  if (lineCount < 1) return markers;
  const place = (line: number, kind: GitLineChangeKind): void => {
    const existing = markers.get(line);
    if (existing === undefined || PRECEDENCE[kind] > PRECEDENCE[existing]) {
      markers.set(line, kind);
    }
  };
  for (const change of changes) {
    if (change.kind === "deleted") {
      place(Math.min(Math.max(change.startLine, 1), lineCount), "deleted");
      continue;
    }
    const last = Math.min(change.endLine, lineCount);
    for (let line = Math.max(change.startLine, 1); line <= last; line++) {
      place(line, change.kind);
    }
  }
  return markers;
}

class ChangeMarker extends GutterMarker {
  override readonly elementClass: string;

  constructor(readonly kind: GitLineChangeKind) {
    super();
    this.elementClass = `cm-git-${kind}`;
  }

  override eq(other: GutterMarker): boolean {
    return other instanceof ChangeMarker && other.kind === this.kind;
  }
}

const MARKERS: Record<GitLineChangeKind, ChangeMarker> = {
  added: new ChangeMarker("added"),
  modified: new ChangeMarker("modified"),
  deleted: new ChangeMarker("deleted"),
};

const EMPTY = RangeSet.empty as RangeSet<GutterMarker>;

function buildMarkers(state: EditorState, changes: readonly GitLineChange[]) {
  const ranges = [...lineMarkers(changes, state.doc.lines)]
    .sort(([first], [second]) => first - second)
    .map(([line, kind]) => MARKERS[kind].range(state.doc.line(line).from));
  return RangeSet.of<GutterMarker>(ranges);
}

const gitMarkersField = StateField.define<RangeSet<GutterMarker>>({
  create: () => EMPTY,
  update(markers, transaction) {
    let next = markers;
    if (transaction.docChanged) next = next.map(transaction.changes);
    for (const effect of transaction.effects) {
      if (effect.is(setGitLineChanges)) next = buildMarkers(transaction.state, effect.value);
    }
    return next;
  },
});

export function markedLines(state: EditorState): ReadonlyMap<number, GitLineChangeKind> {
  const lines = new Map<number, GitLineChangeKind>();
  const cursor = state.field(gitMarkersField).iter();
  while (cursor.value !== null) {
    if (cursor.value instanceof ChangeMarker) {
      lines.set(state.doc.lineAt(cursor.from).number, cursor.value.kind);
    }
    cursor.next();
  }
  return lines;
}

export function applyGitLineChanges(view: EditorView, changes: readonly GitLineChange[]): void {
  const next = lineMarkers(changes, view.state.doc.lines);
  const current = markedLines(view.state);
  const unchanged =
    next.size === current.size && [...next].every(([line, kind]) => current.get(line) === kind);
  if (!unchanged) view.dispatch({ effects: setGitLineChanges.of(changes) });
}

export function gitGutter(): Extension {
  return [
    gitMarkersField,
    gutter({
      class: "cm-git-gutter",
      markers: (view) => view.state.field(gitMarkersField),
      initialSpacer: () => MARKERS.added,
    }),
  ];
}
