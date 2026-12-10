interface HighlightedTextProps {
  readonly text: string;
  readonly positions: readonly number[];
}

export function HighlightedText({ text, positions }: HighlightedTextProps) {
  const marked = new Set(positions);
  const runs: { readonly start: number; end: number; readonly marked: boolean }[] = [];
  for (let index = 0; index < text.length; index++) {
    const last = runs.at(-1);
    if (last?.marked === marked.has(index)) {
      last.end = index + 1;
    } else {
      runs.push({ start: index, end: index + 1, marked: marked.has(index) });
    }
  }
  return runs.map((run) =>
    run.marked ? (
      <mark key={run.start}>{text.slice(run.start, run.end)}</mark>
    ) : (
      text.slice(run.start, run.end)
    ),
  );
}
