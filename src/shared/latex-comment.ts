const UP_TO_COMMENT = /^(?:\\.|[^\\%])*%/;

export function commentStart(line: string): number | null {
  const match = UP_TO_COMMENT.exec(line);
  return match === null ? null : match[0].length - 1;
}
