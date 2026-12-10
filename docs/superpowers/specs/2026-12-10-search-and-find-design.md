# Search popup and in-pane find

## Intent

Make it quick to find things, as in VS Code: jump to any file or any piece of text in the project from one popup, and find within whatever pane is focused, with our own UI instead of the stock CodeMirror panel.

## Goals

- Cmd+Shift+F opens a centred search popup covering file names and file contents.
- Cmd+F opens a find bar in the focused pane: source editor, compiled PDF preview, or a PDF tab.
- One consistent, app-styled find UI.

## Non-goals

- Replace across files.
- Searching inside PDFs from the popup.
- Regex in the popup.
- Cmd+P or a command palette.

## Anti-goals

- Search results that are stale or ignore unsaved edits.
- Losing editor abilities the current panel has (case, regex, whole word, replace, replace all).
- A recompile moving the PDF scroll position because find is open.

## Existing code to build on

- Editor: CodeMirror 6 with `@codemirror/search`; Cmd+F already opens its default panel (`editor/latex-extensions.ts`).
- PDF: pdf.js `PDFViewer` (`preview/pdf-preview.ts`); `PDFFindController` is available but unused. Pages render lazily. The preview double-buffers two layers and swaps them on recompile.
- Files: the full tree is already in the renderer (`snapshot.tree`).
- Menu commands: `MenuCommand` in `shared/api.ts`, `runMenuCommand` in `App.tsx`. Cmd+F and Cmd+Shift+F are free.

## Approaches

Searching file contents:

1. **Scan on each query (picked).** Simple and never stale. LaTeX projects are small.
2. Bundle ripgrep. Faster on huge projects, but a native binary to package per platform.
3. In-memory index. Instant, but must be kept in sync with edits and external changes.

Find UI: one shared find bar component driving CodeMirror's and pdf.js's matching (picked), rather than two separately styled UIs or our own matching engine.

## Search popup

```
┌ Search ───────────────────── ✕ ┐
│ [All]  Files  Text             │
│ Files                          │
│   intro.tex       chapters     │
│ Text                           │
│   main.tex:42  …the intro of…  │
└ ↑↓ move · ↵ open · Tab type ───┘
```

- Frosted look: translucent panel with a small backdrop blur (start at 4px, tune by eye), light dimming behind it. Works in light and dark.
- Opens from any focus. Closes on Esc, the close button, or a click outside; focus returns to where it was.
- Up/Down or Ctrl+P/Ctrl+N move through results, Enter or click opens, Tab and Shift+Tab switch All / Files / Text. These keys belong to the popup while it is open, even where an app shortcut uses them.
- Clean, minimal design: generous spacing, clear hierarchy between group headings, names and paths, a subtle highlight on the selected row, quiet key hints in the footer. Visual quality is a requirement, to be checked in the running app.
- Empty query: lists the currently open files.
- **Files:** fuzzy match on the relative path, file-name matches ranked first. Only files the app can open (editable text and PDF).
- **Text:** case-insensitive literal match in editable files, from 2 characters, debounced. Unsaved buffers override disk content. Each result is file, line and a snippet with the match highlighted. Results are capped (about 200) with a "more results" note; very large files are skipped; replies to outdated queries are dropped.
- In **All**, file results come first and each group is shortened.
- Opening a result opens the file as a normal (pinned) tab. A text result also reveals the line and selects the match.
- With no project open, the shortcut does nothing.
- In preview-only view, opening a result switches to split view so it is visible.

## Find bar

```
                  ┌──────────────────────────────┐
                  │ › intro    Aa .* W  3/12 ↑↓ ✕│
                  └──────────────────────────────┘
```

Floats at the top right of its pane.

- Enter / Shift+Enter (and Cmd+G / Shift+Cmd+G) go to next / previous. Esc closes and returns focus to the pane.
- Cmd+F seeds the query from the current selection; pressing it again refocuses and selects the input.
- All matches are highlighted, the current one distinctly.
- **Editor:** case, regex, whole word; a chevron shows a replace row with Replace and Replace all. Match count capped at 999+. The stock panel is no longer shown.
- **PDF:** case and whole word; no regex or replace. Finds matches on pages not yet rendered. After a recompile the open query is re-applied and the count updates without scrolling.
- The compiled preview, each PDF tab and each source file keep their own find state.

## Which pane gets Cmd+F

The last one clicked or focused. PDF surfaces become focusable. If that pane is hidden or gone (view mode, closed tab), or none has been used yet, the visible editor-side pane gets it, else the preview.

## Menu

Add Find (Cmd+F) and Find in Project (Cmd+Shift+F) menu items so the shortcuts are discoverable and work from any focus.

## Testing

Unit tests for file ranking, content search (including unsaved overrides and caps) and which-pane selection. The project has no DOM test setup, so the popup and find bar are verified by running the app.

## Left to the builder

- Where content search runs (main process expected) and the IPC shape.
- How the shared bar plugs into CodeMirror (match highlighting depends on its search panel being open, so a custom `createPanel` is the likely route) and pdf.js.
- How the menu accelerator is reconciled with CodeMirror's own Mod-f.
- Component and file layout.
