# Markdown Support Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give `.md` files Source, Live (Obsidian-style) and Reading modes.

**Architecture:** `#createState` picks a LaTeX or Markdown editor setup by file type. Reading renders HTML with markdown-it; Live is CodeMirror decorations from the lezer syntax tree. Math rules, link resolution, image loading, code highlighting and element CSS are shared by both.

**Tech Stack:** CodeMirror 6, `@codemirror/lang-markdown`, `@lezer/markdown`, `markdown-it`, KaTeX, React 19, Electron, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-13-markdown-support-design.md`

## Global Constraints

- No code comments (enforced by `eslint-rules/no-comments.js`). Never add lint disables.
- New renderer packages go in `devDependencies`, pinned exactly: `npm install -D -E <pkg>`.
- `.tex` and every other non-`.md` file behave exactly as before.
- Sandbox and CSP are not weakened (`src/main/csp.ts` is not edited).
- Rendering never changes the file's text.
- A single newline renders as a line break, in both Reading and Live.
- markdown-it `html: false`; KaTeX `trust: false`.
- External schemes: `http`, `https`, `mailto` only.
- Image types: png, jpg, gif, webp, svg (and `jpeg`). Remote images stay blocked and show alt text.
- There is no DOM test environment: put logic in pure functions and test those.
- Work on `main`, no new branches. Commit messages have no co-author line.
- `npm run check` passes at the end of every task.

## Review Focus

- Paths with spaces or non-ASCII (`my%20pic.png`, `<my pic.png>`) resolve to the real file. Test in Task 4.
- Unclosed fence or `$$` while typing: the rest of the document stays readable and editable. Test in Tasks 3 and 8.
- A table or `$$` inside a quote or list: stays as source in Live, never hides neighbouring text. Test in Task 8.
- Front matter versus a plain `---` rule: only a closed block at line 1 is front matter. Test in Task 2.
- File changed on disk while in Reading, including an inactive tab: the view updates. Test in Task 6.

---

All renderer paths below are under `src/renderer/src/`.

### Task 1: Markdown editor setup

**Files:**

- Create: `markdown/code-language.ts`, `editor/markdown-extensions.ts`, `editor/markdown-extensions.test.ts`
- Modify: `src/shared/file-types.ts`, `editor/latex-extensions.ts`, `editor/text-style.ts`, `editor/diff-theme.ts`, `components/git/DiffView.tsx`, `workspace/tab-labels.ts`, `workspace/workspace.ts`, `commands/actions.ts`, `components/PreviewPane.tsx`

**Interfaces:**

- Produces:
  - `isMarkdown(path: string): boolean` in `file-types.ts`
  - `codeLanguage(info: string): Language | null` (built from `@codemirror/legacy-modes`: tex/latex, python, js, ts, json, sh/bash, c, cpp, java, yaml)
  - `editorExtensions(hooks: EditorHooks, vimMode: boolean, locked: boolean, profile: LanguageProfile): Extension[]`, where `LanguageProfile = { language: Extension; extras: Extension; bold: StateCommand; italic: StateCommand }`
  - `createMarkdownState(text: string, hooks: EditorHooks, vimMode: boolean, locked: boolean): EditorState`
  - `toggleMarkdownBold`, `toggleMarkdownItalic: StateCommand`
  - `diffExtensions(path: string): Extension`
  - `canSyncToPdf(path: string): boolean`

- [ ] **Step 1: Write the failing tests**

```ts
function run(command: StateCommand, doc: string, from: number, to: number): string {
  let state = EditorState.create({ doc, selection: { anchor: from, head: to } });
  command({ state, dispatch: (tr) => (state = tr.state) });
  return state.doc.toString();
}

