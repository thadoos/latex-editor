# Custom project name

## Intent

Let the user name a project instead of always showing its folder name.

## Behaviour

- The name is stored as `name` in the project's `.latexapp.json`.
- Right-clicking the sidebar header offers "Rename Project…", which opens a dialog prefilled with the current name.
- Right-clicking a recent project in Welcome or the project switcher offers the same "Rename Project…" above "Remove from List". It renames that project without opening it.
- The name is trimmed. Saving an empty name removes `name` and falls back to the folder name. The folder on disk is never renamed.
- The custom name shows in the sidebar header, Welcome recents, the project switcher (which also filters by it) and File > Open Recent. Full paths stay where they are shown today.
- External edits to `name` update the open project.
- Saving a name equal to the folder name also removes `name`.
- A name change alone does not trigger a recompile.

## Writing `.latexapp.json`

- Keys other than `name` are preserved, including unknown ones.
- A missing file is created.
- A file that is not a JSON object is left untouched and the rename fails with an error.
- A symbolic link is left untouched and the rename fails with an error.

## Non-goals

- Naming a project in the New Project dialog.
- Changing export filenames or the window title.

## Approaches

- **In `.latexapp.json` (chosen):** travels with the folder and through git; recent lists must read each folder's file.
- **In app settings:** no file added to the project, but local to one machine and lost if the folder moves.
