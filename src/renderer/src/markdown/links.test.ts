import { describe, expect, it } from "vitest";
import { isExternalUrl } from "../../../shared/external-url";
import { headingLine, resolveLink } from "./links";

describe("resolveLink", () => {
  it("resolves project paths relative to the file", () => {
    expect(resolveLink("notes/a.md", "../img/my%20pic.png")).toEqual({
      kind: "file",
      path: "img/my pic.png",
      slug: null,
    });
    expect(resolveLink("a.md", "my pic.png")).toEqual({
      kind: "file",
      path: "my pic.png",
      slug: null,
    });
    expect(resolveLink("a.md", "caf%C3%A9.md")).toEqual({
      kind: "file",
      path: "café.md",
      slug: null,
    });
    expect(resolveLink("notes/a.md", "/b.md#Intro")).toEqual({
      kind: "file",
      path: "b.md",
      slug: "Intro",
    });
  });

  it("classifies anchors and web links", () => {
    expect(resolveLink("a.md", "#top")).toEqual({ kind: "anchor", slug: "top" });
    expect(resolveLink("a.md", "https://x.org")).toEqual({
      kind: "external",
      url: "https://x.org",
    });
  });

  it.each([
    "../../etc/passwd",
    "%2e%2e/x",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "//x.org",
    "",
  ])("blocks %s", (href) => {
    expect(resolveLink("a.md", href)).toEqual({ kind: "blocked" });
  });
});

describe("headingLine", () => {
  it("finds a heading by slug, counting duplicates", () => {
    const text = "# A b\n\ntext\n\n## A b";

    expect(headingLine(text, "a-b")).toBe(1);
    expect(headingLine(text, "a-b-1")).toBe(5);
    expect(headingLine(text, "nope")).toBeNull();
  });
});

describe("isExternalUrl", () => {
  it("allows only web and mail addresses", () => {
    expect(isExternalUrl("mailto:a@b.co")).toBe(true);
    expect(isExternalUrl("HTTP://x.org")).toBe(true);
    expect(isExternalUrl("file:///x")).toBe(false);
    expect(isExternalUrl("not a url")).toBe(false);
  });
});
