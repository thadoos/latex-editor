export function frontMatterEnd(lines: readonly string[]): number | null {
  if (lines[0]?.trimEnd() !== "---") {
    return null;
  }
  const end = lines.findIndex((line, index) => index > 0 && line.trimEnd() === "---");
  return end === -1 ? null : end;
}
