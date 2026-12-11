import { describe, expect, it } from "vitest";
import { parseRefs } from "./ref-chips";

describe("parseRefs", () => {
  it("marks the checked out branch as head", () => {
    expect(parseRefs(["HEAD -> main", "origin/main"])).toEqual([
      { kind: "head", label: "main" },
      { kind: "branch", label: "origin/main" },
    ]);
  });

  it("recognises tags and a detached head", () => {
    expect(parseRefs(["HEAD", "tag: v1.0"])).toEqual([
      { kind: "head", label: "HEAD" },
      { kind: "tag", label: "v1.0" },
    ]);
  });

  it("returns nothing for no refs", () => {
    expect(parseRefs([])).toEqual([]);
  });
});
