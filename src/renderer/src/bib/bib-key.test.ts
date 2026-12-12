import { describe, expect, it } from "vitest";
import { isValidBibKey, rewriteBibKey } from "./bib-key";

describe("rewriteBibKey", () => {
  it("replaces only the entry key", () => {
    const bibtex = "@article{smith2020,\n  title = {smith2020, a study},\n}";
    expect(rewriteBibKey(bibtex, "smith20")).toBe(
      "@article{smith20,\n  title = {smith2020, a study},\n}",
    );
  });

  it("handles whitespace and parentheses", () => {
    expect(rewriteBibKey("@book ( old ,\n a = {b} )", "new")).toBe("@book ( new ,\n a = {b} )");
  });

  it("leaves text without an entry header unchanged", () => {
    expect(rewriteBibKey("not bibtex", "x")).toBe("not bibtex");
  });
});

describe("isValidBibKey", () => {
  it("rejects empty and unsafe keys", () => {
    expect(isValidBibKey("smith2020")).toBe(true);
    expect(isValidBibKey("a:b-c_d")).toBe(true);
    expect(isValidBibKey("")).toBe(false);
    expect(isValidBibKey("a b")).toBe(false);
    expect(isValidBibKey("a,b")).toBe(false);
  });
});
