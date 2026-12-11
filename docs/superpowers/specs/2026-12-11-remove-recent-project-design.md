# Remove a project from the recent list

## Intent

Tidy the project list: stop tracking a project the user no longer cares about. Nothing on disk is touched.

## Behaviour

- Right-click a project row on the Welcome screen or in the project switcher: a menu with one item, "Remove from List".
- Choosing it removes the project from recents and forgets its saved layout (tabs, pane sizes). No confirmation, since reopening the folder adds it back.
- File > Open Recent updates to match.
- Works for entries whose folder is missing.
- The open project cannot be removed. The switcher already hides it.

## Non-goals

Deleting or trashing folders, multi-select removal, "Clear list", a visible remove button, closing the open project.

## Approaches

- A. Hover "x" on each row: most discoverable, one click, adds clutter to rows.
- B. Right-click menu (picked by the user): rows stay clean, harder to discover.
- C. "Manage Projects" dialog: bulk removal, too much for a list capped at 10.

## How

- Native Electron context menu, popped up by the main process (builder's call: no positioning or dismissal code, and it does not trip the switcher's outside-click close).
- A new IPC channel from the renderer asks for the menu for a given root. Main ignores roots that are not in the recent list or that are the open project.
- `AppSettingsStore.forgetProject` drops the recent entry and `projectLayouts[root]`. The automatic cleanup on a failed open uses `removeRecentProject`, which must keep the layout, since the folder may only be temporarily unavailable.
- Main tells the renderer after a removal so it refreshes its settings. Layout saves send only the current project and main merges them per project, so a save cannot restore a forgotten layout.

## Tests

Settings store: removal drops the entry and its layout; the failed-open path keeps the layout.
