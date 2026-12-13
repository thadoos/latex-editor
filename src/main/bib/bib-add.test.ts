import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeProject } from "../test-support";
import { parseBib } from "../project/bib-parser";
import { ProjectSession } from "../project/session";
import { addBibEntry, resolveBibEntry } from "./bib-add";
import type { FetchFn } from "./resolve-reference";

const sessions: ProjectSession[] = [];

afterEach(() => {
  for (const session of sessions.splice(0)) {
    session.close();
  }
});

async function openProject(files: Record<string, string>) {
  const root = await makeProject(files);
  const session = await ProjectSession.open(root, () => Promise.resolve(null), {
    compileState: vi.fn(),
    treeChanged: vi.fn(),
    fileChanged: vi.fn(),
    sourcesChanged: vi.fn(),
    nameChanged: vi.fn(),
  });
  sessions.push(session);
  return { root, session };
}

const ENTRY = "@article{smith2020deep,\n  title = {Deep}\n}\n";

describe("addBibEntry", () => {
  it("appends with a single blank line and a trailing newline", async () => {
    const { root, session } = await openProject({ "refs.bib": "@book{a,\n  title = {A}\n}\n\n\n" });
    const result = await addBibEntry(session, { file: "refs.bib", bibtex: ENTRY });
    expect(result).toEqual({ ok: true, key: "smith2020deep" });
    expect(await readFile(join(root, "refs.bib"), "utf8")).toBe(
      "@book{a,\n  title = {A}\n}\n\n@article{smith2020deep,\n  title = {Deep}\n}\n",
    );
  });

  it("writes straight into an empty file", async () => {
    const { root, session } = await openProject({ "refs.bib": "" });
    await addBibEntry(session, { file: "refs.bib", bibtex: ENTRY });
    expect(await readFile(join(root, "refs.bib"), "utf8")).toBe(ENTRY);
  });

  it("creates the file when it does not exist", async () => {
    const { root, session } = await openProject({ "main.tex": "x" });
    const result = await addBibEntry(session, { file: "references.bib", bibtex: ENTRY });
    expect(result.ok).toBe(true);
    expect(await readFile(join(root, "references.bib"), "utf8")).toBe(ENTRY);
  });

  it("creates the file inside an existing subfolder", async () => {
    const { root, session } = await openProject({ "bib/keep.txt": "x" });
    const result = await addBibEntry(session, { file: "bib/references.bib", bibtex: ENTRY });
    expect(result.ok).toBe(true);
    expect(await readFile(join(root, "bib", "references.bib"), "utf8")).toBe(ENTRY);
  });

  it("fails when the folder does not exist", async () => {
    const { session } = await openProject({ "main.tex": "x" });
    const result = await addBibEntry(session, { file: "nope/references.bib", bibtex: ENTRY });
    expect(result).toMatchObject({ ok: false, kind: "error" });
  });

  it("rejects non-bib files and paths outside the project", async () => {
    const { root, session } = await openProject({ "main.tex": "x" });
    expect(await addBibEntry(session, { file: "main.tex", bibtex: ENTRY })).toMatchObject({
      ok: false,
      kind: "invalid",
    });
    expect(await addBibEntry(session, { file: "../evil.bib", bibtex: ENTRY })).toMatchObject({
      ok: false,
      kind: "error",
    });
    expect(await addBibEntry(session, { file: "/tmp/evil.bib", bibtex: ENTRY })).toMatchObject({
      ok: false,
    });
    expect(await readFile(join(root, "main.tex"), "utf8")).toBe("x");
  });

  it("rejects text without a BibTeX entry", async () => {
    const { session } = await openProject({ "refs.bib": "" });
    expect(await addBibEntry(session, { file: "refs.bib", bibtex: "hello" })).toMatchObject({
      ok: false,
      kind: "invalid",
    });
  });

  it("refuses a key already present in the file", async () => {
    const { session } = await openProject({ "refs.bib": ENTRY });
    expect(await addBibEntry(session, { file: "refs.bib", bibtex: ENTRY })).toMatchObject({
      ok: false,
      kind: "duplicate",
    });
  });

  it("reports a conflict when the file changed after it was read", async () => {
    const { root, session } = await openProject({ "refs.bib": "@book{a,\n  title = {A}\n}\n" });
    const racing = {
      root: session.root,
      createEntry: session.createEntry.bind(session),
      writeFile: session.writeFile.bind(session),
      readFile: async (path: string) => {
        const text = await session.readFile(path);
        await writeFile(join(root, path), `${text}\n% edited elsewhere\n`);
        return text;
      },
    };
    const result = await addBibEntry(racing, { file: "refs.bib", bibtex: ENTRY });
    expect(result).toMatchObject({ ok: false, kind: "conflict" });
    expect(await readFile(join(root, "refs.bib"), "utf8")).toContain("edited elsewhere");
  });

  it("works for a nested existing file", async () => {
    const { root, session } = await openProject({ "bib/refs.bib": "" });
    await mkdir(join(root, "bib"), { recursive: true });
    expect(await addBibEntry(session, { file: "bib/refs.bib", bibtex: ENTRY })).toEqual({
      ok: true,
      key: "smith2020deep",
    });
  });
});

