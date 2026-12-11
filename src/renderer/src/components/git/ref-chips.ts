export type RefChipKind = "head" | "branch" | "tag";

export interface RefChip {
  readonly kind: RefChipKind;
  readonly label: string;
}

const HEAD_PREFIX = "HEAD -> ";
const TAG_PREFIX = "tag: ";

function parseRef(ref: string): RefChip {
  if (ref === "HEAD") return { kind: "head", label: "HEAD" };
  if (ref.startsWith(HEAD_PREFIX)) return { kind: "head", label: ref.slice(HEAD_PREFIX.length) };
  if (ref.startsWith(TAG_PREFIX)) return { kind: "tag", label: ref.slice(TAG_PREFIX.length) };
  return { kind: "branch", label: ref };
}

export function parseRefs(refs: readonly string[]): readonly RefChip[] {
  return refs.map(parseRef);
}
