import type { EditorState } from "@codemirror/state";

export interface LineRange {
  readonly from: number;
  readonly to: number;
}

export function revealedLines(state: EditorState, active: boolean): readonly LineRange[] {
  if (!active) {
    return [];
  }
  return state.selection.ranges.map(({ from, to }) => ({
    from: state.doc.lineAt(from).from,
    to: state.doc.lineAt(to).to,
  }));
}

export function isRevealed(lines: readonly LineRange[], from: number, to: number): boolean {
  return lines.some((line) => from <= line.to && to >= line.from);
}
