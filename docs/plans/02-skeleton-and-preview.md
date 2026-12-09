# Plan 02: Milestones 1 (skeleton) and 2 (preview)

Goal: open a project folder, edit files in tabs, autosave about 1s after the last keystroke, compile with the system latexmk, and show the PDF with pdf.js, keeping scroll and zoom across reloads without flashing.

## Main process (no Electron imports outside `index.ts` and `ipc.ts`, so everything else is unit-testable in Node)

- `project/paths.ts`: resolve renderer-supplied relative paths inside the project root; reject absolute paths, `..` escapes, NUL bytes, and symlinks whose real path leaves the root.
- `project/tree.ts`: recursive listing, directories first, ignoring `.latexapp-build`, `.git`, `node_modules`, `.DS_Store`; symlinks are skipped.
- `project/text-files.ts`: decode UTF-8 (with or without BOM), falling back to Latin-1; normalise CRLF to LF for the editor and restore the original BOM, line endings and encoding on save. Writes are atomic (temp file in the same folder, then rename).
- `project/watcher.ts`: recursive `fs.watch`, debounced; emits tree changes and external content changes, ignoring the build folder and the app's own saves (matched by content hash).
- `project/settings.ts`: optional `.latexapp.json` with `rootFile`, `engine` (`pdflatex`, `xelatex`, `lualatex`) and `autoCompile`, validated; invalid values are ignored. Extra latexmk arguments are not supported yet because they can run arbitrary Perl through `-e`.
- `tex/locate.ts`: find `latexmk` on PATH plus well-known install folders, because apps launched from Finder do not inherit the shell PATH (`/Library/TeX/texbin`, `/usr/local/texlive/<year>/bin/*`, `~/Library/TinyTeX/bin/*`, Homebrew).
- `compile/root-file.ts`: main file from project setting, then `% !TEX root` in the active file, then the active file if it has `\documentclass`, then `main.tex`, then the first `.tex` file with `\documentclass`.
- `compile/latexmk-args.ts`: `-norc`, engine flag from `% !TEX program` or setting, `-interaction=nonstopmode -file-line-error -synctex=1 -outdir=.latexapp-build`.
- `compile/scheduler.ts`: one run at a time; requests during a run queue exactly one follow-up.
- `compile/compiler.ts`: mirror project subfolders into the build folder, spawn latexmk without a shell (PATH extended per process only), classify the result as success, warnings or failed, retry once after deleting `.aux` files when a run fails right after a success, keep the last good PDF bytes in memory.

## Preload API

`openProject`, `readFile`, `writeFile`, `setActiveFile`, `requestCompile`, `readPdf`, and subscriptions for compile state, tree changes and external file changes. All arguments validated in main.

## Renderer

- Layout: file tree | editor with tabs | preview, plus a toolbar with Open Folder, Compile, a status dot and an auto-compile toggle.
- CodeMirror 6 with the stex legacy mode, line wrapping, one `EditorState` per open file so undo history survives tab switches.
- Autosave 1s after the last edit per file, then compile when auto-compile is on; Cmd/Ctrl+S saves all and compiles immediately.
- External change to an open file: reload silently if clean, ask before discarding edits if dirty.
- Preview: two stacked pdf.js `PDFViewer` layers. A new PDF loads into the hidden layer, gets the current zoom and scroll offset, and swaps in once its visible page has rendered. Controls: zoom in, zoom out, fit width, page number, previous and next page. Text layer enabled.

## Out of scope here

Problems panel and log view (milestone 3), autocomplete (4), TinyTeX (5), SyncTeX (6), Windows hidden attribute on the build folder, resizable splits, light theme, persisted per-project UI state.

## Done when

- Unit tests cover paths, tree, text files, settings, locate, root file, latexmk args, scheduler; an integration test compiles a multi-folder `\include` project with the real latexmk when one is installed.
- `npm run check` passes.
- In the running app: open a folder, edit, see the PDF update about 1s later with scroll and zoom kept and no blank flash.