it("toggles bold and italic with asterisks", () => {
  expect(run(toggleMarkdownBold, "word", 0, 4)).toBe("**word**");
  expect(run(toggleMarkdownBold, "**word**", 2, 6)).toBe("word");
  expect(run(toggleMarkdownItalic, "word", 0, 4)).toBe("*word*");
  expect(run(toggleMarkdownItalic, "**word**", 2, 6)).toBe("***word***");
  expect(run(toggleMarkdownItalic, "***word***", 3, 7)).toBe("**word**");
});

it("parses markdown, not stex", () => {
  const state = createMarkdownState("# Title\n\n50% done", hooks, false, false);
  expect(syntaxTree(state).toString()).toContain("ATXHeading1");
});

it("syncs only LaTeX-side files", () => {
  expect(canSyncToPdf("main.tex")).toBe(true);
  expect(canSyncToPdf("notes.md")).toBe(false);
  expect(canSyncToPdf("out.pdf")).toBe(false);
});
```

- [ ] **Step 2:** `npx vitest run markdown-extensions` - expect FAIL (module missing).
- [ ] **Step 3:** `npm install -D -E @codemirror/lang-markdown @lezer/markdown`.
- [ ] **Step 4:** Implement. Move the shared part of `latexExtensions` into `editorExtensions`; LaTeX keeps stex, `latexHighlight`, TODO highlight, LaTeX completion and `Mod-Alt-j` in its profile. Markdown uses `markdown({ extensions: GFM, codeLanguages: codeLanguage })` with a `HighlightStyle` for headings, emphasis, strong, strikethrough, links and monospace using existing `--syn-*` variables. `Workspace.#createState` branches on `isMarkdown(path)`. `canSyncToPdf` replaces `usesTextEditor` in the three SyncTeX gates (`syncToPdf`, the `sync-to-pdf` action, the Sync button).
- [ ] **Step 5:** `npm run check` - expect PASS.
- [ ] **Step 6:** Commit `feat: use a markdown editor setup for .md files`.

### Task 2: Math and front matter syntax

**Files:**

- Create: `markdown/math.ts`, `markdown/math.fixtures.ts`, `markdown/math.test.ts`, `markdown/front-matter.ts`, `markdown/lezer-syntax.ts`, `markdown/lezer-syntax.test.ts`
- Modify: `editor/markdown-extensions.ts`

**Interfaces:**

- Produces:
  - `matchInlineMath(text: string, pos: number): { end: number; tex: string; display: boolean } | null`
  - `matchBlockMath(lines: readonly string[], start: number): { endLine: number; tex: string } | null`
  - `frontMatterEnd(lines: readonly string[]): number | null` (index of the closing line)
  - `markdownSyntax: MarkdownConfig[]` with nodes `InlineMath`, `BlockMath`, `FrontMatter`
  - `MATH_CASES: readonly { source: string; math: readonly { tex: string; display: boolean }[] }[]`

Rules: inline `$` must not be followed by whitespace, the closing `$` must not be preceded by whitespace or followed by a digit, no newline inside. `$$x$$` on one line is display. A block starts and ends with `$$` (up to 3 leading spaces) and is not math if unclosed.

- [ ] **Step 1: Write the fixtures and failing tests**

```ts
export const MATH_CASES = [
  { source: "$x$", math: [{ tex: "x", display: false }] },
  { source: "costs $5 and $10", math: [] },
  { source: "\\$x$", math: [] },
  { source: "$ x $", math: [] },
  { source: "`$x$`", math: [] },
  { source: "$$x$$", math: [{ tex: "x", display: true }] },
  { source: "$$\nx\n$$", math: [{ tex: "x", display: true }] },
  { source: "$$\nunclosed", math: [] },
] as const;

it.each(MATH_CASES)("lezer finds the math in $source", ({ source, math }) => {
  expect(lezerMath(source)).toEqual(math);
});

it("treats only a closed block at line 1 as front matter", () => {
  expect(frontMatterEnd(["---", "a: 1", "---"])).toBe(2);
  expect(frontMatterEnd(["---", "text"])).toBeNull();
  expect(frontMatterEnd(["text", "---", "a: 1", "---"])).toBeNull();
});
```

