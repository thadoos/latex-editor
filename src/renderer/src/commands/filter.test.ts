import { describe, expect, it } from "vitest";
import { filterByQuery } from "./filter";

const labels = (query: string, items: readonly string[]) =>
  filterByQuery(items, query, (item) => item).map((result) => result.item);

describe("filterByQuery", () => {
  it("returns everything in the original order for an empty query", () => {
    expect(filterByQuery(["Compile", "Clean"], "", (item) => item)).toEqual([
      { item: "Compile", matches: [] },
      { item: "Clean", matches: [] },
    ]);
  });

  it("drops items that do not contain the query as a subsequence", () => {
    expect(labels("xyz", ["Compile"])).toEqual([]);
  });

  it("matches scattered characters regardless of case", () => {
    expect(labels("TS", ["Toggle Sidebar", "Compile"])).toEqual(["Toggle Sidebar"]);
  });

  it("ignores spaces in the query", () => {
    expect(labels("t s", ["Toggle Sidebar"])).toEqual(["Toggle Sidebar"]);
  });

  it("ranks contiguous characters above scattered ones", () => {
    expect(labels("main", ["m-a-i-n", "xmain"])).toEqual(["xmain", "m-a-i-n"]);
  });

  it("reports the matched positions in the item's text", () => {
    const theme = { label: "Theme" };

    expect(filterByQuery([theme], "HEM", (item) => item.label)).toEqual([
      { item: theme, matches: [1, 2, 3] },
    ]);
  });
});
