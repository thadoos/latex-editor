import { describe, expect, it } from "vitest";
import { dedupeKey, makeKey } from "./make-key";

const none: ReadonlySet<string> = new Set();

describe("makeKey", () => {
  it("combines last name, year and first significant title word", () => {
    expect(
      makeKey({ author: "Smith, Jane and Doe, John", year: "2020", title: "Deep Learning" }, none),
    ).toBe("smith2020deep");
  });

  it("reads first-last author order", () => {
    expect(makeKey({ author: "Jane Q. Smith", year: "2020", title: "Nets" }, none)).toBe(
      "smith2020nets",
    );
  });

  it("skips stopwords", () => {
    expect(
      makeKey({ author: "Lee, A", year: "2018", title: "On the Origin of Species" }, none),
    ).toBe("lee2018origin");
    expect(makeKey({ author: "Lee, A", year: "2018", title: "A Study for the Ages" }, none)).toBe(
      "lee2018study",
    );
  });

  it("folds unicode names to ascii", () => {
    expect(makeKey({ author: "Müller, Hans", year: "2001", title: "Straße" }, none)).toBe(
      "muller2001strasse",
    );
    expect(makeKey({ author: "Łukasz Ørsted", year: "2001", title: "x" }, none)).toBe(
      "orsted2001x",
    );
    expect(makeKey({ author: "Dvořák, Antonín", year: "1893", title: "Symphony" }, none)).toBe(
      "dvorak1893symphony",
    );
  });

  it("strips spaces and punctuation from compound names", () => {
    expect(makeKey({ author: "van der Berg, Jan", year: "2000", title: "Maps" }, none)).toBe(
      "vanderberg2000maps",
    );
  });

  it("falls back when parts are missing", () => {
    expect(makeKey({}, none)).toBe("ref");
    expect(makeKey({ title: "Graphs" }, none)).toBe("graphs");
  });

  it("suffixes colliding keys", () => {
    const source = { author: "Smith, J", year: "2020", title: "Deep" };
    expect(makeKey(source, new Set(["smith2020deep"]))).toBe("smith2020deepa");
    expect(makeKey(source, new Set(["smith2020deep", "smith2020deepa"]))).toBe("smith2020deepb");
    expect(makeKey(source, new Set(["Smith2020Deep"]))).toBe("smith2020deepa");
  });
});

describe("dedupeKey", () => {
  it("keeps free keys and runs past z", () => {
    expect(dedupeKey("key", none)).toBe("key");
    const taken = new Set(["key"]);
    for (let code = 97; code <= 122; code++) {
      taken.add(`key${String.fromCharCode(code)}`);
    }
    expect(dedupeKey("key", taken)).toBe("keyaa");
  });
});
