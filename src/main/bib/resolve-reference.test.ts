import { describe, expect, it, vi } from "vitest";
import {
  BibResolveError,
  classifyReference,
  parseArxivAtom,
  resolveReference,
  type FetchFn,
} from "./resolve-reference";

const DOI_BIBTEX = `@article{Smith_2020,
  title={Deep Learning},
  volume={5},
  ISSN={1234-5678},
  url={http://dx.doi.org/10.1000/xyz123},
  DOI={10.1000/xyz123},
  journal={Nature},
  author={Smith, Jane and Doe, John},
  year={2020},
  month=jan,
  pages={1–10}
}`;

const ATOM = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom">
  <title>ArXiv Query</title>
  <entry>
    <id>http://arxiv.org/abs/2101.00001v2</id>
    <published>2021-01-01T00:00:00Z</published>
    <title>Attention &amp; Memory
      in Networks</title>
    <summary>Not needed.</summary>
    <author><name>Jane Q. Smith</name></author>
    <author><name>Cher</name></author>
    <arxiv:primary_category xmlns:arxiv="http://arxiv.org/schemas/atom" term="cs.LG" scheme="http://arxiv.org/schemas/atom"/>
  </entry>
</feed>`;

function respond(body: string, status = 200): FetchFn {
  return vi.fn(() => Promise.resolve(new Response(body, { status })));
}

describe("classifyReference", () => {
  it.each([
    ["10.1000/xyz123", "10.1000/xyz123"],
    ["  10.1000/xyz123  ", "10.1000/xyz123"],
    ["doi:10.1000/xyz123", "10.1000/xyz123"],
    ["DOI: 10.1000/xyz123", "10.1000/xyz123"],
    ["https://doi.org/10.1000/xyz123", "10.1000/xyz123"],
    ["http://dx.doi.org/10.1000/xyz123", "10.1000/xyz123"],
    ["doi.org/10.1000/xyz123", "10.1000/xyz123"],
    [
      "https://doi.org/10.1002/(SICI)1097-4571(199806)49:8%3C693::AID-ASI4%3E3.0.CO;2-O",
      "10.1002/(SICI)1097-4571(199806)49:8<693::AID-ASI4>3.0.CO;2-O",
    ],
    ["10.1000/xyz123.", "10.1000/xyz123"],
  ])("detects DOI %s", (input, doi) => {
    expect(classifyReference(input)).toEqual({ kind: "doi", doi });
  });

  it.each([
    ["2101.00001", "2101.00001"],
    ["2101.00001v2", "2101.00001v2"],
    ["1706.03762", "1706.03762"],
    ["arXiv:2101.00001", "2101.00001"],
    ["arxiv: 2101.00001v3", "2101.00001v3"],
    ["cs/0112017", "cs/0112017"],
    ["hep-th/9901001v1", "hep-th/9901001v1"],
    ["math.GT/0309136", "math.GT/0309136"],
    ["arXiv:cs/0112017", "cs/0112017"],
    ["https://arxiv.org/abs/2101.00001", "2101.00001"],
    ["http://arxiv.org/abs/2101.00001v2", "2101.00001v2"],
    ["https://arxiv.org/pdf/2101.00001.pdf", "2101.00001"],
    ["https://arxiv.org/pdf/2101.00001v2", "2101.00001v2"],
    ["arxiv.org/abs/hep-th/9901001", "hep-th/9901001"],
    ["https://www.arxiv.org/abs/2101.00001", "2101.00001"],
    ["https://arxiv.org/abs/2101.00001?context=cs", "2101.00001"],
  ])("detects arXiv %s", (input, id) => {
    expect(classifyReference(input)).toEqual({ kind: "arxiv", id });
  });

  it("treats the arXiv DOI as an arXiv reference", () => {
    expect(classifyReference("10.48550/arXiv.2101.00001")).toEqual({
      kind: "arxiv",
      id: "2101.00001",
    });
  });

  it("detects pasted BibTeX", () => {
    const text = "  @article{a, title={T}}  ";
    expect(classifyReference(text)).toEqual({ kind: "bibtex", text: text.trim() });
  });

  it.each(["", "   ", "hello world", "https://example.org/paper", "10.12/x", "2101", "abc/123"])(
    "rejects %j",
    (input) => {
      expect(classifyReference(input)).toBeNull();
    },
  );
});

describe("resolveReference", () => {
  it("fetches DOI BibTeX with the right request", async () => {
    const fetchFn = respond(DOI_BIBTEX);
    const result = await resolveReference("https://doi.org/10.1000/xyz123", fetchFn, {
      version: "2.3.4",
    });
    expect(result.kind).toBe("fetched");
    expect(result.entry.type).toBe("article");
    expect(result.entry.fields.doi).toBe("10.1000/xyz123");
    const [url, init] = vi.mocked(fetchFn).mock.calls[0] ?? [];
    expect(url).toBe("https://doi.org/10.1000/xyz123");
    expect(init?.redirect).toBe("follow");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Accept).toBe("application/x-bibtex");
    expect(headers["User-Agent"]).toBe("LatexEditor/2.3.4");
  });

  it("percent-encodes unusual DOI characters but keeps the slash", async () => {
    const fetchFn = respond(DOI_BIBTEX);
    await resolveReference("10.1000/a<b>c", fetchFn);
    expect(vi.mocked(fetchFn).mock.calls[0]?.[0]).toBe("https://doi.org/10.1000/a%3Cb%3Ec");
  });

  it("keeps pasted BibTeX raw", async () => {
    const fetchFn = respond("");
    const text = "@book{k1,\n  title = {{Raw} Title},\n}";
    const result = await resolveReference(text, fetchFn);
    expect(result).toMatchObject({ kind: "bibtex", raw: text });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("rejects pasted BibTeX that does not parse", async () => {
    await expect(resolveReference("@nonsense", respond(""))).rejects.toMatchObject({
      kind: "invalid",
    });
  });

  it("queries arXiv and builds a misc entry", async () => {
    const fetchFn = respond(ATOM);
    const result = await resolveReference("arXiv:2101.00001v2", fetchFn);
    expect(vi.mocked(fetchFn).mock.calls[0]?.[0]).toBe(
      "http://export.arxiv.org/api/query?id_list=2101.00001v2",
    );
    expect(result.entry).toEqual({
      type: "misc",
      key: "2101.00001v2",
      fields: {
        title: "Attention \\& Memory in Networks",
        eprint: "2101.00001v2",
        archiveprefix: "arXiv",
        url: "https://arxiv.org/abs/2101.00001v2",
        author: "Smith, Jane Q. and Cher",
        year: "2021",
        primaryclass: "cs.LG",
      },
    });
  });

  it("rejects unrecognized input", async () => {
    await expect(resolveReference("nothing", respond(""))).rejects.toMatchObject({
      kind: "unrecognized",
    });
  });

  it.each([
    [404, "notFound"],
    [429, "rateLimited"],
    [500, "invalid"],
  ])("maps status %i to %s", async (status, kind) => {
    await expect(resolveReference("10.1000/x1", respond("", status))).rejects.toMatchObject({
      kind,
    });
  });

  it("reports offline when the network fails", async () => {
    const fetchFn: FetchFn = () => Promise.reject(new TypeError("fetch failed"));
    await expect(resolveReference("10.1000/x1", fetchFn)).rejects.toMatchObject({
      kind: "offline",
    });
  });

  it("times out and aborts the request", async () => {
    const fetchFn: FetchFn = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("aborted", "AbortError"));
        });
      });
    await expect(resolveReference("10.1000/x1", fetchFn, { timeoutMs: 20 })).rejects.toBeInstanceOf(
      BibResolveError,
    );
    await expect(resolveReference("10.1000/x1", fetchFn, { timeoutMs: 20 })).rejects.toMatchObject({
      kind: "timeout",
    });
  });

  it("rejects an empty DOI response", async () => {
    await expect(resolveReference("10.1000/x1", respond("not bibtex"))).rejects.toMatchObject({
      kind: "invalid",
    });
  });
});

describe("parseArxivAtom", () => {
  it("reports a missing entry as not found", () => {
    expect(() => parseArxivAtom("<feed></feed>", "2101.00001")).toThrow(
      expect.objectContaining({ kind: "notFound" }) as Error,
    );
  });

  it("reports arXiv API errors as invalid", () => {
    const xml = `<feed><entry><id>http://arxiv.org/api/errors#bad</id><title>Error</title><summary>incorrect id format</summary></entry></feed>`;
    expect(() => parseArxivAtom(xml, "x")).toThrow(
      expect.objectContaining({ kind: "invalid", message: "incorrect id format" }) as Error,
    );
  });

  it("decodes numeric entities", () => {
    const xml = `<feed><entry><id>http://arxiv.org/abs/1</id><title>Caf&#233; &#x3b1;</title><author><name>A B</name></author></entry></feed>`;
    expect(parseArxivAtom(xml, "1").fields.title).toBe("Café α");
  });
});