`lezerMath` parses with `parser.configure([GFM, ...markdownSyntax])` and collects the math nodes.

- [ ] **Step 2:** Run - expect FAIL.
- [ ] **Step 3:** Implement and add `markdownSyntax` to the `markdown()` call.
- [ ] **Step 4:** Run - expect PASS. Commit `feat: parse math and front matter in markdown`.

### Task 3: Markdown to HTML

**Files:**

- Create: `markdown/render.ts`, `markdown/render.test.ts`, `markdown/katex.ts`, `markdown/markdown.css`

**Interfaces:**

- Consumes: Task 2 matchers and `MATH_CASES`, `codeLanguage`
- Produces:
  - `renderMath(tex: string, display: boolean): string` (`throwOnError: false`, `trust: false`)
  - `renderMarkdown(text: string): string`. Block elements carry `data-line` (1-based); images are `<img data-src="..." alt="...">` with no `src`; headings carry `id` from `headingSlug`
  - `headingSlug(text: string): string` (GitHub style; duplicates get `-1`, `-2`)
  - `markdown.css`, all rules under `.md-body`, theme variables and `var(--font-ui)` only

- [ ] **Step 1: Write the failing tests**

````ts
it("keeps single newlines", () => expect(renderMarkdown("a\nb")).toContain("a<br>\nb"));
it("escapes raw HTML", () => expect(renderMarkdown("<b>x</b>")).toContain("&lt;b&gt;"));
it("renders GFM", () => {
  expect(renderMarkdown("|a|\n|-|\n|1|")).toContain("<table");
  expect(renderMarkdown("~~x~~")).toContain("<s>");
  expect(renderMarkdown("- [x] done")).toMatch(
    /type="checkbox"[^>]*checked[^>]*disabled|disabled[^>]*checked/,
  );
});
it("never loads images or unsafe links by itself", () => {
  expect(renderMarkdown("![a](p.png)")).not.toMatch(/\ssrc=/);
  expect(renderMarkdown("[x](javascript:alert(1))")).not.toContain("href");
});
it("shows front matter as code", () => expect(renderMarkdown("---\na: 1\n---")).toContain("<pre"));
it("survives bad math and an unclosed fence", () => {
  expect(renderMarkdown("$\\frac{$ ok")).toContain("ok");
  expect(renderMarkdown("# H\n\n```\nabc")).toContain("abc");
});
it.each(MATH_CASES)("agrees with lezer on $source", ({ source, math }) => {
  expect((renderMarkdown(source).match(/class="katex"/g) ?? []).length).toBe(math.length);
});
````

- [ ] **Step 2:** `npm install -D -E markdown-it @types/markdown-it katex`; run - expect FAIL.
- [ ] **Step 3:** Implement with `breaks: true`, `linkify: true`. Math, task list, front matter and `data-line` are small local rules (no plugin packages). Code is highlighted with `highlightCode` and `classHighlighter` from `@lezer/highlight`; style the `tok-*` classes in `markdown.css`.
- [ ] **Step 4:** Run - expect PASS. Commit `feat: render markdown to HTML`.

### Task 4: Links and images

**Files:**

- Create: `markdown/links.ts`, `markdown/links.test.ts`, `markdown/image-store.ts`, `markdown/image-store.test.ts`, `src/main/external-url.ts`, `src/main/external-url.test.ts`
- Modify: `src/shared/api.ts`, `src/shared/file-types.ts`, `src/preload/index.ts`, `src/main/ipc.ts`, `src/main/project/session.ts`, `src/main/project/session.test.ts`, fake APIs in renderer tests

**Interfaces:**

