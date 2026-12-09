import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, parseSettings } from "./settings";

describe("parseSettings", () => {
  it("reads valid values", () => {
    expect(
      parseSettings(
        JSON.stringify({ rootFile: "thesis.tex", engine: "xelatex", autoCompile: false }),
      ),
    ).toEqual({ rootFile: "thesis.tex", engine: "xelatex", autoCompile: false });
  });

  it.each(["not json", "null", "[]", '"text"'])("falls back to defaults for %s", (json) => {
    expect(parseSettings(json)).toEqual(DEFAULT_SETTINGS);
  });

  it("ignores invalid fields individually", () => {
    expect(
      parseSettings(JSON.stringify({ rootFile: 3, engine: "context", autoCompile: "no" })),
    ).toEqual(DEFAULT_SETTINGS);
  });
});
