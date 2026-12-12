# Git Merge and Conflict Resolution Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pull and Sync merge diverged work from two machines, and conflicts are resolved, finished or aborted in the app without ever losing text.

**Architecture:** `GitRepository` gains merge state, safety guards, finish, abort and whole-file resolve behind its existing serialized queue. The renderer orchestrates a merge (fetch, then `Workspace.runLocked`: lock, flush, merge, reload, unlock), and a CodeMirror extension highlights conflict blocks in the normal editor. In-app merging is switched on last (Task 11), after every way out of a merge exists.

**Tech Stack:** Electron, React 19, TypeScript (strict), CodeMirror 6 (`@codemirror/merge` `presentableDiff`), vitest, system `git`.

**Spec:** `docs/superpowers/specs/2026-12-12-git-merge-conflicts-design.md` (builds on the phase 1 and phase 2 specs). Executors read both.

## Global Constraints

- Stay on `feat/git-phase-3`. Never create branches or worktrees. Commit per task with short conventional messages, no co-author or agent attribution. Do not stage the unrelated untracked partial-staging spec.
- Code contains NO comments (`local/no-comments`); `noInlineConfig: true`, so no eslint-disable. Fix root causes.
- `npm run check` (typecheck, lint `--max-warnings 0`, prettier `printWidth: 100`, tests) passes after every task.
- Strict TS (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`), double quotes, semicolons, trailing commas, `readonly` fields, `#private`, `import type`, `node:` prefixes, relative imports.
- IPC: channel in `IpcChannel` and `LatexAppApi` (`src/shared/api.ts`), handler via `handle(...)` in `src/main/ipc.ts` with `require*` validation, method in `src/preload/index.ts`.
- Git stays non-interactive. All git calls go through `GitRepository.#git` (keeps `--literal-pathspecs`) inside `#enqueue`. Project paths pass `assertProjectPath`.
- Reuse before adding: `Dialog`/`Modal`, `FloatingMenu`, `ChangeSection`, `ChangeRow`, `GitIcon`, `.button`, `.button--danger`, `.scm-commit__button`, `readTextFile`/`decodeText`, `#dispatchToStates`, `externalReload`.
- UI is calm and muted: only tokens from `src/renderer/src/styles.css`; no loud accent fills, no single-side (lopsided) borders; icon buttons have `aria-label` and `title`; add `.app[data-interface="flat"]` overrides where shadows are used.
- `EditorView.theme` accepts only selectors starting with `&` or a plain class. Never `&light` or `&dark` (they throw at module load and blank the app).
- "Merging" means `MERGE_HEAD` exists. Banner, side labels and conflict buttons appear only while merging. Safety guards on unmerged and resolved files apply always.
- Labels, verbatim: "This computer", "Other machine", "Keep this computer", "Keep other", "Keep both" (blocks); "Keep this computer's", "Keep the other", "Delete" (whole file); "Merge in progress", "Abort", "Finish merge", "Mark resolved", "Show backup".
- Never use the em dash character in code, copy or commit messages.

## Review Focus

- A conflicted file name with spaces or non-ASCII letters must classify, resolve and stage like any other. Pinned in Task 8.
- A CRLF file with markers must be refused by Stage exactly like an LF one. Pinned in Task 3.
- A terminal merge rewrites a file that has unsaved edits: the disk-changed banner appears, and "Keep my version" saves the merged disk version first. Pinned in Task 4.
- Project switch, window close or bib add while a merge runs must wait or refuse, never write mid-merge. Pinned in Task 6.
- A terminal `git merge --no-commit` with no conflicts and no change against HEAD still shows the banner and can be finished. Pinned in Task 7.

## File Structure

| File                                                        | Responsibility                                                              |
| ----------------------------------------------------------- | --------------------------------------------------------------------------- |
| `src/shared/conflicts.ts` (new)                             | Marker parsing, marker detection, block resolution, whole-file choice table |
| `src/main/git/merge-fixtures.ts` (new)                      | Temp-repo merge scenarios for tests                                         |
| `src/main/git/repository.merge.test.ts` (new)               | Merge state, guards, merge, finish, abort, resolve                          |
| `src/main/backup.ts` (new)                                  | Timestamped backup folders                                                  |
| `src/renderer/src/editor/conflict-view.ts` (new)            | CodeMirror highlighting, block buttons, next/previous                       |
| `src/renderer/src/components/git/MergeBanner.tsx` (new)     | Banner, abort dialog                                                        |
| `src/renderer/src/components/git/ConflictChoices.tsx` (new) | Whole-file choice buttons                                                   |
| `src/renderer/src/components/git/ConflictBar.tsx` (new)     | Per-file bar above the editor                                               |

Task order: 1, 2, 3 (merge state and main-process safety), 4, 5 (backup and renderer safety), 6 (editor lock), 7 (finish and abort), 8, 9, 10 (resolution UI), 11 (switch merging on).

---

### Task 1: Conflict marker parser (shared, pure)

**Depends on:** nothing.

**Files:**

- Create: `src/shared/conflicts.ts`, `src/shared/conflicts.test.ts`

**Interfaces (produces):**

```ts
export const DEFAULT_MARKER_SIZE = 7;
export interface TextRange {
  readonly from: number;
  readonly to: number;
}
export interface ConflictBlock {
  readonly from: number;
  readonly to: number;
  readonly ours: TextRange;
  readonly base: TextRange | null;
  readonly theirs: TextRange;
}
export type BlockChoice = "ours" | "theirs" | "both";
export function parseConflicts(text: string, markerSize?: number): ConflictBlock[];
export function hasConflictMarkers(text: string, markerSize?: number): boolean;
export function resolveBlock(
  text: string,
  block: ConflictBlock,
  choice: BlockChoice,
): { readonly from: number; readonly to: number; readonly insert: string };
```

- A marker line is exactly `markerSize` copies of `<`, `|`, `=` or `>` followed by a space, `\r` or end of line (`=` allows no label).
- `from` is the start of the `<<<<<<<` line; `to` is past the newline of the `>>>>>>>` line (or end of text). Section ranges hold whole content lines including their newlines; `base` is set for diff3/zdiff3 (`|||||||`). Unterminated or out-of-order blocks are ignored.
- `hasConflictMarkers` is true for any `<`, `|` or `>` marker line, even outside a complete block; `=` alone does not count.

- [ ] **Step 1: Write failing tests** with `const two = "a\n<<<<<<< HEAD\nO\n=======\nT\n>>>>>>> other\nb\n"`:
  - `parses a merge block`: one block; slicing `ours`/`theirs` gives `"O\n"` / `"T\n"`; `base` null.
  - `parses diff3 and zdiff3 base sections`: base slice is `"B\n"`; a nested marker of size 9 inside base does not end the block.
  - `handles CRLF`, `handles an empty side`, `handles two blocks`, `handles no trailing newline`.
  - `ignores unterminated blocks` (parse returns `[]` but `hasConflictMarkers` is true).
  - `a lone ======= line is not a marker`; `<<<<<<<< eight is not a size 7 marker`; `honours marker size 10`.
  - `keep this computer`, `keep other`, `keep both`: applying `resolveBlock` to `two` gives `"a\nO\nb\n"`, `"a\nT\nb\n"`, `"a\nO\nT\nb\n"`; with a base section the base never survives.
- [ ] **Step 2: Run** `npx vitest run src/shared/conflicts.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `src/shared/conflicts.ts` as a single line-by-line scan.
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Commit** `feat: add conflict marker parser`.

### Task 2: Merge state in status, watcher fix, conflict diff

**Depends on:** 1.

**Files:**

- Create: `src/main/git/merge-fixtures.ts`, `src/main/git/repository.merge.test.ts`
- Modify: `src/shared/git.ts`, `src/main/git/parse.ts`, `src/main/git/parse.test.ts`, `src/main/git/repository.ts`, `src/main/git/git-watcher.ts`, `src/main/git/git-service.test.ts`, `src/main/ipc.ts`, status fixtures in `src/renderer/src/git/git-store.test.ts` and `src/renderer/src/components/git/*.test.ts` (let `npm run typecheck` find them)

**Interfaces (produces):**

```ts
export type GitConflictCode = "DD" | "AU" | "UD" | "UA" | "DU" | "AA" | "UU";
export type GitConflictResolution = "markers" | "choose" | "terminal";
export interface GitConflict {
  readonly code: GitConflictCode;
  readonly resolution: GitConflictResolution;
  readonly markerSize: number;
}
```

- `GitChange` gains `readonly conflict?: GitConflict` (only on `kind: "conflicted"`). `GitRepoStatus` gains `readonly merging: boolean` and `readonly unresolved: number` (count of all `u` records, including outside the project).
- `ParsedStatus` gains `unmerged: readonly { path: string; code: GitConflictCode; modes: readonly string[] }[]` (repo-relative paths, stage modes m1..m3).
- `GitRepository.metadataDirs(): Promise<string[]>`: `rev-parse --git-dir --git-common-dir`, each `path.resolve`d against the root, deduplicated; `[]` outside a repo.
- `watchGitMetadata(dirs: readonly string[], onChange: () => void, debounceMs?: number): { close(): void }`; relevant filenames are `HEAD`, `index`, `MERGE_HEAD` and `refs/...`; `.lock` files ignored.
- In `merge-fixtures.ts`:
  - `git(cwd: string, ...args: string[]): string`
  - `type Files = Record<string, string | Uint8Array | null>` (`null` deletes)
  - `makeMergeRepo(base: Files, ours: Files, theirs: Files, folder?: string): Promise<string>`: repo on `main` with test identity, `commit.gpgsign=false`, the other side on branch `other`, `main` checked out. Returns the repo top. With `folder`, callers put paths under it.
  - `startMerge(root: string): void` (`spawnSync` of `git merge other`, exit status ignored)
  - `EVERY_KIND: { base: Files; ours: Files; theirs: Files }` producing: `both.tex` UU, `add.tex` AA, `gone-there.tex` UD, `gone-here.tex` DU, `ren.tex` DD with `ren-ours.tex` AU and `ren-theirs.tex` UA (delete plus add of identical multi-line content on each side), `img.bin` UU with NUL bytes.

Classification, first match wins: any mode `160000` is `terminal`; code other than `UU`/`AA`, or any mode `120000`, is `choose`; `git check-attr -z merge conflict-marker-size` giving a `merge` value other than `unspecified`, `set`, `text`, `union` is `choose`; a NUL in the first 8000 bytes of stage 2 or 3 is `choose`; otherwise `markers`. `markerSize` is the attribute when it is a positive integer, else 7. Run `check-attr` and `cat-file blob :2:<path>` from the repo top.

- [ ] **Step 1: Write failing tests.**
  - `parse.test.ts`: `keeps the XY code of unmerged records` (all seven codes), `counts unmerged records outside the prefix`.
  - `repository.merge.test.ts`:
    - `reports every conflict kind`: `EVERY_KIND` gives the codes above; `resolution` is `markers` for `both.tex` and `add.tex`, `choose` for the rest; `merging` true; `unresolved` 8.
    - `merge attribute and marker size`: `.git/info/attributes` with `both.tex -merge` gives `choose`; `*.tex conflict-marker-size=10` gives `markerSize` 10.
    - `a project in a subfolder reports outside conflicts in the count only`: 2 conflicts, 1 under `paper/`, repo opened at `paper`: `unresolved` 2, one conflicted change.
    - `stash pop conflicts are unresolved but not merging`.
    - `the conflict diff compares against stage 2`: `diffSides` unstaged for `both.tex` has `original` equal to ours content, not `""`.
  - `git-service.test.ts`: update the two watcher tests to the array form; add `fires on MERGE_HEAD for a project in a subfolder` and `fires on MERGE_HEAD in a linked worktree` (`git worktree add`, watch `await repo.metadataDirs()`, run `startMerge`, `vi.waitFor` the callback).
- [ ] **Step 2: Run** `npx vitest run src/main/git`. Expected: FAIL for the new tests.
- [ ] **Step 3: Implement.** `#readState` sets `merging` from `rev-parse -q --verify MERGE_HEAD` and refines each conflicted change. `#diffSides` uses `:2:./<path>` for the unstaged original when `ls-files -u` lists the path. In `ipc.ts`, build the watcher from `await repository.metadataDirs()`, and rebuild it after a successful `gitInit`.
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Commit** `feat: report merge state and conflict kinds`.

### Task 3: Main-process safety guards

**Depends on:** 1, 2.

**Files:**

- Modify: `src/main/git/repository.ts`
- Test: `src/main/git/repository.merge.test.ts`

**Interfaces:** no signature changes; existing methods refuse with these messages.

| Case                                                        | Methods                                                                                                    | Message                                             |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| merging                                                     | `unstage`, `unstageAll`, `pull`, `sync`, `switchBranch`, `createBranch`, `discard` with more than one path | `A merge is in progress. Finish or abort it first.` |
| a target is unmerged                                        | `unstage`, `unstageAll`, `discard`                                                                         | `<path> is conflicted. Resolve it instead.`         |
| unmerged target with resolution `choose` or `terminal`      | `stage`, `stageAll`                                                                                        | `Choose a version of <path> first.`                 |
| markers in a conflicted or previously resolved working file | `stage`, `stageAll`                                                                                        | `<path> still has conflict markers.`                |
| markers in the index blob of a resolved file                | `commit`                                                                                                   | `<path> still has conflict markers.`                |

- Resolved files come from `ls-files -z --resolve-undo`, unmerged ones from `ls-files -z -u`, both run at the repo top; `.` as a target covers everything under the project prefix.
- resolve-undo survives commits, so `commit` checks all of it only while merging, and otherwise only its paths that are also in `diff --cached --name-only`.
- Text is checked with `decodeText` then `hasConflictMarkers(text, markerSize)`. Skip missing files and files containing NUL. Plain files that never conflicted are never scanned.

- [ ] **Step 1: Write failing tests** (each asserts the refusal AND that index and worktree are unchanged):
  - `unstaging a cleanly merged file is refused during a merge`
  - `unstage all and multi-file discard are refused during a merge`
  - `discard and unstage are refused on a conflicted file` (also for a stash pop conflict)
  - `switch, create, pull and sync are refused during a merge`
  - `stage and stage all refuse leftover markers`, `stage refuses markers in a CRLF file`, `stage refuses markers in a diff3 base section`
  - `stage all does not silently resolve a binary or modify/delete conflict`
  - `commit refuses markers staged from a terminal` (`git add` the marked file, then `repo.commit`)
  - `commit refuses markers after a stash pop resolved in a terminal`
  - `markers in a file that never conflicted are allowed`
  - `a resolved file with ======= only can be staged`
- [ ] **Step 2: Run** `npx vitest run src/main/git/repository.merge.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** private helpers `#isMerging()`, `#unmerged()`, `#resolved()` and `#markedFile(paths, source: "worktree" | "index")`, and call them from the methods above.
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Commit** `fix: refuse git actions that lose changes during a merge`.

### Task 4: Backups and "Keep my version"

**Depends on:** nothing (ordered here so later tasks can use it).

**Files:**

- Create: `src/main/backup.ts`, `src/main/backup.test.ts`
- Modify: `src/main/project/session.ts` (+ test), `src/shared/api.ts`, `src/main/ipc.ts`, `src/main/index.ts`, `src/preload/index.ts`, `src/renderer/src/workspace/workspace.ts` (+ test)

**Interfaces (produces):**

```ts
export interface BackupEntry {
  readonly path: string;
  readonly area: "files" | "staged";
  readonly data: Uint8Array;
}
export function createBackup(
  backupRoot: string,
  label: string,
  entries: readonly BackupEntry[],
): Promise<string>;
```

- Returns the new folder, made with `mkdtemp` as `<backupRoot>/<ISO time with ":" and "." replaced by "-">-<label>-XXXXXX`; each entry is written to `<folder>/<area>/<path>`. Any failure throws. Nothing is ever deleted.
- `ProjectSession.backupFile(relativePath: string, backupRoot: string): Promise<string | null>`: backs up the raw disk bytes and returns their decoded text; `null` if the file does not exist.
- `LatexAppApi.backupFile(path: string): Promise<string | null>` (channel `"file:backup"`). `IpcDependencies` gains `backupRoot: string`, set in `index.ts` to `join(app.getPath("userData"), "backups")`.

`Workspace.keepMine` always backs up first (a superset of the spec's merge cases, and it covers terminal merges without guessing). Then it uses the returned text as the save base, so a second disk change raises the conflict again instead of being overwritten. If the backup throws, the conflict stays and nothing is written.

- [ ] **Step 1: Write failing tests.**
  - `backup.test.ts`: `writes entries mirroring relative paths`, `two backups never share a folder`, `throws when the backup root is a file`.
  - `session.test.ts`: `backupFile copies the disk bytes, CRLF included, and returns decoded text`.
  - `workspace.test.ts`: `keep my version backs up the disk text before overwriting` (assert call order and that the disk ends with the buffer), `keep my version does nothing when the backup fails`, `keep my version does not overwrite a newer disk change`, `a terminal merge over unsaved edits keeps both texts` (dirty buffer, disk changed, notify file change: conflict set; `keepMine`: backup received the merged text).
- [ ] **Step 2: Run** those three files. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Commit** `fix: back up the disk version before keeping the editor's`.

### Task 5: Renderer merge state, safety UI, flush before stage, compile pause

**Depends on:** 2, 3.

**Files:**

- Modify: `src/renderer/src/workspace/workspace.ts` (+ test), `src/renderer/src/git/git-store.ts` (+ test), `src/renderer/src/git/use-project-git-store.ts`, `src/renderer/src/App.tsx`, `src/renderer/src/components/git/{SourceControlView,ChangeRow,BranchPicker,SyncButton}.tsx`, `src/renderer/src/components/git/sync-format.ts` (+ test)

**Interfaces (produces):**

- `WorkspaceSnapshot` gains `merging: boolean`, `unresolved: number`, `conflicts: ReadonlyMap<string, GitConflict>` (project paths); the existing `conflictPaths` keeps meaning disk-changed buffers. `Workspace` refreshes them from `gitState()` in `#adopt` and on `onGitChanged` (this also replaces the lazy `#gitRepo` probe).
- In `git-store.ts`: `export interface EditorSession { saveAll(): Promise<boolean> }`; `new GitStore(api, editors: EditorSession, drafts: DraftBinding | null = null)`; `useProjectGitStore(root, editors)` receives the `Workspace`.
- `GitStore.stage` and `stageAll` call `editors.saveAll()` first; on `false` set error `Resolve save conflicts before staging` and do not stage.
- `canSync` takes `merging: boolean`; blocked reason `Finish or abort the merge first`.

Auto-compile paths (`#autoCompile`, `#adopt`, `#setTexStatus`, `setAutoCompile`) go through one method that refreshes git status first and skips while `unresolved > 0`. When `unresolved` drops to 0 and auto-compile is on, request one compile. `compileNow`, `saveAllAndCompile` and `cleanBuild` stay ungated.

UI:

- Conflicted changes render in their own first `ChangeSection` titled "Conflicts" (no section actions), removed from "Changes".
- Conflicted rows: no discard and no unstage; the plus button (label "Mark resolved") only when `conflict.resolution === "markers"`.
- While merging: no "Unstage all", no per-row unstage, no "Discard all"; Sync and Pull disabled; branch switch and create disabled in `BranchPicker`. Push and Fetch stay.

- [ ] **Step 1: Write failing tests.**
  - `git-store.test.ts`: `stage flushes buffers before staging`, `stage all does not stage when buffers cannot be saved`.
  - `workspace.test.ts`: `does not compile on open while files are unresolved`, `does not auto compile after a save while unresolved`, `manual compile still works while unresolved`, `compiles once when the last conflict is resolved`, `exposes conflicts by path`.
  - `sync-format.test.ts`: `sync is blocked while merging`.
- [ ] **Step 2: Run** `npx vitest run src/renderer`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Commit** `fix: guard the source control view during a merge`.

### Task 6: Editor lock and reload

**Depends on:** 5.

**Files:**

- Modify: `src/renderer/src/editor/latex-extensions.ts`, `src/renderer/src/workspace/workspace.ts` (+ test)

**Interfaces (produces):**

- `export const lockCompartment = new Compartment()` and `lockExtension(locked: boolean): Extension`: when locked, `EditorState.readOnly.of(true)`, `EditorView.editable.of(false)`, and `EditorState.changeFilter.of((tr) => tr.annotation(externalReload) === true)` (buttons and `insertText` bypass `readOnly`, the filter does not). `createLatexState` takes a `locked` argument.
- `Workspace.runLocked<T>(task: () => Promise<T>): Promise<{ readonly value: T } | null>`

`runLocked` order: return `null` if already locked; lock every state (lock before flush so nothing can be typed in between); `saveAll()`, and if it fails unlock, set error `Resolve save conflicts first`, return `null`; run `task`; in `finally`, reload every open editable file, refresh git status, unlock.

- Reload: a file whose disk text changed gets a **fresh** `EditorState` (cursor clamped), so undo cannot restore pre-merge text that autosave would then write over the other side. Unchanged files keep their state and history. A clean buffer whose file is gone has its tab closed.
- While locked: `#handleExternalChange` returns early; `openProject` and `createProject` refuse with `Wait for the merge to finish`; `addBibEntry` returns `{ ok: false, kind: "dirty", message: "Wait for the merge to finish" }`; `flushForClose` (used by menu project switch, window close and update) first awaits the lock.

- [ ] **Step 1: Write failing tests** in `workspace.test.ts`:
  - `editors are read-only while locked` (a user dispatch and `insertText` change nothing; `state.readOnly` is true; a file opened during the task is locked too)
  - `flushes unsaved text before the task runs`
  - `does not run the task when a save conflicts`
  - `reloads open files after the task`, `unlocks when the task throws`
  - `undo after a merge does not bring back pre-merge text` (also firing the file-changed event inside the task)
  - `closes a clean tab whose file the merge deleted`
  - `flush for close waits for a running merge`, `opening a project and adding a bib entry are refused while locked`
- [ ] **Step 2: Run** `npx vitest run src/renderer/src/workspace`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Commit** `feat: lock editors and reload around git operations`.

### Task 7: Finish merge, abort with backup, banner

**Depends on:** 3, 4, 5, 6. Works on merges started in a terminal.

**Files:**

- Create: `src/renderer/src/components/git/MergeBanner.tsx`
- Modify: `src/main/git/repository.ts`, `src/main/git/git-service.ts`, `src/shared/git.ts`, `src/shared/api.ts`, `src/main/ipc.ts`, `src/preload/index.ts`, `src/renderer/src/git/git-store.ts` (+ test), `src/renderer/src/components/git/SourceControlView.tsx`, `src/renderer/src/styles.css`
- Test: `src/main/git/repository.merge.test.ts`

**Interfaces:**

- Consumes: `createBackup`, `runLocked`, guard helpers from Task 3.
- Produces:
  - `GitRepository.open(root: string, options?: { readonly backupRoot?: string })`
  - `finishMerge(): Promise<GitActionResult>`
  - `abortMerge(): Promise<{ readonly backup: string | null; readonly message: string | null }>` (`message: null` means success)
  - `type GitAbortResult = { readonly ok: boolean; readonly message: string | null; readonly backedUp: boolean }`
  - API `gitFinishMerge()`, `gitAbortMerge(): Promise<GitAbortResult>`, `gitShowBackup(): Promise<void>` (`shell.openPath` of the last backup remembered in `ipc.ts`; takes no path from the renderer)
  - `EditorSession` gains `runLocked`; `GitStore.finishMerge()`, `abortMerge()`, `showBackup()`, `dismissBackupNotice()`, snapshot `backupNotice: boolean`

`finishMerge`: refuse if not merging (`No merge is in progress.`) or anything is unmerged (`Resolve every conflicted file first.`); refuse markers in resolved index blobs; `commit --no-edit --cleanup=strip`; map identity errors to `IDENTITY_MESSAGE`. No "nothing staged" or "outside this project" checks. `commit()` now refuses while merging with `A merge is in progress. Use Finish merge.`

`abortMerge`, at the repo top, in this order:

1. Refuse if not merging.
2. Back up. Paths are the union of `diff --name-only -z --no-renames HEAD` and `diff --name-only -z --no-renames --cached HEAD`. `files` gets each existing working copy (unresolved ones as they are); `staged` gets the stage 0 blob where it differs from the working copy or the file is missing. If this throws, return `Couldn't save a backup, so nothing was changed.` plus the error, and stop.
3. `update-index -q --refresh` (non-zero exit is expected with unmerged paths).
4. `restore --worktree` for paths that are in both `diff --cached HEAD` and `diff` (worktree against index) and are NOT unmerged (all `--name-only -z --no-renames`).
5. `merge --abort`. On failure return git's output plus ` Your files are saved in the backup.`

Store: `finishMerge` flushes (`saveAll`), acts, reloads history. `abortMerge` runs `api.gitAbortMerge` inside `editors.runLocked`, sets `backupNotice` when `backedUp` (also on failure), refreshes status and history.

UI:

- `MergeBanner` replaces `CommitBox` when `status.merging`. It is a `div.scm-merge` (8px 10px padding, `1px solid var(--hairline)` on all sides, `var(--radius)`, `var(--control)` background, no shadow, no colored edge): title "Merge in progress" (weight 600, `var(--text)`); one `var(--muted)` 12px line reading "N files to resolve" or "Ready to finish"; if `unresolved` exceeds the project's conflicted count, a second muted line "N conflicted files are outside this project folder. Resolve them in a terminal, or abort."; a button row with 8px gap: `.button` "Abort" and `.button.button--primary.scm-commit__button` "Finish merge" (reuses the muted primary), disabled while `unresolved > 0` or busy.
- Abort opens `Dialog` "Abort merge": "Go back to how things were before the merge? Staged and resolved changes are discarded. A backup of your files is saved first." Footer: `.button` Cancel, `.button.button--danger` Abort.
- When `backupNotice`, show a muted `.scm-merge` notice "Merge aborted. A backup was saved." (or "A backup was saved." after a failure) with `.button` "Show backup" and a close icon button.
- While merging, hide the "No changes" empty state.

- [ ] **Step 1: Write failing tests.**
  - Finish: `finishes a resolved merge with two parents and no Conflicts list in the message`, `finishes when nothing differs from HEAD`, `finishes a no-commit merge without conflicts`, `finishes from a subfolder project with changes outside it`, `refuses with unresolved files`, `refuses markers staged from a terminal`, `commit is refused during a merge`.
  - Abort: `aborts after a merged file was edited` (edit is in `files/`), `aborts with unresolved files and backs them up as they are`, `keeps unstaged edits in untouched files`, `backup holds a staged change in an untouched file` (staged version under `staged/` when the worktree differs, else under `files/`), `backup covers files outside the project folder`, `does not abort when the backup fails` (`backupRoot` is a file; `MERGE_HEAD`, index and worktree unchanged), `reports the backup when git refuses the abort` (untracked file recreated over a deleted one).
  - Store: `finish flushes first and stops on a save conflict`, `abort runs locked and raises the backup notice`, `abort does not run when the editors cannot be saved`.
- [ ] **Step 2: Run** the two test files. Expected: FAIL.
- [ ] **Step 3: Implement** main, IPC, store and UI.
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Verify by hand:** `npm run dev`, open a scratch project, start a conflicting `git merge` in a terminal. The banner appears without refocusing the window; Abort asks, restores, and "Show backup" opens the folder.
- [ ] **Step 6: Commit** `feat: finish or abort a merge in the app`.

### Task 8: Whole-file conflict choices

**Depends on:** 4, 6, 7.

**Files:**

- Create: `src/renderer/src/components/git/ConflictChoices.tsx`
- Modify: `src/shared/conflicts.ts` (+ test), `src/shared/git.ts`, `src/main/git/repository.ts`, `src/main/git/git-service.ts`, `src/shared/api.ts`, `src/main/ipc.ts`, `src/preload/index.ts`, `src/renderer/src/git/git-store.ts` (+ test), `src/renderer/src/components/git/ChangeRow.tsx`, `src/renderer/src/components/git/GitIcons.tsx`, `src/renderer/src/styles.css`
- Test: `src/main/git/repository.merge.test.ts`

**Interfaces (produces):**

- `type GitConflictChoice = "ours" | "theirs" | "delete"` in `src/shared/git.ts`
- `conflictChoices(code: GitConflictCode): readonly GitConflictChoice[]`: `UU`,`AA` give `ours, theirs`; `UD`,`AU` give `ours, delete`; `DU`,`UA` give `theirs, delete`; `DD` gives `delete`.
- `needsWholeFileChoice(path: string, conflict: GitConflict): boolean`: `resolution === "choose"`, or `"markers"` with `!isEditable(path)`; false for `terminal`.
- `GitRepository.resolveConflict(path: string, choice: GitConflictChoice): Promise<GitActionResult>`; API `gitResolveConflict(path, choice)`; `GitStore.resolveConflict(path, choice)` running inside `editors.runLocked`.
- `ConflictChoices({ conflict, onChoose, className, disabled })`: one button per `conflictChoices(conflict.code)` with the verbatim whole-file labels.

`resolveConflict`: `assertProjectPath`; require merging, the path unmerged, resolution not `terminal` and `choice` in the table; back up the current working copy if it exists (it may hold hand merges; refuse if the backup fails); `ours`/`theirs` is `checkout --ours|--theirs -- path` then `add -- path`; `delete` is `rm -f -q -- path`.

UI: a conflicted row needing a whole-file choice (while merging) has a "Resolve" icon button (`check`) opening a `FloatingMenu` (`role="menu"`, `align="end"`, width 190, items `.menu__item scm-menu-item`) holding `ConflictChoices`. A `terminal` conflict row has no action and its tooltip adds "Resolve in a terminal".

- [ ] **Step 1: Write failing tests.**
  - `conflicts.test.ts`: the choice table and `needsWholeFileChoice`.
  - Repository: `resolves every kind with each offered choice` (table-driven over `EVERY_KIND`, fresh repo per case; check file content, staged state and that the path is no longer unmerged), `rename/rename entries resolve one by one and the merge finishes`, `keep other on a binary writes their bytes`, `backs up a hand merged copy before overwriting it`, `does nothing when the backup fails`, `refuses a choice not offered`, `refuses without MERGE_HEAD`, `handles spaces and non-ASCII names`.
  - Store: `resolving a conflict runs locked`.
- [ ] **Step 2: Run** those files. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Commit** `feat: resolve whole-file conflicts`.

### Task 9: Conflict blocks in the editor

**Depends on:** 1, 5, 6.

**Files:**

- Create: `src/renderer/src/editor/conflict-view.ts`, `src/renderer/src/editor/conflict-view.test.ts`
- Modify: `src/renderer/src/editor/latex-extensions.ts`, `src/renderer/src/workspace/workspace.ts` (+ test)

**Interfaces (produces):**

```ts
export const setConflictMode = StateEffect.define<number | null>();
export function conflictExtension(): Extension;
export function conflictBlocks(state: EditorState): readonly ConflictBlock[];
export function conflictResolution(
  state: EditorState,
  block: ConflictBlock,
  choice: BlockChoice,
): TransactionSpec;
export const nextConflict: StateCommand;
export const previousConflict: StateCommand;
```

- The effect value is the marker size; `null` turns highlighting off. `Workspace` sets it on every open state (at creation, after status refresh, after reload) as `merging && conflict?.resolution === "markers" ? conflict.markerSize : null`. Files git does not report as conflicted are never parsed.
- A `StateField` holds size, blocks and decorations (block widgets must come from a field) and re-parses on document change. Keys: `F8` next, `Shift-F8` previous (wrapping), added before `defaultKeymap`.

Block UI, all via `EditorView.theme` with plain class selectors and line decorations (no borders on lines):

- Header widget above the `<<<<<<<` line, `.cm-conflict-bar`: flex row, 8px gap, 2px 8px padding, `var(--hover)` background, `1px solid var(--hairline)` all round, `var(--radius)`, `var(--font-ui)` 12px. Left: "This computer" in `var(--muted)`. Right: `.button` (height 22px) "Keep this computer", "Keep other", "Keep both". Buttons `preventDefault` on mousedown and dispatch `conflictResolution` for the block found by its current `from`, with `userEvent: "input"` so undo works.
- A second `.cm-conflict-bar` without buttons above the `=======` line, reading "Other machine".
- Ours lines: `color-mix(in srgb, var(--accent) 8%, transparent)`. Theirs lines: same mix of `var(--success)`. Base lines: `var(--active-line)`. Marker lines: text `var(--faint)`.
- Differing words: `presentableDiff(ours, theirs)` from `@codemirror/merge`, marked in each side with a 22% mix of that side's color, 2px radius. Skip word marks when a block exceeds 20000 characters.

- [ ] **Step 1: Write failing tests** in `conflict-view.test.ts` (state only, no DOM):
  - `the extensions and theme load` (`createLatexState(text, hooks, false, false)` does not throw)
  - `parses nothing until conflict mode is on`
  - `keep this computer`, `keep other`, `keep both` (apply `conflictResolution`, compare the document)
  - `resolving the first of two blocks keeps the second intact`
  - `undo restores the whole block`
  - `next and previous wrap around`
  - `marks only differing words`
  - `handles a diff3 base section`
  - In `workspace.test.ts`: `turns conflict mode on only for conflicted files while merging`, and off after the file is staged.
- [ ] **Step 2: Run** those files. Expected: FAIL.
- [ ] **Step 3: Implement** and add `conflictExtension()` to `latexExtensions`.
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Verify** in `npm run dev`: the window renders (not blank) and the DevTools console is clean; in a terminal merge, blocks highlight in light and dark, Vim mode, typing, undo and autosave still work.
- [ ] **Step 6: Commit** `feat: highlight and resolve conflict blocks in the editor`.

### Task 10: Conflict bar and opening conflicted files

**Depends on:** 7, 8, 9.

**Files:**

- Create: `src/renderer/src/components/git/ConflictBar.tsx`
- Modify: `src/renderer/src/components/EditorPane.tsx`, `src/renderer/src/components/git/ChangeRow.tsx`, `src/renderer/src/workspace/workspace.ts` (+ test), `src/renderer/src/components/git/change-format.ts` (+ test), `src/renderer/src/styles.css`

**Interfaces:**

- Consumes: `ConflictChoices`, `needsWholeFileChoice`, `GitStore.resolveConflict`, `GitStore.stage`, `nextConflict`, `previousConflict`.
- Produces:
  - `WorkspaceSnapshot.conflictCount: number | null` (blocks left in the active file; `null` unless it is in `markers` mode)
  - `Workspace.stepConflict(direction: "next" | "previous"): void`
  - `opensInEditor(change: GitChange, merging: boolean): boolean` in `change-format.ts`: conflicted, merging, editable, and the file exists (code not `DD`)

`ConflictBar` sits between the tabs and `.editor-body`, only while merging and the active tab is a conflicted path. It is `div.conflict-bar`: flex, 8px gap, 4px 10px, `var(--hover)` background, 12px `var(--muted)` text, controls right-aligned, no borders.

- Markers mode with blocks left: "N conflicts left" (singular for 1), previous and next icon buttons titled "Previous conflict (Shift+F8)" / "Next conflict (F8)" (`GitIcon` `arrowUp`/`arrowDown`).
- Markers mode with none left: "No conflict markers left" and `.button` "Mark resolved" (`git.stage([path])`, which flushes first; disabled if `conflictPaths` has the path or busy).
- Whole-file: "Changed on both machines" (or "Deleted on one machine" for `UD`/`DU`, "Renamed on one machine or both" for `AU`/`UA`/`DD`) and `ConflictChoices`. Never a "Mark resolved".

`ChangeRow`: when `opensInEditor`, click opens the file (`openFile(path, "preview")`, double click `"permanent"`), not the diff.

- [ ] **Step 1: Write failing tests:** `change-format.test.ts` `conflicted text files open in the editor while merging` (and not for binary extensions, `DD`, or without a merge); `workspace.test.ts` `counts the conflicts left in the active file and drops to 0 after resolving`, `stepping moves the cursor to the next block`.
- [ ] **Step 2: Run** those files. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Verify** in `npm run dev` with a terminal merge holding a text, a modify/delete and a binary conflict: resolve all three and Finish merge.
- [ ] **Step 6: Commit** `feat: add the conflict bar and open conflicted files in the editor`.

### Task 11: Merge on Pull and Sync

**Depends on:** 6, 7, 8, 9, 10.

**Files:**

- Modify: `src/main/git/repository.ts`, `src/main/git/error-messages.ts` (+ test), `src/main/git/git-service.ts` (+ test), `src/shared/git.ts`, `src/shared/api.ts`, `src/main/ipc.ts`, `src/preload/index.ts`, `src/renderer/src/git/git-store.ts` (+ test), `src/main/git/repository.network.test.ts`
- Test: `src/main/git/repository.merge.test.ts`

**Interfaces:**

- Consumes: `EditorSession.runLocked`, guard helpers.
- Produces:

```ts
export type GitMergeResult =
  | { readonly kind: "done" }
  | { readonly kind: "merging"; readonly message: string | null }
  | { readonly kind: "failed"; readonly message: string };
```

- `GitRepository.fetchUpstream(): Promise<GitActionResult>` (`fetch --prune`, the branch's own remote only, so an unrelated broken remote cannot block Pull)
- `GitRepository.merge(): Promise<GitMergeResult>`; `mapMergeError(stderr: string): string`
- API `gitFetchUpstream`, `gitMerge`. **Remove** `pull`, `sync`, `gitPull`, `gitSync` and the obsolete "Can't fast-forward" rule; `GitNetworkOperation` becomes `"fetch" | "push"`.

`merge()`: refuse when detached, unborn, merging, or without upstream (`This branch has no upstream branch.`). Then the config guard: `config --includes --show-scope --null --get-regexp ^(merge\..*\.driver|merge\.default|branch\..*\.mergeoptions)$`; refuse `merge.*.driver` and `merge.default` from repo-controlled scopes and `branch.*.mergeoptions` from any scope, with `Git setting <key> changes how merges work. Remove it, then try again.` (unreadable config refuses too). Then run:

```
-c merge.conflictStyle=merge -c merge.renames=true -c merge.directoryRenames=conflict
-c rerere.enabled=false merge --no-edit --ff --commit --no-squash --no-autostash --no-log
--no-signoff --no-stat --strategy=ort @{upstream}
```

Exit 0 is `done`. Otherwise, if `MERGE_HEAD` exists it is `merging` (`message: null` when files are unmerged, else the last 3 output lines, for a failed hook). Otherwise `failed`:

| stderr matches (in this order)                              | message                                                                                           |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `untracked working tree files would be overwritten`         | `Untracked files are in the way. Move or commit them, then pull again: <tab-indented file names>` |
| `would be overwritten by merge` (staged and unstaged forms) | `Commit your changes first, then pull again.`                                                     |
| `unrelated histories`                                       | `The remote history is unrelated to this one, so it can't be merged here.`                        |
| identity markers                                            | `IDENTITY_MESSAGE`                                                                                |
| `unmerged files`                                            | `Resolve the conflicted files first.`                                                             |
| `not something we can merge`, `no such ref`                 | `The upstream branch no longer exists on the remote.`                                             |
| anything else                                               | last 3 non-empty lines                                                                            |

`GitStore.pull` and `sync` (under the existing `syncing` guard): `gitFetchUpstream`; re-read status; `runLocked(gitMerge)`, checking inside the task that the store has not been disposed (project switched). `runLocked` returning `null` sets `Save your changes, then pull again.` `sync` skips the merge when `upstream` is null, and calls `gitPush` only after `done` (or the skip). `merging` sets `error` to its message (nothing when `null`; the banner explains). Status, branches and history refresh afterwards.

- [ ] **Step 1: Write failing tests.**
  - `repository.merge.test.ts` (bare remote and two clones):
    - `merges diverged work cleanly with the default message`, `fast-forwards when possible`
    - `conflicts leave a merge in progress`, `a failing pre-merge-commit hook leaves a merge with no conflicts`
    - `refuses over unstaged changes`, `refuses over staged changes`, `refuses over untracked files` (each leaves the local file intact)
    - `explains unrelated histories and a missing identity`
    - `merge.ff=only still merges`, `merge.autoStash does not stash`, `merge.log and merge.stat change nothing`
    - `refuses branch mergeoptions in the repo config`, `refuses global branch mergeoptions` (`vi.stubEnv("GIT_CONFIG_GLOBAL", file)`), `refuses a repo merge driver and merge.default` (nothing merged in all three)
    - `rerere never resolves a conflict silently` (`rerere.enabled=true` with a recorded resolution: markers still present)
    - `diff3 conflictStyle config still writes plain merge markers`
  - `repository.network.test.ts`: port the pull/sync tests to `fetchUpstream` + `merge` (+ `push`); guard tests iterate `fetch`, `fetchUpstream`, `push`.
  - `git-store.test.ts`: `pull fetches before locking and merging`, `sync pushes only after a clean merge`, `sync does not push when the merge conflicts or fails`, `no merge when buffers cannot be saved`, `no merge after the store is disposed`.
- [ ] **Step 2: Run** `npx vitest run src/main/git src/renderer/src/git`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Verify** in `npm run dev` with two clones of a local bare repo: clean Sync needs no interaction; a conflicting Sync shows the banner, resolve, Finish merge, Sync pushes.
- [ ] **Step 6: Commit** `feat: merge on pull and sync`.