- Produces:
  - `type LinkTarget = { kind: "external"; url: string } | { kind: "anchor"; slug: string } | { kind: "file"; path: string; slug: string | null } | { kind: "blocked" }`
  - `resolveLink(fromPath: string, href: string): LinkTarget` (percent-decoded; leading `/` means project root; escaping the root or `//host` is blocked)
  - `headingLine(text: string, slug: string): number | null`
  - `isImage(path: string): boolean`, `isExternalUrl(url: string): boolean`
  - `LatexAppApi.openExternal(url: string): Promise<void>` (channel `shell:open-external`)
  - `LatexAppApi.readImageFile(path: string): Promise<Uint8Array>` (channel `file:read-image`)
  - `class ImageStore { constructor(read: (path: string) => Promise<Uint8Array>); url(path: string): Promise<string>; clear(): void }` (caches per path; `clear` revokes; sets the MIME type, needed for svg)

- [ ] **Step 1: Write the failing tests**

```ts
expect(resolveLink("notes/a.md", "../img/my%20pic.png")).toEqual({
  kind: "file",
  path: "img/my pic.png",
  slug: null,
});
expect(resolveLink("a.md", "my pic.png")).toEqual({ kind: "file", path: "my pic.png", slug: null });
expect(resolveLink("notes/a.md", "/b.md#Intro")).toEqual({
  kind: "file",
  path: "b.md",
  slug: "Intro",
});
expect(resolveLink("a.md", "#top")).toEqual({ kind: "anchor", slug: "top" });
expect(resolveLink("a.md", "https://x.org")).toEqual({ kind: "external", url: "https://x.org" });
for (const href of ["../../etc/passwd", "file:///etc/passwd", "javascript:alert(1)", "//x.org"]) {
  expect(resolveLink("a.md", href)).toEqual({ kind: "blocked" });
}
expect(isExternalUrl("mailto:a@b.co")).toBe(true);
expect(isExternalUrl("file:///x")).toBe(false);
expect(isExternalUrl("not a url")).toBe(false);
```

In `session.test.ts`: `readImageFile("a.png")` returns the bytes; rejects `main.tex`, `../x.png`, a symlink leading outside, and a file over 20 MB. In `image-store.test.ts`: two `url("a.png")` calls read once; after `clear()` the next call reads again.

- [ ] **Step 2:** Run - expect FAIL.
- [ ] **Step 3:** Implement following the `readPdfFile` pattern. The `openExternal` handler requires a string, throws unless `isExternalUrl`, then calls `shell.openExternal`.
- [ ] **Step 4:** `npm run check` - expect PASS. Commit `feat: load project images and open external links`.

### Task 5: Modes, toggle and command

**Files:**

- Create: `components/MarkdownBar.tsx`
- Modify: `src/shared/api.ts`, `src/shared/commands.ts`, `src/main/menu.ts`, `src/main/settings/app-settings.ts`, `commands/actions.ts`, `workspace/workspace.ts`, `components/EditorPane.tsx`, `styles.css`, and the layout literals in tests
- Test: `workspace/workspace.test.ts`, `src/main/settings/app-settings.test.ts`, `src/shared/commands.test.ts`

**Interfaces:**

- Produces:
  - `type MarkdownMode = "source" | "live" | "reading"`
  - `ProjectLayout.markdownMode: MarkdownMode` and `markdownEditMode: "source" | "live"`, both default `"live"`
  - `Workspace.setMarkdownMode(mode: MarkdownMode): void` (sets `markdownEditMode` too unless `reading`), `toggleMarkdownReading(): void`, `leaveReading(): void`
  - `MenuCommand` `"toggle-markdown-reading"`, label `Toggle Reading View`, `CmdOrCtrl+E` on macOS and `CmdOrCtrl+Shift+E` elsewhere (Ctrl+E is Vim scroll there), in the View menu and View shortcut group, available only when the active file is Markdown

