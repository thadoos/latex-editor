import { EditorSelection, type StateCommand } from "@codemirror/state";

const BRACE_OR_ESCAPE = /\\[\s\S]|[{}]/g;

function isSingleCommand(text: string, open: string): boolean {
  if (!text.startsWith(open)) {
    return false;
  }
  const brace = open.length - 1;
  let depth = 0;
  for (const match of text.slice(brace).matchAll(BRACE_OR_ESCAPE)) {
    if (match[0] === "{") {
      depth += 1;
    } else if (match[0] === "}") {
      depth -= 1;
      if (depth === 0) {
        return brace + match.index === text.length - 1;
      }
    }
  }
  return false;
}

function toggleCommand(name: string): StateCommand {
  const open = `\\${name}{`;
  const close = "}";

  return ({ state, dispatch }) => {
    if (state.readOnly) {
      return false;
    }
    const changes = state.changeByRange(({ from, to, anchor, head }) => {
      const select = (start: number, end: number) =>
        anchor > head ? EditorSelection.range(end, start) : EditorSelection.range(start, end);
      const selected = state.sliceDoc(from, to);
      const outerFrom = from - open.length;
      const outerTo = to + close.length;

      if (
        outerFrom >= 0 &&
        outerTo <= state.doc.length &&
        isSingleCommand(state.sliceDoc(outerFrom, outerTo), open)
      ) {
        return {
          changes: [
            { from: outerFrom, to: from },
            { from: to, to: outerTo },
          ],
          range: select(outerFrom, to - open.length),
        };
      }

      if (isSingleCommand(selected, open)) {
        return {
          changes: [
            { from, to: from + open.length },
            { from: to - close.length, to },
          ],
          range: select(from, to - open.length - close.length),
        };
      }

      return {
        changes: [
          { from, insert: open },
          { from: to, insert: close },
        ],
        range: select(from + open.length, to + open.length),
      };
    });
    dispatch(state.update(changes, { scrollIntoView: true, userEvent: "input" }));
    return true;
  };
}

export const toggleBold = toggleCommand("textbf");

export const toggleItalic = toggleCommand("textit");

function countStars(text: string): { readonly leading: number; readonly trailing: number } {
  return {
    leading: /^\**/.exec(text)?.[0].length ?? 0,
    trailing: /\**$/.exec(text)?.[0].length ?? 0,
  };
}

function toggleStars(width: 1 | 2): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) {
      return false;
    }
    const changes = state.changeByRange(({ from, to, anchor, head }) => {
      const select = (start: number, end: number) =>
        anchor > head ? EditorSelection.range(end, start) : EditorSelection.range(start, end);
      const line = state.doc.lineAt(from);
      const before = countStars(state.sliceDoc(line.from, from)).trailing;
      const after = countStars(state.sliceDoc(to, state.doc.lineAt(to).to)).leading;
      const selected = countStars(state.sliceDoc(from, to));
      const inner = Math.min(selected.leading, selected.trailing, Math.floor((to - from) / 2));
      const outer = Math.min(before, after);
      const stars = inner + outer;
      const active = width === 2 ? stars >= 2 : stars % 2 === 1;

      if (!active) {
        const mark = "*".repeat(width);
        return {
          changes: [
            { from, insert: mark },
            { from: to, insert: mark },
          ],
          range: select(from + width, to + width),
        };
      }

      const inside = Math.min(inner, width);
      const outside = width - inside;
      return {
        changes: [
          { from: from - outside, to: from + inside },
          { from: to - inside, to: to + outside },
        ],
        range: select(from - outside, to - outside - 2 * inside),
      };
    });
    dispatch(state.update(changes, { scrollIntoView: true, userEvent: "input" }));
    return true;
  };
}

export const toggleMarkdownBold = toggleStars(2);

export const toggleMarkdownItalic = toggleStars(1);
