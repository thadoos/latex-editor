export interface LineBlock {
  readonly line: number;
  readonly top: number;
}

export function lineForOffset(blocks: readonly LineBlock[], scrollTop: number): number {
  return blocks.findLast((block) => block.top <= scrollTop + 1)?.line ?? 1;
}

export function offsetForLine(blocks: readonly LineBlock[], line: number): number {
  return blocks.findLast((block) => block.line <= line)?.top ?? 0;
}