- [ ] **Step 1: Write the failing tests:** unknown or missing stored values parse to `"live"`; `toggleMarkdownReading` from `source` goes `reading` then back to `source`; `revealLine` and `openMatch` with a match on a `.md` file in `reading` leave it in the edit mode; `openMatch` without a match stays in `reading`; the accelerator is `CmdOrCtrl+E` on `darwin` and `CmdOrCtrl+Shift+E` on `win32` and `linux`.
- [ ] **Step 2:** Run - expect FAIL.
- [ ] **Step 3:** Implement. `MarkdownBar` is a header above the file, shown only for `.md` tabs: file name and `Segmented` label `Markdown view` with `Source` / `Live` / `Reading`, styled like `.diff-view__header`.
- [ ] **Step 4:** `npm run check` - expect PASS. Commit `feat: add markdown view modes`.

### Task 6: Reading view

**Files:**

- Create: `components/MarkdownReadingView.tsx`, `markdown/scroll.ts`, `markdown/scroll.test.ts`
- Modify: `components/EditorPane.tsx`, `workspace/workspace.ts`, `workspace/workspace.test.ts`, `styles.css`

**Interfaces:**

- Consumes: `renderMarkdown`, `resolveLink`, `headingLine`, `ImageStore`, Task 5 methods
- Produces:
  - `Workspace.documentText(path: string): string | null`
  - `Workspace.onDocumentChanged(listener: (path: string) => void): () => void`
  - `Workspace.followLink(fromPath: string, href: string): void`
  - `Workspace.imageUrl(path: string): Promise<string>`
  - `lineForOffset(blocks: readonly { line: number; top: number }[], scrollTop: number): number`

- [ ] **Step 1: Write the failing tests:** `onDocumentChanged` fires and `documentText` is new after `onFileChanged` for both the active and an inactive `.md` tab, and after a locked reload; `followLink` calls `api.openExternal` for https, opens `b.md` for a relative link, and does nothing for a blocked one; `lineForOffset` returns the last block at or above the offset, and 1 for an empty list.
- [ ] **Step 2:** Run - expect FAIL.
- [ ] **Step 3:** Implement the workspace side. Route every `#states.set` through one `#setState(path, state)` that notifies when the doc changed. Clear the `ImageStore` on project switch and when the last Markdown tab closes.
- [ ] **Step 4:** Implement the view: `.md-body` with `renderMarkdown` output, imports `markdown.css` and `katex/dist/katex.min.css`. Every anchor click calls `preventDefault`, then `followLink`. Images get blob URLs through `imageUrl`; remote or failed ones become their alt text in an error style. Entering Reading keeps the editor's top line at the top, and leaving restores it. It registers with `paneRegistry` as the editor pane so Cmd+F / Cmd+G leave Reading and open find, and font zoom works. The editor host is hidden while Reading.
- [ ] **Step 5:** `npm run check` - expect PASS.
- [ ] **Step 6:** Run the app and check: light and dark; a table, math, code, a local image with a space in its name, a remote image; relative, anchor and https links; Cmd+E; Cmd+F; scroll position both ways; an edit made on disk.
- [ ] **Step 7:** Commit `feat: add markdown reading view`.

### Task 7: Live mode, reveal and inline elements

**Files:**

- Create: `editor/markdown-live/reveal.ts`, `decorations.ts`, `widgets.ts`, `index.ts`, `decorations.test.ts`
- Modify: `editor/markdown-extensions.ts`, `workspace/workspace.ts`

**Interfaces:**

- Consumes: `markdownSyntax`, `resolveLink`, `markdown.css` element styles
- Produces:
  - `revealedLines(state: EditorState, active: boolean): readonly { from: number; to: number }[]`
  - `liveDecorations(state: EditorState, active: boolean): DecorationSet`
  - `interface LiveHooks extends EditorHooks { followLink: (href: string) => void; imageUrl: (href: string) => Promise<string> }`
  - `markdownLive(hooks: LiveHooks): Extension`
  - `markdownModeCompartment`; `createMarkdownState(text, hooks: LiveHooks, vimMode, locked, live: boolean)`

