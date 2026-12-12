# PDF Word Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** Clicking a word in the PDF selects that word in the source.

**Architecture:** The preview extracts `{before, after}` text around the click. `Workspace.syncToSource` resolves file and line through SyncTeX as today, then a pure matcher refines the line to a word range.

**Tech Stack:** TypeScript, CodeMirror 6, pdfjs-dist, Vitest (node environment, no DOM).

**Spec:** `docs/superpowers/specs/2026-12-12-pdf-word-sync-design.md`

## Global Constraints

- No code comments, no eslint disables.
- No confident match means cursor at line start, as today.
- No IPC or main-process change.
- No commit until the user asks.

## Review Focus

- Clicking a margin or gap picks no word (Task 2: layer itself as target gives null).
- A generated word ("Figure", "1") must not jump far away (Task 1).
- A word inside `\label{}`/`\cite{}`/comment is never chosen (Task 1).
- Line number past the end of an edited buffer does not throw (Task 1).
- A word split by a line-break hyphen still matches (Task 1).

---

### Task 1: Matcher

**Files:** Create `src/renderer/src/sync/locate-word.ts`, test `locate-word.test.ts` beside it.

**Produces:**

- `interface PdfTextHint { readonly before: string; readonly after: string }`
- `locateWord(doc: Text, line: number, hint: PdfTextHint): { readonly from: number; readonly to: number } | null`

Rules: word = letters/marks/digits with inner apostrophes; compare NFKC, lower case, `’` as `'`. Clicked word is the token touching the join of `before`/`after`. PDF tokens split by `-\n` are tried joined first, then separate. Source window is `line ± 25`, with comments, command names and label/ref/cite/begin/end/input/include arguments blanked in place. Score = LCS of the 6 words before against the 10 source words before, plus the same after. Best = highest score, then nearest line. Accept if distance <= 2, or score is at least half of the context words and at least 2.

- [ ] Write tests: picks the repeated word by context; reported line a few off; markup between words; ligature; hyphenated line break; hyphenated compound broken at line end; comment/label/cite ignored; unique far word without context is null; word on the line without context is found; click on no word is null; line past end.
- [ ] Run `npx vitest run src/renderer/src/sync/locate-word.test.ts`, expect fail.
- [ ] Implement, run again, expect pass.

### Task 2: Text at the clicked point

**Files:** Create `src/renderer/src/preview/text-hint.ts` and `text-hint.test.ts`.

**Consumes:** `PdfTextHint`.

**Produces:**

- `textAround(layer: Node, node: Node, offset: number): PdfTextHint | null` - walks `childNodes`, `BR` is `\n`, 300 characters each side.
- `textHintAt(target: Element, x: number, y: number): PdfTextHint | null` - uses `document.caretPositionFromPoint`; null unless `target` is strictly inside a `.textLayer` and contains the caret node.

- [ ] Tests with plain-object nodes and a stubbed `document`, fail, implement, pass.

### Task 3: Wire up

**Files:** Modify `preview/pdf-preview.ts` (`InverseSearchHandler`, `#inverseSearch`), `components/PreviewPane.tsx`, `workspace/workspace.ts` (`revealLine`, `syncToSource`), test `workspace/workspace.test.ts`.

**Produces:**

- `type InverseSearchHandler = (page: number, x: number, y: number, hint: PdfTextHint | null) => void`
- `syncToSource(page: number, x: number, y: number, hint: PdfTextHint | null): Promise<void>`

`revealLine` keeps its signature; both share a private `#reveal(path, select: (doc: Text) => SelectionRange, syncEvent)`.

- [ ] Test: `syncToSource(1, 0, 0, { before: "", after: "one" })` selects 0 to 3; fail, implement, pass.
- [ ] `npm run check`, expect all pass.
