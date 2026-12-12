import { describe, expect, it } from "vitest";
import { normalizeBibEntry } from "./normalize";

function fieldsOf(type: string, fields: Record<string, string>) {
  return normalizeBibEntry({ type, key: "k", fields }).fields;
}

describe("normalizeBibEntry", () => {
  it("drops url when doi is present and keeps it otherwise", () => {
    expect(fieldsOf("article", { doi: "10.1/x", url: "http://dx.doi.org/10.1/x" })).toEqual({
      doi: "10.1/x",
    });
    expect(fieldsOf("misc", { url: "https://a.org" })).toEqual({ url: "https://a.org" });
  });

  it("strips doi url prefixes", () => {
    expect(fieldsOf("misc", { doi: "https://doi.org/10.1/x" }).doi).toBe("10.1/x");
  });

  it("drops noisy fields", () => {
    const fields = fieldsOf("article", {
      abstract: "long",
      month: "jan",
      keywords: "a, b",
      file: "x.pdf",
      issn: "1234",
      isbn: "5678",
      publisher: "Elsevier",
      journal: "Nature",
    });
    expect(fields).toEqual({ journal: "Nature" });
  });

  it("keeps publisher and isbn for books", () => {
    expect(fieldsOf("book", { publisher: "MIT Press", isbn: "1", month: "may" })).toEqual({
      publisher: "MIT Press",
      isbn: "1",
    });
  });

  it("normalizes page ranges", () => {
    expect(fieldsOf("article", { pages: "100-110" }).pages).toBe("100--110");
    expect(fieldsOf("article", { pages: "100–110" }).pages).toBe("100--110");
    expect(fieldsOf("article", { pages: "100 --- 110" }).pages).toBe("100--110");
    expect(fieldsOf("article", { pages: "100--110" }).pages).toBe("100--110");
    expect(fieldsOf("article", { pages: "e12345" }).pages).toBe("e12345");
  });

  it("normalizes author separators", () => {
    expect(fieldsOf("article", { author: "Smith, J; Doe, A ;  Lee, B" }).author).toBe(
      "Smith, J and Doe, A and Lee, B",
    );
    expect(fieldsOf("article", { author: "Smith, J AND Doe, A" }).author).toBe(
      "Smith, J and Doe, A",
    );
  });

  it("keeps unicode in names", () => {
    expect(fieldsOf("article", { author: "Müller, Jürgen and Dvořák, A" }).author).toBe(
      "Müller, Jürgen and Dvořák, A",
    );
  });

  it("converts all-caps titles to title case", () => {
    expect(fieldsOf("article", { title: "THE ORIGIN OF SPECIES AND OTHER WORKS" }).title).toBe(
      "The Origin of Species and Other Works",
    );
  });

  it("protects acronyms and internal capitals", () => {
    expect(
      fieldsOf("article", { title: "Training BERT and PyTorch models on GPUs: a study" }).title,
    ).toBe("Training {BERT} and {PyTorch} models on {GPUs}: a study");
  });

  it("does not wrap ordinary or already protected words, math or commands", () => {
    expect(fieldsOf("article", { title: "Deep Learning with $\\mathbb{R}^N$" }).title).toBe(
      "Deep Learning with $\\mathbb{R}^N$",
    );
    expect(fieldsOf("article", { title: "A {GPU} Study of \\LaTeX" }).title).toBe(
      "A {GPU} Study of \\LaTeX",
    );
  });

  it("removes empty fields and lowercases the type", () => {
    const entry = normalizeBibEntry({ type: "ARTICLE", key: "k", fields: { note: "  " } });
    expect(entry.type).toBe("article");
    expect(entry.fields).toEqual({});
  });
});
