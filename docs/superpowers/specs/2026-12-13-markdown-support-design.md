# Markdown support - design

Items marked **(call)** were filled in by Claude and not discussed. Check those.

## Intent

`.md` files can already be opened and edited. They should also be nicely readable, and ideally editable the way Obsidian does it: every line rendered except the one being edited.

## Goals

- Two views for a `.md` file: **Edit** (live preview) and **Reading**.
- Markdown editing that behaves like Markdown, not LaTeX.
- Math (`$...$`, `$$...$$`) **(call)**.

## Non-goals (all calls)

- Obsidian extras: wikilinks, embeds, callouts, tags.
- Mermaid and other diagrams.
- Raw HTML rendering.
- Exporting Markdown to PDF or HTML.
- A side-by-side source and reading view.
- The `.markdown` extension.

## Anti-goals (calls)

- Live mode ever changing the file's text on its own.
- Any change to how `.tex` and other files behave.
- Weakening the sandbox or CSP.

## Approaches

|                | How                                               | Trade-off                                                |
| -------------- | ------------------------------------------------- | -------------------------------------------------------- |
| A              | One CodeMirror renderer for both Live and Reading | Less code, weaker reading view, especially tables        |
| **B (chosen)** | HTML reading view plus decorations in the editor  | Best result in both, two renderers to keep looking alike |
| C              | Reading view only                                 | Quickest, no Obsidian behaviour                          |

B was chosen by the user.

## What the app does today

- `md` is in `EDITABLE_EXTENSIONS` (`src/shared/file-types.ts`), and every text file gets `latexExtensions` (`src/renderer/src/editor/latex-extensions.ts`).
- One `EditorView` is shared by all text tabs (`components/EditorPane.tsx`). Each file has its own `EditorState`, created in `Workspace.#createState` (`workspace/workspace.ts`), which knows the path.
- `components/git/DiffView.tsx` already has a per-file header with a `Segmented` toggle.
- Project images cannot be loaded and external links cannot be opened.

## Design

### Editor setup per file type

The extensions are picked by file type when the state is created. For `.md`:

- `@codemirror/lang-markdown` with GFM, plus the math syntax, replaces `stex`. Fenced code is highlighted **(call)**.
- Cmd+B and Cmd+I toggle `**` and `*`.
- LaTeX completions, `%` TODO highlighting and SyncTeX are off; the Sync button is disabled.
- Vim mode, find, git gutter, locking and conflict view keep working.
- Diffs of `.md` files use Markdown highlighting and stay source diffs.

### Modes and controls

- An icon-only `Segmented` Edit (pencil) / Reading (book) toggle floats at the top right of the page, only for `.md` tabs, with room left above the text. There is no header bar.
- One remembered value per project, applying to all `.md` files; default Edit **(call)**. Its name must not collide with the existing layout `ViewMode`.
- Cmd+E switches between Edit and Reading, also in the menu and command palette **(call)**. Confirm the shortcut is free.
- Cmd+F, or jumping to a line from search, while in Reading switches to Edit **(call)**.
- Switching views keeps the same place in the document **(call)**.
- The PDF pane is unchanged.

### Reading view

- Renders the current editor text, including unsaved changes, and follows changes made on disk.
- `markdown-it` with `html: false`, GFM tables, strikethrough and task lists; KaTeX for math with `trust: false` **(call)**. Raw HTML shows as text.
- YAML front matter shows as a muted code block **(call)**.
- Text is selectable; checkboxes are not clickable.
- A single newline renders as a line break, in both Reading and Live.
- Uses the app's theme variables, light and dark, with a proportional font and a readable line width **(call)**.

### Live mode

- Built as CodeMirror decorations from the Markdown syntax tree. The file text is never modified by rendering.
- Every line touched by a selection or cursor shows as source. A multi-line block (table, code fence, display math) shows as source whole when the cursor is inside it.
- With the editor unfocused, everything is rendered. An open find bar counts as focus, so the current match shows as source **(call)**.
- Renders headings, emphasis, strikethrough, inline code, links, lists, task checkboxes, quotes, rules, fenced code, tables, images and math.
- Clicking a checkbox toggles it, unless the file is locked **(call)**.
- Block widgets come from a `StateField`; `editor/conflict-view.ts` is the closest existing model. A file with conflict markers shows as source **(call)**.
- Uses the same font and element styles as Reading **(call)**.

### Links and images

- `http`, `https` and `mailto` links open in the system browser through a new IPC call that rejects all other schemes.
- Relative links to project files open in a tab; `#heading` links scroll **(call)**.
- Reading opens a link on click; Live needs Cmd+click, so a plain click can place the cursor **(call)**.
- The app window never navigates from a rendered link.
- Project images (png, jpg, gif, webp, svg) are read over a new IPC call with the same path containment as other reads, shown as blob URLs, and revoked when no longer used.
- Remote images stay blocked and show their alt text **(call)**.
- A missing image or bad math shows an inline error and never breaks the rest of the view.

### Keeping the two renderers alike

- Math delimiter rules are defined once and checked against one shared set of examples in both parsers.
- Link resolution, image loading, math rendering and element CSS are shared modules.

## Build order

Each step is usable by itself.

1. Markdown editor setup.
2. Reading view, the toggle, links and images.
3. Live mode.

## Testing

- Vitest unit tests for the rendered HTML, link and path resolution, IPC validation and the decoration functions.
- There is no DOM test setup; widgets and the views are checked by running the app.
- `npm run check` passes.

## Risks

- Live mode is the hard part: cursor movement around replaced blocks, especially with Vim mode, and scroll jumps as block heights change.

## Left to the builder

Module layout, the code highlighter for Reading, exact styling, and how scroll position is mapped between modes.
