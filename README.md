# LaTeX Editor

Offline LaTeX editor with live PDF preview, for macOS, Windows and Linux.

## Get the app

There are no prebuilt downloads yet, so build it once. You need git and [Node.js](https://nodejs.org) 22.12 or newer.

```bash
git clone https://github.com/thadoos/latex-editor.git
cd latex-editor
npm ci
npm run dist
```

Then install from the `release/` folder:

| OS      | File                                                |
| ------- | --------------------------------------------------- |
| macOS   | `.dmg` (`arm64` for Apple silicon, `x64` for Intel) |
| Windows | `.exe`                                              |
| Linux   | `.AppImage` (run `chmod +x` on it first) or `.deb`  |

## TeX

The app uses your existing TeX. If it finds none, it offers to install TinyTeX for you (about 170 MB, no admin rights). Change this in **Settings > TeX**.

- On Windows, an existing TeX is only found if it is on `PATH`.
- Missing packages install automatically with TinyTeX only.

## Use

1. **New Project** or **Open Folder**.
2. Write. The PDF updates automatically.
3. Double-click the PDF to jump to the source.

- **Main file:** `main.tex` is preferred. Override with `% !TEX root = file.tex`.
- **Engine:** pdfLaTeX by default. Override with `% !TEX program = xelatex` or `lualatex`.
- **Citations:** add a bibliography entry from a DOI, arXiv ID or BibTeX.
- **Git:** install git to use Source Control. If it says it is off, click **Trust this folder**.
- **Markdown:** `.md` files have Edit (live preview) and Reading views. `⌘E` (`Ctrl+Shift+E` on Windows and Linux) toggles Reading.

## Shortcuts

Use `Ctrl` instead of `⌘` on Windows and Linux. The full list is in **Settings > Shortcuts**.

| Action                  | Keys  |
| ----------------------- | ----- |
| Command palette         | `⌘K`  |
| Open folder             | `⌘O`  |
| Compile                 | `⌘↵`  |
| Jump from source to PDF | `⌘⌥J` |
| Find in project         | `⌘⇧F` |
| Settings                | `⌘,`  |

## Develop

```bash
npm ci
npm run dev
```

- `npm run check` runs type checks, lint, format check and tests.
- `npm run update:local` rebuilds and reinstalls the app on macOS or Windows.
- Publishing downloads: [docs/releasing.md](docs/releasing.md).
