import { fuzzyMatch, needleOf } from "../search/rank-files";

export interface Filtered<Item> {
  readonly item: Item;
  readonly matches: readonly number[];
}

export function filterByQuery<Item>(
  items: readonly Item[],
  query: string,
  textOf: (item: Item) => string,
): Filtered<Item>[] {
  const needle = needleOf(query);
  if (needle === "") {
    return items.map((item) => ({ item, matches: [] }));
  }
  return items
    .flatMap((item) => {
      const match = fuzzyMatch(textOf(item), needle);
      return match === null ? [] : [{ item, match }];
    })
    .sort((a, b) => b.match.score - a.match.score)
    .map(({ item, match }) => ({ item, matches: match.positions }));
}
