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
