export interface InlineMathMatch {
  readonly end: number;
  readonly tex: string;
  readonly display: boolean;
}

export interface BlockMathMatch {
  readonly endLine: number;
  readonly tex: string;
}

const BLOCK_OPENING = /^ {0,3}\$\$/;

function inlineDisplay(text: string, pos: number): InlineMathMatch | null {
  const close = text.indexOf("$$", pos + 2);
  const tex = close === -1 ? "" : text.slice(pos + 2, close).trim();
  if (tex === "" || tex.includes("\n")) {
    return null;
  }
  return { end: close + 2, tex, display: true };
}

export function matchInlineMath(text: string, pos: number): InlineMathMatch | null {
  if (text[pos] !== "$") {
    return null;
  }
  if (text[pos + 1] === "$") {
    return inlineDisplay(text, pos);
  }
  if (/\s/.test(text[pos + 1] ?? " ")) {
    return null;
  }
  for (let index = pos + 1; index < text.length; index += 1) {
    const char = text[index];
    if (char === "\n") {
      return null;
    }
    if (char === "\\") {
      index += 1;
    } else if (char === "$") {
      const valid = !/\s/.test(text[index - 1] ?? "") && !/\d/.test(text[index + 1] ?? "");
      return valid ? { end: index + 1, tex: text.slice(pos + 1, index), display: false } : null;
    }
  }
  return null;
}

export function matchBlockMath(lines: readonly string[], start: number): BlockMathMatch | null {
  const first = lines[start] ?? "";
  const opening = BLOCK_OPENING.exec(first);
  if (opening === null || first.includes("$$", opening[0].length)) {
    return null;
  }
  const body = [first.slice(opening[0].length)];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = (lines[index] ?? "").trimEnd();
    if (line === "") {
      return null;
    }
    if (line.endsWith("$$")) {
      body.push(line.slice(0, -2));
      return { endLine: index, tex: body.join("\n").trim() };
    }
    body.push(line);
  }
  return null;
}
