# Custom Project Name Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user name a project instead of showing its folder name.

**Architecture:** `name` lives in `.latexapp.json`, read and written by the main process. The open project gets updates through a `projectNameChanged` event; recent lists get custom names by reading each recent folder.

**Tech Stack:** Electron, React, TypeScript, vitest.

**Spec:** `docs/superpowers/specs/2026-12-13-project-name-design.md`

## Global Constraints

- No code comments.
- No commits unless the user asks.
- Edits go through the `editor` subagent.
- The folder on disk is never renamed. Export filenames and the window title do not change.

## Review Focus

- `.latexapp.json` with invalid JSON or an array: rename fails with a message, file untouched.
- Unknown keys in the file: survive a rename.
- Renaming: does not trigger a recompile.
- Missing or unreadable recent folder: list and menu show the folder name.
- Saving the prefilled folder name unchanged: no file is created.

---

### Task 1: Read and write the name

**Files:**

- Modify: `src/main/project/settings.ts`
- Test: `src/main/project/settings.test.ts`

**Interfaces:**

- Produces: `ProjectSettings.name: string | null` (trimmed, blank or non-string is null)
- Produces: `readProjectNameSync(root: string): string | null` (null on any error)
- Produces: `writeProjectName(root: string, name: string): Promise<void>`

- [ ] **Step 1: Write failing tests**

Add `name` to the existing "reads valid values" expectation, then:

- `trims the name and ignores blank ones`: `parseSettings('{"name":"  Thesis "}').name === "Thesis"`, `parseSettings('{"name":"   "}').name === null`
- `keeps other keys when renaming`: file `{"engine":"xelatex","custom":1}`, write `"Thesis"`, parsed file equals `{ engine: "xelatex", custom: 1, name: "Thesis" }`
- `removes the name when blank or equal to the folder name`: both inputs delete the `name` key
- `creates no file when there is nothing to store`: write `""` with no file, file still absent
- `creates the file for a new name`
- `refuses to overwrite a non-object file` (`it.each(["not json", "[]", "null"])`): rejects, content unchanged
- `readProjectNameSync returns null for a missing folder`

- [ ] **Step 2:** `npx vitest run src/main/project/settings.test.ts` - expect FAIL
- [ ] **Step 3:** Implement. `writeProjectName` edits the raw parsed object, not `parseSettings` output, and writes 2-space JSON plus newline with `writeFileAtomic` from `./text-files`. Only `ENOENT` counts as a missing file. Error copy: `.latexapp.json is not a JSON object, so the name was not saved.`
- [ ] **Step 4:** Rerun - expect PASS

### Task 2: Session and IPC

**Files:**

- Modify: `src/main/project/session.ts`, `src/main/ipc.ts`, `src/main/menu.ts`, `src/shared/api.ts`, `src/preload/index.ts`
- Test: `src/main/project/session.test.ts`

**Interfaces:**

- Consumes: Task 1
- Produces: `SessionEvents.nameChanged(name: string)`, `ProjectSession.rename(name: string): Promise<void>`
- Produces on `LatexAppApi`:
  - `showProjectMenu(): Promise<void>`
  - `onProjectRenameRequested(listener: () => void): Unsubscribe`
  - `renameProject(name: string): Promise<void>`
  - `onProjectNameChanged(listener: (name: string) => void): Unsubscribe`
  - `getRecentProjectNames(): Promise<Readonly<Record<string, string>>>` (only recents with a custom name)
- Channels: `project:menu`, `project:rename-requested`, `project:rename`, `project:name-changed`, `project:recent-names`

- [ ] **Step 1: Write failing tests**
  - `info uses the custom name`
  - `rename updates info and emits nameChanged once`
  - `an external name edit emits nameChanged but not sourcesChanged`
  - `an external engine edit still emits sourcesChanged`
- [ ] **Step 2:** `npx vitest run src/main/project/session.test.ts` - expect FAIL
- [ ] **Step 3:** Implement in `session.ts`:
  - `info().name` is `settings.name ?? basename(root)`
  - `pdfFileName` falls back to `basename(this.root)`
  - one private method applies new settings and emits `nameChanged` when the display name differs; used by `rename` and the watcher
  - in `#handleExternalChanges`, `.latexapp.json` counts towards `sourcesChanged` only if `rootFile`, `engine` or `autoCompile` changed; `#detectExternalChange` still runs for it so an open editor tab reloads
- [ ] **Step 4:** Wire IPC and preload, following `showFileMenu` / `fileHistoryRequested`. The menu has one item, `Rename Project…`. `nameChanged` broadcasts and calls `onSettingsChanged()` to rebuild the app menu. In `menu.ts` the recent label is `readProjectNameSync(root) ?? basename(root)`.
- [ ] **Step 5:** Rerun tests - expect PASS

### Task 3: Renderer

**Files:**

- Create: `src/renderer/src/components/RenameProjectDialog.tsx`
- Modify: `src/renderer/src/workspace/workspace.ts`, `App.tsx`, `components/Sidebar.tsx`, `components/Welcome.tsx`, `components/ProjectSwitcher.tsx`
- Test: `src/renderer/src/workspace/workspace.test.ts`

**Interfaces:**

- Consumes: Task 2 API
- Produces: `WorkspaceDialog` gains `"rename-project"`; snapshot gains `recentNames: Readonly<Record<string, string>>`; `renameProject(name: string): Promise<string | null>` returns the failure message

- [ ] **Step 1: Write failing tests** (extend the fake API)
  - `a name change updates the project and keeps open tabs`
  - `a rename request opens the rename dialog`
  - `renameProject flushes pending saves before calling the API`
  - `renameProject returns the failure message and keeps the dialog open`
  - `loads recent names with settings`
- [ ] **Step 2:** `npx vitest run src/renderer/src/workspace/workspace.test.ts` - expect FAIL
- [ ] **Step 3:** Implement the workspace changes. Refresh `recentNames` wherever `settings` is loaded from `getSettings`, and after a project is adopted. Success closes the dialog.
- [ ] **Step 4:** Build the UI:
  - Dialog on `Dialog`, title `Rename Project`, one input prefilled with `project.name` and selected on open, Enter submits (ignore while composing), inline `.dialog__error`, hint `Leave empty to use the folder name.`, buttons `Cancel` and `Rename`
  - Sidebar header button: `onContextMenu` calls `showProjectMenu`; ignore macOS ctrl-click in `onClick` as `Welcome.tsx` does
  - Welcome and switcher labels: `recentNames[root] ?? folderName(root)`; the switcher filter matches name or path
- [ ] **Step 5:** `npm run check` - expect all pass
- [ ] **Step 6:** Run the app: rename from the sidebar, check the header, switcher and Open Recent, then clear the name
