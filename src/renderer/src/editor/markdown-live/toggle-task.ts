import type { EditorState, TransactionSpec } from "@codemirror/state";

export function toggleTask(state: EditorState, position: number): TransactionSpec | null {
  const marker = state.sliceDoc(position, position + 3);
  if (state.readOnly || !/^\[[ xX]\]$/.test(marker)) {
    return null;
  }
  const insert = marker === "[ ]" ? "x" : " ";
  return { changes: { from: position + 1, to: position + 2, insert }, userEvent: "input" };
}
