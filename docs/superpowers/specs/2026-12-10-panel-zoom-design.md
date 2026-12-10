# Panel zoom shortcuts

## Intent

Cmd +/- zooms the panel in use and Cmd 0 resets it, in the editor and the PDF viewers.

## Behaviour

- Target: the last clicked or focused panel (editor, compiled preview, PDF tab). Sidebar and bottom panel never become the target and do not zoom.
- Menu: View > Zoom In (`CmdOrCtrl+=`), Zoom Out (`CmdOrCtrl+-`), Reset Zoom (`CmdOrCtrl+0`). Also listed in the command palette. Cmd+Shift+= zooms in too.
- PDF: existing pdf.js zoom steps. Reset is fit to width. Zoom is per viewer and not persisted.
- Editor: font size steps by 1px within 8-32px, reset is 13px. One size for all files, persisted in app settings. A size change must not make scroll sync move the PDF.

## Non-goals

Whole-window zoom, zooming the sidebar or logs, Cmd+wheel, a settings-screen control for font size.

## Approaches

- **Menu commands through the existing command system (chosen):** shows in the menu and palette, one dispatch path.
- Renderer keydown only: smaller, but undiscoverable and a second shortcut mechanism.

## Left to the builder

How the font size reaches CodeMirror, and how the target panel is tracked.