const DOI_BIBTEX = `@article{Smith_2020,
  title={Deep Learning with BERT},
  url={http://dx.doi.org/10.1000/xyz123},
  DOI={10.1000/xyz123},
  journal={Nature},
  author={Smith, Jane and Doe, John},
  year={2020},
  pages={1-10}
}`;

function respond(body: string): FetchFn {
  return () => Promise.resolve(new Response(body));
}

describe("resolveBibEntry", () => {
  it("builds a normalized entry with a generated key", async () => {
    const result = await resolveBibEntry("10.1000/xyz123", [], respond(DOI_BIBTEX));
    expect(result).toEqual({
      ok: true,
      entry: {
        key: "smith2020deep",
        bibtex: [
          "@article{smith2020deep,",
          "  author = {Smith, Jane and Doe, John},",
          "  title = {Deep Learning with {BERT}},",
          "  journal = {Nature},",
          "  year = {2020},",
          "  pages = {1--10},",
          "  doi = {10.1000/xyz123}",
          "}",
          "",
        ].join("\n"),
        type: "article",
        title: "Deep Learning with {BERT}",
        author: "Smith, Jane and Doe, John",
        year: "2020",
        doi: "10.1000/xyz123",
      },
    });
  });

  it("suffixes the generated key against existing keys", async () => {
    const existing = parseBib("@misc{smith2020deep, title={Other}}");
    const result = await resolveBibEntry("10.1000/xyz123", existing, respond(DOI_BIBTEX));
    expect(result).toMatchObject({ ok: true, entry: { key: "smith2020deepa" } });
  });

  it("flags duplicates by DOI", async () => {
    const existing = parseBib(
      "@article{old, title={Different}, doi={https://doi.org/10.1000/XYZ123}}",
    );
    const result = await resolveBibEntry("10.1000/xyz123", existing, respond(DOI_BIBTEX));
    expect(result).toMatchObject({ ok: true, entry: { duplicateOf: "old" } });
  });

  it("flags duplicates by normalized title", async () => {
    const existing = parseBib("@article{old, title={Deep learning with {BERT}!}}");
    const result = await resolveBibEntry("10.1000/xyz123", existing, respond(DOI_BIBTEX));
    expect(result).toMatchObject({ ok: true, entry: { duplicateOf: "old" } });
  });

  it("flags duplicates by eprint ignoring versions", async () => {
    const atom = `<feed><entry><id>http://arxiv.org/abs/2101.00001v2</id><published>2021-01-01T00:00:00Z</published><title>Fresh Idea</title><author><name>Ann Lee</name></author></entry></feed>`;
    const existing = parseBib("@misc{prev, title={Unrelated}, eprint={2101.00001v1}}");
    const result = await resolveBibEntry("arXiv:2101.00001v2", existing, respond(atom));
    expect(result).toMatchObject({
      ok: true,
      entry: { key: "lee2021fresh", type: "misc", duplicateOf: "prev" },
    });
  });

  it("keeps pasted BibTeX verbatim and dedupes its key", async () => {
    const pasted = "@book{k1,\n  title = {{Raw} Title},\n  author = {Doe, A}\n}";
    const existing = parseBib("@misc{k1, title={Other}}");
    const result = await resolveBibEntry(pasted, existing, respond(""));
    expect(result).toMatchObject({
      ok: true,
      entry: {
        key: "k1a",
        type: "book",
        bibtex: "@book{k1a,\n  title = {{Raw} Title},\n  author = {Doe, A}\n}\n",
      },
    });
  });

  it("returns typed errors instead of throwing", async () => {
    expect(await resolveBibEntry("what", [], respond(""))).toMatchObject({
      ok: false,
      kind: "unrecognized",
    });
    const offline: FetchFn = () => Promise.reject(new TypeError("down"));
    expect(await resolveBibEntry("10.1000/x1", [], offline)).toMatchObject({
      ok: false,
      kind: "offline",
    });
  });
});
