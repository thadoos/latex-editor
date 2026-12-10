# Search Popup and In-Pane Find Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cmd+Shift+F project search popup and a Cmd+F find bar for the editor and both PDF surfaces.

**Architecture:** Content search runs in main over the project files, with open buffers passed in as overrides; file ranking runs in the renderer over `snapshot.tree`. One presentational `FindBar` is driven by CodeMirror's search state (through a custom `createPanel`) and by pdf.js's `PDFFindController`. A small registry decides which pane Cmd+F goes to.

**Tech Stack:** Electron, React 19, CodeMirror 6, pdf.js 6.5, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-10-search-and-find-design.md`

## Global Constraints

- No new dependencies. No code comments. No eslint disables.
- Popup: backdrop blur 4px, light dimming, light and dark; Up/Down and Ctrl+P/Ctrl+N move; Tab/Shift+Tab switch All / Files / Text.
- Text search: literal, case-insensitive, from 2 characters, about 200 results, large files (over 5 MB) skipped, stale replies dropped.
- Editor count capped at 999+.
- A recompile must not move the PDF scroll position.
- `npm run check` passes after every task.

## Review Focus

- Query with regex characters (`\section{`) matches literally.
- A file with unsaved edits is searched as shown on screen, not as on disk.
- CRLF files report the same line and column as the editor.
- Find while the PDF recompiles keeps scroll and query.
- Cmd+F in preview-only or source-only view goes to the visible pane.

---

### Task 1: Search logic

**Files:**

- Create: `src/shared/file-types.ts`, `src/main/project/text-search.ts` (+ `.test.ts`), `src/renderer/src/search/rank-files.ts` (+ `.test.ts`)
- Modify: `src/shared/api.ts`, `src/preload/index.ts`, `src/main/ipc.ts`, `src/main/project/session.ts`, `src/renderer/src/workspace/workspace.ts`

**Interfaces (produces):**

- `isEditable(path)`, `isPdf(path)`, `isOpenable(path)` in `shared/file-types.ts`; `workspace.ts` re-exports them.
- `TextMatch { path; line /* 1-based */; column /* 0-based */; length; preview; previewColumn }`, `TextSearchResults { matches; truncated }`, `LatexAppApi.searchText(query, buffers: Readonly<Record<string,string>>)`.
- `searchText({ files, query, readText, buffers, limit }): Promise<TextSearchResults>`
- `rankFiles(paths: readonly string[], query: string): RankedFile[]` with `RankedFile { path; positions: readonly number[] }`
- `Workspace.searchText(query)`, `Workspace.openMatch(path, match?: TextMatch)`

- [ ] Tests first: literal `\section{` match; case-insensitive; query under 2 characters returns nothing; buffer overrides disk; CRLF line and column; limit sets `truncated`; unreadable file skipped; long line preview keeps the match at `previewColumn`. Ranking: file-name match beats path match; contiguous beats scattered; non-subsequence excluded; empty query keeps input order.
- [ ] Implement, run `npx vitest run src/main/project/text-search.test.ts src/renderer/src/search` until green.
- [ ] `openMatch` opens as `permanent`, switches `preview` view mode to `split`, selects the match and centres it.
- [ ] Commit `feat: add project file and text search`.

### Task 2: Search popup

**Files:**

- Create: `src/renderer/src/components/search/{SearchPalette,SearchResultRow,HighlightedText}.tsx`, `src/renderer/src/search/search-items.ts` (+ `.test.ts`), `src/renderer/src/search/use-text-search.ts`
- Modify: `App.tsx`, `workspace.ts` (`WorkspaceDialog` gains `"search"`), `shared/api.ts` (`MenuCommand` gains `"find-in-project"`), `main/menu.ts`, `styles.css`

**Interfaces (produces):** `buildGroups(type: "all"|"files"|"text", files: RankedFile[], text: TextMatch[]): ResultGroup[]`; All shows at most 5 files and 20 matches, Files at most 100.

- [ ] Test `buildGroups` caps and omits empty groups.
- [ ] Build the popup; add the explicit Edit menu with Find in Project (Cmd+Shift+F). Focus returns to the previous element only when dismissed.
- [ ] Commit `feat: add the search popup`.

### Task 3: Editor find bar

**Files:**

- Create: `components/find/{FindBar,EditorFindBar}.tsx`, `find/editor-find.ts` (+ `.test.ts`), `find/find-registry.ts` (+ `.test.ts`)
- Modify: `editor/latex-extensions.ts`, `workspace/workspace.ts`, `components/EditorPane.tsx`, `App.tsx`, `shared/api.ts` (`"find"`), `main/menu.ts`, `styles.css`

**Interfaces (produces):**

- `FindTarget { element; kind: "editor"|"pdf-tab"|"preview"; open(); next(); previous() }`
- `FindRegistry.register(target): () => void`, `FindRegistry.current(): FindTarget | null` (last clicked/focused if visible, else visible editor side, else preview)
- `FindBar({ query, onQueryChange, toggles, count, focusRequest, onNext, onPrevious, onClose, replace? })`
- `countMatches(state: EditorState, query: SearchQuery): { current; total; capped }`

- [ ] Test `countMatches` (current index, cap 999, invalid regex gives 0) and registry selection (last active, hidden fallback, preview last).
- [ ] Custom `createPanel` + React portal; Mod-f and Mod-g bindings route through `openEditorFind(view)`.
- [ ] Menu Find (Cmd+F) calls `current()?.open()`; ignored while a dialog is open.
- [ ] Commit `feat: replace the editor search panel with a find bar`.

### Task 4: PDF find

**Files:**

- Create: `components/find/PdfFind.tsx`
- Modify: `preview/pdf-preview.ts`, `components/PreviewPane.tsx`, `components/PdfFileView.tsx`, `styles.css`

**Interfaces (produces):** `PdfPreview.find(query: { text; caseSensitive; wholeWord })`, `findAgain(previous: boolean)`, `closeFind()`; constructor gains `onFindCount({ current; total })`.

- [ ] One `PDFFindController` subclass per layer with a `quiet` flag that suppresses `scrollMatchIntoView`.
- [ ] On layer swap: re-apply the query quietly on the back layer, wait for it to settle, restore scroll, then swap.
- [ ] Make the PDF host focusable; register both surfaces; Cmd+G from the window handler when not already handled.
- [ ] Commit `feat: add find to the PDF preview and PDF tabs`.

### Task 5: Verify

- [ ] `npm run check` and `npm run build`.
- [ ] Drive the running app: each Review Focus line, light and dark, narrow window. Fix and commit what it finds.
