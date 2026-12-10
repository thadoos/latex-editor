# Vim mode

## Intent

An opt-in Vim mode for the LaTeX editor that fits the rest of the app (level 2 of the scoping).

## Goals

- Motions, operators, text objects, visual mode, registers, macros, `/` and `:s`.
- `:w`, `:q`, `:wq` drive the app's own save and close.
- No daily shortcut clashes between Vim and the app.
- Themed command line and mode indicator.

## Non-goals

- Routing `/` through the app's find bar.
- LaTeX text objects (environments, math).
- User mappings or a vimrc.
- Vim keys outside the editor (file tree, PDF, palette).

## Approaches

- **`@replit/codemirror-vim` (picked):** mature, native to CodeMirror 6. Its search UI is separate from ours.
- **Own keymap:** full control, but a large amount of code for a worse result.

## Design

**Setting.** `vimMode` boolean, off by default, in a new "Editor" settings section, also available from the command palette.

**Extension.** Vim sits in a CodeMirror `Compartment` ahead of all other keymaps. Toggling reconfigures the live view and every cached file state, so undo history survives. New states take the current value.

**Ex commands.**

| Command | Action                                                   |
| ------- | -------------------------------------------------------- |
| `:w`    | Same as Cmd/Ctrl+S: save all and compile                 |
| `:q`    | Close the current tab. A file with a conflict stays open |
| `:wq`   | `:w`, then `:q` once the save succeeds                   |

**Shortcuts.** While the editor has focus, Vim gets the keys it binds and the app keeps the rest. The window key handler ignores events the editor has already handled. Cmd shortcuts on macOS are unaffected.

On Windows and Linux this means Vim takes chords such as Ctrl+F, B, O, W and V while the editor has focus. Those app actions stay reachable from the menu and palette.

**Escape.** Closes an open completion and leaves insert mode in one press.

**Look.** Mode indicator and command line use the app's theme variables, in light and dark.

**Tab switches.** Opening another file starts in normal mode.

## Testing

- Unit: setting parse and sanitise, reconfiguring cached states, Ex command wiring.
- Manual: Windows/Linux chords against menu accelerators, Escape with completions and snippets, tab switching.

## To verify early

- A key handled by Vim does not also fire its menu accelerator.
- How mode and plugin state behave across `view.setState`.