`active` means editor focused (`EditorView.focusChangeEffect`) or `searchPanelOpen(state)`.

- [ ] **Step 1: Write the failing tests.** `hidden(doc, cursor, active)` returns the text slices covered by replace decorations.

```ts
const doc = "# Title\n**bold** and `code`\n[t](u)";
expect(hidden(doc, 0, false)).toEqual(["# ", "**", "**", "`", "`", "[", "](u)"]);
expect(hidden(doc, 0, true)).toEqual(["**", "**", "`", "`", "[", "](u)"]);
expect(hidden("a\n\n<<<<<<< x\n**b**", 0, false, { conflicts: true })).toEqual([]);
```

Also: a selection spanning two lines reveals both; an unfocused editor with the search panel open still reveals the selection's line.

- [ ] **Step 2:** Run - expect FAIL.
- [ ] **Step 3:** Implement as one `StateField` over the whole document (block decorations require it), rebuilt on doc, selection, active or syntax tree change. Covers headings, emphasis, strikethrough, inline code, links, quotes, rules, list bullets and task checkboxes. No decorations when `conflictBlocks(state)` is non-empty. Proportional font in Live only. Checkbox click toggles `[ ]` / `[x]` unless `state.readOnly`; Cmd/Ctrl+click on a link calls `followLink`. Reference-style links stay as source.
- [ ] **Step 4:** `Workspace` passes `live` from `layout.markdownMode` and reconfigures `markdownModeCompartment` on Markdown states when it changes, like `#applyVimMode`.
- [ ] **Step 5:** `npm run check` - expect PASS. Commit `feat: add markdown live mode`.

### Task 8: Live mode, blocks

**Files:**

- Modify: `editor/markdown-live/decorations.ts`, `widgets.ts`, `index.ts`, `decorations.test.ts`

**Interfaces:**

- Consumes: `renderMarkdown`, `renderMath`, `LiveHooks.imageUrl`
- Produces: `blockEntry(state: EditorState, head: number, forward: boolean): number | null` (position inside the replaced block the cursor is about to skip)

- [ ] **Step 1: Write the failing tests**

```ts
const table = "intro\n\n|a|\n|-|\n|1|\n\nend";
expect(hidden(table, 0, true)).toEqual(["|a|\n|-|\n|1|"]);
expect(hidden(table, table.indexOf("|1|"), true)).toEqual([]);
expect(hidden("$$\nx\n$$", 0, false)).toEqual(["$$\nx\n$$"]);
expect(hidden("> |a|\n> |-|\n> |1|", 0, false)).not.toContain("|a|\n> |-|\n> |1|");
expect(hidden("text\n\n$$\nunclosed\n**b**", 0, true)).toEqual(["**", "**"]);
expect(blockEntry(stateAt(table, 6), 6, true)).toBe(table.indexOf("|a|"));
```

- [ ] **Step 2:** Run - expect FAIL.
- [ ] **Step 3:** Implement. Top-level tables and display math become block widgets built with `renderMarkdown` / `renderMath`; nested ones stay source. Fenced code keeps real lines with a block style, fences hidden unless the cursor is inside. Images become widgets that call `requestMeasure` on load and show alt text on failure. Front matter gets the muted code style. A click on a block widget puts the cursor in it. ArrowUp/ArrowDown use `blockEntry`.
- [ ] **Step 4:** `npm run check` - expect PASS.
- [ ] **Step 5:** Run the app and check: arrow keys and Vim `j`/`k` through every block; no scroll jumps when a block reveals; Cmd+F match inside a table or math shows as source; checkbox click saves; locked file cannot be toggled; a 2,000-line file types without lag; a `.tex` file looks and behaves as before.
- [ ] **Step 6:** Add one line about Markdown modes to `README.md`. Commit `feat: render markdown blocks in live mode`.
