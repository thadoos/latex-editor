# Plan 03: Milestones 3 to 8

## M3 Problems panel

- Run TeX with `max_print_line=100000` so log lines are not wrapped, then parse the log with a file stack (`(./file.tex` pushes, `)` pops) into problems `{ severity, file, line, message }`.
- Errors: `file:line: message` lines. Warnings: `LaTeX Warning`, `Package X Warning` (with `on input line N`), undefined references and citations, `Overfull \hbox ... at lines N--M`. BibTeX `I couldn't open database file` and latexmk's error summary become file-less errors.
- Bottom panel with Problems and Log tabs, hidden until a compile reports something; clicking a problem opens the file at the line. Diagnostics shown in the editor with `@codemirror/lint` (gutter markers and underlines).
- Security: replace any symlink inside the build tree with a real folder before compiling; pin `shell_escape=p` and `openout_any=p` for every TeX process.

## M4 Autocomplete

- Main builds a project index on demand: labels, `\newcommand`, `\newenvironment`, sections (outline), `.bib` entries (key, type, title, author, year), file list. The renderer refreshes it after saves and tree changes.
- Completion sources: commands (static list plus per-package lists that apply only when the package is loaded), `\begin{` environments, `\cite{` family with comma-separated keys showing titles, `\ref{` family, `\usepackage{` (static list plus installed package folders), `\input`/`\include`/`\includegraphics`/`\bibliography`/`\addbibresource` paths filtered by extension.
- Sidebar sections: Files, Outline (click to jump), Bibliography (click inserts `\cite{key}`).

## M5 TeX provisioning

- App settings in user data: `texSource` (`auto`, `managed`, `custom`), `customTexPath`, `theme`, `updateChannel`, recent projects, per-project layout.
- Resolution: custom path, then a system install that passes a check (latexmk and Perl run, a test document compiles), then the managed TinyTeX in user data, otherwise the first-run screen.
- Installer: download the pinned TinyTeX-1 archive for the platform with progress, verify its SHA-256, extract into user data, install `latexmk biber biblatex`, warm up biber in the background. Runs `tlmgr` through the verified Perl.
- Missing packages: on `File 'x.sty' not found` with the managed install, `tlmgr search --global --file` then `tlmgr install` and recompile once with `-g`; offline or on a system install, the problem names the package and the command to run.

## M6 SyncTeX

- `synctex view` for source to PDF (shortcut and toolbar button), `synctex edit` on double-click in the PDF; coordinates converted between SyncTeX big points (top-left origin) and pdf.js viewport space, with a brief highlight marker.

## M7 Packaging and updates

- electron-builder targets: macOS dmg and zip (arm64, x64, hardened runtime, notarization from environment credentials), Windows NSIS (x64, arm64), Linux AppImage and deb (x64, arm64); GitHub publish provider.
- electron-updater with stable and beta channels from settings, only in packaged builds.
- GitHub Actions: `check` on every push; a release workflow on tags that runs the TinyTeX spike and builds and publishes per platform. Signing secrets documented in the workflow env, not committed.
- Verified locally: unsigned macOS dmg build. Not verifiable here: notarization, Windows signing, the CI matrix.

## M8 Polish

- Light and dark themes from CSS variables, following the system or forced in settings; CodeMirror theme swapped through a compartment.
- Settings dialog: TeX source, theme, update channel, auto-compile default.
- macOS vibrancy behind a transparent sidebar and toolbar; editor and PDF stay opaque.
- New Project from templates (article, report, beamer) with an option to write `.gitignore` containing `.latexapp-build/`.
- Resizable panes and a Source | Split | Preview toggle, remembered per project with open tabs in user data; recent projects on the start screen.
- Preview actions: Clean build files (`latexmk -C`), Reveal PDF, Save PDF to project. Windows build folder gets the hidden attribute.
