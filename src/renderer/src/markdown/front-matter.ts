const FENCE = "---";
const KEY = /^(?:"[^"]*"|'[^']*'|[^\s#"'-][^:]*):(?:\s|$)/;
const CONTINUATION = /^(?:\s|-(?:\s|$)|#|$)/;

export function frontMatterEnd(lines: readonly string[]): number | null {
  if (lines[0]?.trimEnd() !== FENCE || lines[1]?.trim() === "") {
    return null;
  }
  const end = lines.findIndex((line, index) => index > 0 && line.trimEnd() === FENCE);
  if (end === -1) {
    return null;
  }
  const body = lines.slice(1, end).map((line) => line.trimEnd());
  const first = body.find((line) => !line.startsWith("#"));
  const startsWithKey = first === undefined || KEY.test(first);
  const isYaml = body.every((line) => KEY.test(line) || CONTINUATION.test(line));
  return startsWithKey && isYaml ? end : null;
}
