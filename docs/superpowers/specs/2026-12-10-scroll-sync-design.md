# Editor and PDF scroll sync

## Intent

Scrolling the source editor or the PDF preview scrolls the other, so both show the same content.

## Goals

- Works in both directions, smoothly, in split view.
- Accurate around the preamble, figures and equations.
- Can be switched off, and the choice is remembered.
- Works in multi-file projects within the file that is open.

## Non-goals

- Scrolling the PDF never switches the open file.
- No tuning for two-column or beamer layouts. They may follow only roughly (my call).
- No change to the existing Sync button, `Mod-Alt-j`, or double-click / Cmd-click jumps.
- No sync for PDFs opened as project files.

## Anti-goals

- The panes fighting each other (feedback loops, jitter).
- The PDF moving while you type or when it recompiles.

## Approaches

| Approach                          | Trade-off                                                          |
| --------------------------------- | ------------------------------------------------------------------ |
| **SyncTeX position map (chosen)** | Smooth and accurate. Needs our own SyncTeX parser.                 |
| Query the `synctex` CLI on scroll | Reuses current code, but one process per query means lag and jumps |
| Match scroll percentage           | Trivial, but drifts badly around preamble, figures and equations   |

Chosen by you: the position map.

## Behaviour

- Whichever pane you scroll leads and the other follows. The follower's resulting scroll never drives the leader back.
- Both panes align on a reference line one third down the visible area, like the existing forward sync. Near the start and end the alignment eases so top meets top and bottom meets bottom (my call).
- Editor jumps (outline, search results, Problems panel, go to line) also move the PDF, including jumps that open another file, once that file is shown.
- PDF jumps (page arrows and box, PDF find, internal links such as contents, references and citations) also move the editor, within the open file.
- These do not move the other pane: typing or other edits, recompile, zoom, resizing panes, plain file or tab switches, and the explicit sync jumps above, which already position both.
- Turning sync on, or plainly switching files, does not jump. It takes effect at the next scroll.
- Multi-file: if the PDF is showing another file's content, the editor does not leave the open file. In the parent file it rests at the `\input` line; in a child file it stops at its first or last line.
- Toggle: one on/off setting for all sync behaviour above, reachable from a PDF toolbar button (shown only in split view), the settings sidebar and the command palette. On by default, stored globally (my call).
- No usable SyncTeX data (never built, parse failure): the button is disabled with a tooltip and nothing else changes.
- Edits not yet compiled, or a failed compile, use the last successful map. Line drift is accepted until the next good build.

## Design

### Main process: parse

A pure parser in `src/main/compile/` reads the `.synctex.gz` snapshot already kept in `.latexapp-build/.synctex/`.

Format facts, checked against a pdflatex build:

- `Input:<tag>:<absolute path>` maps tags to files, and paths can contain `/./`. Further `Input` lines can appear inside the content section.
- `{<page>` and `}<page>` bracket each page.
- Leaf records (`x`, `k`, `g`, `$`, `v`, `h`) carry `<tag>,<line>:<h>,<v>`. Box records `[` and `(` often carry the line where a paragraph ended, so leaf records are the ones to use.
- `bp = sp * Unit * Magnification / 1000 / 65536 * 72 / 72.27`, plus the X and Y offsets. This matches `synctex view` output.
- The format also allows `<line>,<column>` and `=` for a repeated `v`.

For each in-project file it produces anchors `{ line, page, y }`, one per source line, at that line's earliest position. Package and class files are dropped.

### IPC

One call returns the map for the current PDF. The renderer fetches it with the PDF when `pdfVersion` changes, so map and PDF always match.

### Renderer: map

Pure functions convert fractional source line to (page, y) and back, by linear interpolation between neighbouring anchors. Anchors that run backwards relative to their neighbours (floats, footnotes) are discarded first, so each file's map only moves forward.

### Renderer: controller

One scroll-sync unit connects the CodeMirror `scrollDOM` and the active pdf.js layer. It owns who is leading, ignores scrolls it caused itself, throttles to animation frames, and applies the "does not move" rules. `Workspace` and `PdfPreview` expose only what it needs (line at a height, scroll to a line, position at a height, scroll to a position). It must follow the preview's layer swap on recompile.

## Testing

- Unit tests for the parser (fixture SyncTeX text, including the compressed forms) and for the mapping functions (interpolation, float filtering, ends, multi-file).
- A round-trip test against a real build, skipped without TeX, like the existing one.
- Manual check in the app: both directions, typing, recompile, zoom, divider drag, toggle, a multi-file project.

## Left to the builder

File and function names, how self-caused scrolls are detected, and the toolbar icon.
