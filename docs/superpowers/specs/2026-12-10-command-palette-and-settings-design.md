# Command palette, settings redesign and shortcut list

## Intent

One keyboard-driven place (Cmd+K, like VS Code's palette) to run actions and change settings, a Settings screen that is no longer a mess, and a list inside Settings that shows the keyboard shortcuts.

This supersedes the "command palette" non-goal in `2026-12-10-search-and-find-design.md`.

## Goals

- Cmd+K opens a command palette styled like the Cmd+Shift+F popup.
- Each setting is an entry. Picking it shows its options, and picking an option applies it.
- Settings has a side nav: Appearance, TeX, Updates, Shortcuts.
- Shortcuts is a read-only list.

## Non-goals

- Custom keybindings.
- New settings, or editing project settings (`.latexapp.json`).
- File or text search inside the palette (Cmd+Shift+F does that).

## Approaches

| Settings layout       | Trade-off                                  |
| --------------------- | ------------------------------------------ |
| A. Side nav (chosen)  | Room for the shortcut list, easy to extend |
| B. One scrolling page | Simplest, but the shortcuts make it long   |
| C. Top tabs           | Compact, cramped as sections are added     |

| Palette wiring                                                  | Trade-off                                                |
| --------------------------------------------------------------- | -------------------------------------------------------- |
| Shared command and setting definitions (builder's call, chosen) | One source for menu, palette, Settings and shortcut list |
| Palette keeps its own list                                      | Less change now, but the lists drift apart               |

## Shared definitions

- **Commands:** id, label and accelerator are defined once, where both the main process (menu) and the renderer can read them. The renderer adds when each command is available and what it runs. The menu, the palette and the shortcut list all read from this.
- **Settings:** label, options, current value and how to apply it are defined once. The palette and the Settings screen both read from this.

## Command palette

- Opens with Cmd+K (Ctrl+K on Windows/Linux) through a menu item, "Command Palette…". Ctrl+K on macOS stays the editor's delete-to-line-end. Cmd+K again closes it.
- Works on the welcome screen too.
- Opens when no dialog is open, or in place of the search popup.
- Same panel, rows, highlighting and keys as the search popup (arrows, Ctrl+N/P, Enter, Esc, click outside). No All/Files/Text tabs.
- Two groups: Actions and Settings. Typing filters both by fuzzy match. Actions show their shortcut on the right. Settings show their current value on the right.
- Unavailable commands are hidden, not greyed out.
- Picking a setting swaps the list for its options, with the current one ticked and the setting's name shown in the input area. Typing filters the options. Esc, or Backspace on an empty query, goes back. Picking an option applies it and closes the palette.
- Running an action closes the palette first. Dismissing it restores focus.

### Actions

- Every menu command (new, open, switch project, compile, save PDF, clean build, reveal, settings, sidebar, the three views, sync to PDF, find, find in project, close tab).
- Save all and compile, toggle auto-compile, pin the current tab.
- Keyboard shortcuts (opens Settings on Shortcuts).
- Check for updates, restart to update, install TinyTeX.

Left out for now, because their state is local to one component: sidebar view, problems/log panel, new file and folder, PDF page and zoom.

### Settings entries

Theme, sidebar style (macOS only), TeX installation (choosing Custom opens the folder picker), update channel.

## Settings screen

- Larger modal: nav on the left, the chosen section on the right. Opens on Appearance. Esc or a close button dismisses it. There is no Done button, since changes apply immediately.
- Every setting is a row: name and short hint on the left, control on the right.
- Appearance: theme, sidebar style (macOS only).
- TeX: current status and errors, installation choice with its path, Choose Folder, Install TinyTeX.
- Updates: channel, status, Check Now or Restart to Update.
- Shortcuts: grouped by File, Edit, View, Build and Tabs. Includes the app's own shortcuts that are not menu items (save and compile, find next and previous, Cmd+1..9). General text editing keys are left out. Keys are shown in the platform's notation.

## Testing

- Unit tests: command availability, palette filtering, the setting definitions.
- A test that no two commands share an accelerator.
- Manual check of the palette and Settings in light and dark.

## Left to the builder

File layout, component split, how the existing fuzzy ranking is generalised, exact spacing.
