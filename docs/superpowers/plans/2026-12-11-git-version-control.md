# Git Version Control (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** VS Code style source control in the editor: changes pane (stage, unstage, discard, commit), diff tabs, and commit history with a branch graph, on the project's own git repo.

**Architecture:** A main-process `src/main/git/` module wraps the system `git` binary (serialized queue per project, non-interactive, machine-readable output) and is exposed over typed IPC. A renderer `GitStore` (same subscribe/getSnapshot pattern as `Workspace`) feeds a new "Source Control" sidebar view with Changes and History sections. Diffs open as virtual tabs in the editor area, rendered with `@codemirror/merge`.

**Tech Stack:** Electron, electron-vite, React 19, TypeScript (strict), CodeMirror 6, vitest, system `git`.

**Spec:** `docs/superpowers/specs/2026-12-11-git-version-control-design.md`

## Global Constraints

- Code contains NO comments (custom ESLint rule `local/no-comments`); `noInlineConfig: true`, so no eslint-disable.
- `npm run check` (typecheck, lint with `--max-warnings 0`, prettier `printWidth: 100`, tests) must pass after every task.
- Style: double quotes, semicolons, trailing commas, `readonly` interface fields, `#private` class fields, `import type`, `node:` prefixes, relative imports (no aliases).
- tsconfig: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`.
- IPC: channel in `IpcChannel` and `LatexAppApi` in `src/shared/api.ts`, handler via `handle(...)` in `src/main/ipc.ts` with `require*` validation, method in `src/preload/index.ts`.
- Git runs with `GIT_TERMINAL_PROMPT=0`, `--no-pager`, `-c core.quotepath=off`, `LC_ALL=C`; read commands also `GIT_OPTIONAL_LOCKS=0`. Never modifies user git config.
- `.git` stays in `IGNORED_NAMES` for the file tree and project watcher.
- Dependencies are pinned exactly (`npm install --save-exact -D`).
- New UI uses existing tokens (`--hairline`, `--hover`, `--accent`, `--radius`, `--control`, `--muted`...) and has `.app[data-interface="flat"]` overrides where cards/shadows are used.
- Stay on `main`; commit per task with conventional prefixes, short messages, no co-author.

## Review Focus

- Repo with no commits (unborn HEAD): status, unstage (`rm --cached`), and an empty log must work. Pinned in Task 3.
- Paths with spaces, unicode, leading `-`, or newlines: always `-z` parsing and a `--` separator. Pinned in Tasks 2 and 3.
- Project folder nested inside a larger git repo: only changes under the project show, paths are project-relative. Pinned in Task 3.
- Missing `user.name`/`user.email`: commit returns an actionable message, never hangs or invents an identity. Pinned in Task 3.
- Binary or very large file in a diff: shows a placeholder, never garbled text. Pinned in Task 3.
- Dirty editor buffers at commit time are saved first; a save conflict aborts the commit with a message. Pinned in Task 6.

---

### Task 1: Shared git types and diff-tab keys

**Files:**

- Create: `src/shared/git.ts`, `src/shared/git.test.ts`

**Interfaces:**

- Produces (all exported from `src/shared/git.ts`):
  - `type GitChangeKind = "modified" | "added" | "deleted" | "renamed" | "untracked" | "conflicted" | "typechange"`
  - `interface GitChange { readonly path: string; readonly originalPath: string | null; readonly kind: GitChangeKind }`
  - `interface GitRepoStatus { readonly branch: string | null; readonly hasCommits: boolean; readonly staged: readonly GitChange[]; readonly unstaged: readonly GitChange[] }`
  - `type GitState = { readonly kind: "git-missing" } | { readonly kind: "no-repo" } | { readonly kind: "repo"; readonly status: GitRepoStatus }`
  - `interface GitCommit { readonly hash: string; readonly shortHash: string; readonly parents: readonly string[]; readonly authorName: string; readonly date: number; readonly subject: string; readonly refs: readonly string[] }` (`date` in unix seconds)
  - `interface GitCommitFile { readonly path: string; readonly originalPath: string | null; readonly kind: GitChangeKind }`
  - `type GitDiffTarget = { kind: "working"; path; originalPath: string | null; staged: boolean } | { kind: "commit"; hash; path; originalPath: string | null }` (readonly fields)
  - `interface GitDiffSides { readonly original: string; readonly modified: string; readonly binary: boolean; readonly tooLarge: boolean }`
  - `type GitActionResult = { readonly ok: true } | { readonly ok: false; readonly message: string }`
  - `encodeDiffKey(target: GitDiffTarget): string`, `decodeDiffKey(key: string): GitDiffTarget | null`, `isDiffKey(key: string): boolean` (keys start with `git-diff:`)

- [ ] **Step 1: Write failing tests** in `git.test.ts`: round trip `decodeDiffKey(encodeDiffKey(t))` equals `t` for working-staged, working-unstaged and commit targets with a path containing spaces, unicode and `:`; `decodeDiffKey("src/a.tex")` is `null`; `isDiffKey("git-diff:x")` true, `isDiffKey("main.tex")` false.
- [ ] **Step 2: Run** `npx vitest run src/shared/git.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** the types and helpers; encode as `git-diff:` + `encodeURIComponent(JSON.stringify(target))`, decode with validation of shape (return `null` on any malformed input).
- [ ] **Step 4: Run** the test again. Expected: PASS.
- [ ] **Step 5: Commit** `feat: add shared git types`.

### Task 2: Git process runner and output parsers

**Files:**

- Create: `src/main/git/run-git.ts`, `src/main/git/parse.ts`, `src/main/git/parse.test.ts`

**Interfaces:**

- Consumes: types from Task 1.
- Produces:
  - `runGit(options: { cwd: string; args: readonly string[]; input?: string; readOnly?: boolean; timeoutMs?: number }): Promise<{ exitCode: number | null; stdout: Buffer; stderr: string }>`. Spawns `git` with `shell: false`, the Global Constraints env and prepended args; rejects with an error whose `code === "ENOENT"` when git is missing; kills on timeout (default 60000).
  - `parseStatusV2(output: string, prefix: string): { branch: string | null; hasCommits: boolean; staged: GitChange[]; unstaged: GitChange[] }` for `git status --porcelain=v2 --branch -z --untracked-files=all` output; paths not under `prefix` (repo-root-relative prefix such as `"paper/"`, `""` for none) are dropped and the prefix is stripped.
  - `parseLog(output: string): GitCommit[]` for the format `%H%x1f%P%x1f%an%x1f%at%x1f%D%x1f%s%x1e`.
  - `parseNameStatus(output: string, prefix: string): GitCommitFile[]` for `diff-tree --name-status -z -r -M` output.

- [ ] **Step 1: Write failing parser tests** with literal `\0`-delimited fixtures: an ordinary modified-unstaged entry (`1 .M ...`), staged-added (`1 A. ...`), both-sides (`1 MM ...`) appearing in both lists, rename (`2 R. ... new\0old`) with `originalPath`, untracked (`? path`), unmerged (`u ...`) as `conflicted`, `branch.head (detached)` giving `branch: null`, `branch.oid (initial)` giving `hasCommits: false`, a path with spaces and unicode and one starting with `-`, and prefix stripping with out-of-prefix entries dropped. For `parseLog`: a root commit (empty parents), a merge (two parents), `HEAD -> main, tag: v1, origin/main` split into `refs`. For `parseNameStatus`: `M`, `A`, `D` and `R100\0old\0new`.
- [ ] **Step 2: Run** `npx vitest run src/main/git/parse.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `parse.ts` and `run-git.ts` per the signatures. Follow the spawn pattern of `src/main/compile/run-process.ts` but keep stdout and stderr separate and stdout as `Buffer`.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat: add git runner and parsers`.

### Task 3: GitRepository (all git operations)

**Files:**

- Create: `src/main/git/repository.ts`, `src/main/git/repository.test.ts`

**Interfaces:**

- Consumes: `runGit`, parsers, Task 1 types, `makeProject` from `src/main/test-support.ts` for temp dirs (tests create real repos with `git init` and set local `user.name`/`user.email` via `git config` inside the temp repo only).
- Produces `class GitRepository` with `static async open(root: string): Promise<GitRepository>` and instance methods, all serialized through one internal promise queue:
  - `state(): Promise<GitState>` (`git-missing` on ENOENT; `no-repo` when `rev-parse --show-toplevel` fails; computes `prefix` via `rev-parse --show-prefix`)
  - `init(): Promise<GitActionResult>`
  - `stage(paths: readonly string[])`, `stageAll()`, `unstage(paths)`, `unstageAll()`, `discard(paths)`: each `Promise<GitActionResult>`. Unstage uses `restore --staged --` when HEAD exists, else `rm --cached -r --`. Discard restores tracked files (`restore --worktree --`) and deletes untracked ones (`clean -f --`). Every path list is passed after `--`.
  - `commit(message: string): Promise<GitActionResult>`: rejects an empty/whitespace message with a message; on failure whose stderr contains "Please tell me who you are" or "unable to auto-detect email" returns `message` telling the user to set `user.name` and `user.email` with the exact `git config --global` commands; nothing staged returns "Nothing staged to commit".
  - `log(request: { skip: number; limit: number; path: string | null }): Promise<GitCommit[]>` (uses `--all --topo-order`, `-- <path>` when set, empty array when no commits)
  - `commitFiles(hash: string): Promise<GitCommitFile[]>` (root commit handled with `--root`)
  - `diffSides(target: GitDiffTarget): Promise<GitDiffSides>`: working-staged is HEAD (or empty if unborn) vs index; working-unstaged is index (empty for untracked) vs working file; commit is first parent (empty for root) vs commit. Uses `originalPath ?? path` for the original side. Content is `binary: true` with empty strings when a NUL byte is present, `tooLarge: true` with empty strings above 2 MB.

- [ ] **Step 1: Write failing tests** (real temp repos). Names: `state is no-repo outside a repository`; `init creates a repo and state becomes repo with branch`; `unborn repo: stage then unstage a new file works and log is empty`; `stage and unstage a modified file moves it between lists`; `a file modified after staging appears in both lists`; `discard restores a tracked file and deletes an untracked one`; `commit with identity succeeds and appears in log with parents`; `commit without identity returns actionable message` (run with `HOME` and `GIT_CONFIG_GLOBAL` pointed at an empty temp dir and `GIT_CONFIG_NOSYSTEM=1` so no identity exists); `commit with empty message is rejected`; `paths with spaces, unicode and a leading dash can be staged`; `nested project: only changes under the project folder are listed with project-relative paths`; `diffSides covers working staged, working unstaged, commit and root commit`; `binary file diff is flagged binary`; `commitFiles lists a root commit's files`; `log filters by path`.
- [ ] **Step 2: Run** `npx vitest run src/main/git/repository.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `repository.ts` per the interface. To run commands with an empty global config in tests, `runGit` must forward the caller's env (it already inherits `process.env`).
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Run** `npm run check`. Expected: all green.
- [ ] **Step 6: Commit** `feat: add git repository operations`.

### Task 4: GitService, change watching, IPC and preload

**Files:**

- Create: `src/main/git/git-watcher.ts`, `src/main/git/git-service.ts`, `src/main/git/git-service.test.ts`
- Modify: `src/shared/api.ts` (channels and `LatexAppApi`), `src/main/ipc.ts` (handlers, wiring near lines 139-152), `src/preload/index.ts`

**Interfaces:**

- Consumes: `GitRepository` (Task 3).
- Produces:
  - `watchGitMetadata(root: string, onChange: () => void, debounceMs?: number): { close(): void }`: `fs.watch` on `<root>/.git` recursive, reacting only to `HEAD`, `index` and anything under `refs/` (ignoring `*.lock`), debounced (default 150ms); no-ops safely if `.git` is absent.
  - `class GitService` with `constructor(repository: GitRepository, notify: () => void)`, `refresh(): void` (debounced notify), `close(): void`, and pass-through methods mirroring Task 3. Every mutating method calls `refresh()` after it settles.
  - `LatexAppApi` additions: `gitState(): Promise<GitState>`, `gitInit(): Promise<GitActionResult>`, `gitStage(paths: readonly string[])`, `gitUnstage(paths)`, `gitDiscard(paths)`, `gitStageAll()`, `gitUnstageAll()`, `gitCommit(message: string)` (all `Promise<GitActionResult>`), `gitLog(request): Promise<readonly GitCommit[]>`, `gitCommitFiles(hash: string): Promise<readonly GitCommitFile[]>`, `gitDiffSides(target: GitDiffTarget): Promise<GitDiffSides>`, `onGitChanged(listener: () => void): Unsubscribe`. Channels follow the existing naming (`"git:state"` etc.), plus broadcast channel `"git:changed"`.
  - A `GitService` is created with each project session and closed with it. The existing session callbacks `treeChanged`, `fileChanged` and `sourcesChanged`, and compile completion, also call `gitService.refresh()`.

- [ ] **Step 1: Write failing tests** in `git-service.test.ts`: `notify fires once after a burst of refresh calls`; `a mutating call triggers notify`; `watchGitMetadata fires when .git/index changes and not for objects or lock files` (temp repo, write files, await debounce).
- [ ] **Step 2: Run** `npx vitest run src/main/git`. Expected: FAIL for the new tests.
- [ ] **Step 3: Implement** the watcher, service, shared API additions, handlers (validate arguments with `requireString`, `requireStringArray`-style helpers, adding a `requireStringArray` to the helpers if absent; validate `GitDiffTarget` and the log request shape) and preload methods.
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Commit** `feat: expose git over ipc`.

### Task 5: Renderer GitStore and graph layout

**Files:**

- Create: `src/renderer/src/git/git-store.ts`, `src/renderer/src/git/git-store.test.ts`, `src/renderer/src/git/graph.ts`, `src/renderer/src/git/graph.test.ts`, `src/renderer/src/git/git-context.ts`

**Interfaces:**

- Consumes: `LatexAppApi` git methods (injected as `api: Pick<LatexAppApi, ...>` as `Workspace` does), Task 1 types.
- Produces:
  - `class GitStore` with `subscribe(listener): () => void`, `getSnapshot(): GitStoreSnapshot` and `GitStoreSnapshot = { state: GitState | null; busy: boolean; error: string | null; commits: readonly GitCommit[]; hasMoreCommits: boolean; historyPath: string | null; selectedCommit: string | null; commitFiles: readonly GitCommitFile[] }`.
  - Methods: `refresh(): Promise<void>`, `stage(paths)`, `unstage(paths)`, `discard(paths)`, `stageAll()`, `unstageAll()`, `commit(message): Promise<boolean>`, `init()`, `loadHistory(reset: boolean)` (page size 100), `showFileHistory(path: string | null)`, `selectCommit(hash: string | null)`, `dismissError()`. Action methods set `error` from an `ok: false` result and refresh afterwards. Calls `onGitChanged` to refresh; `dispose()` unsubscribes.
  - `useGit()` and `useGitSnapshot()` hooks in `git-context.ts` mirroring `workspace-context.ts`.
  - `layoutGraph(commits: readonly GitCommit[]): readonly GraphRow[]` with `GraphRow = { hash: string; lane: number; lanes: number; incoming: readonly number[]; outgoing: readonly { from: number; to: number }[] }`, where `lane` is the commit's column, `incoming` lists lanes continuing from above, and `outgoing` connects this row to the next row's lanes.

- [ ] **Step 1: Write failing tests.** `graph.test.ts`: a linear history stays on lane 0; a branch and merge uses lane 1 for the side branch and returns to lane 0 at the merge; two branch tips with no common child in the loaded page occupy separate lanes; a commit whose parent is outside the loaded page does not crash. `git-store.test.ts` with a fake api: refresh sets `state`; a failing `commit` sets `error` and returns `false`; `stage` calls the api then refreshes; `loadHistory(true)` replaces and `loadHistory(false)` appends; an `onGitChanged` callback triggers a refresh.
- [ ] **Step 2: Run** `npx vitest run src/renderer/src/git`. Expected: FAIL.
- [ ] **Step 3: Implement** the files per the signatures.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat: add git store and graph layout`.

### Task 6: Workspace support for diff tabs and save-all

**Files:**

- Modify: `src/renderer/src/workspace/workspace.ts` (plus its tests), `src/renderer/src/workspace/workspace.test.ts`, `src/renderer/src/components/EditorPane.tsx` (tab label only here; the diff body arrives in Task 9)

**Interfaces:**

- Consumes: `isDiffKey`, `decodeDiffKey` (Task 1).
- Produces on `Workspace`:
  - `openDiff(target: GitDiffTarget): void`: opens or activates a tab whose path is `encodeDiffKey(target)` without reading any file; reuses the existing preview-tab behavior for single click and pins on double click, exactly as file tabs do.
  - `saveAll(): Promise<boolean>`: flushes pending autosaves via the existing saver without requesting a compile; resolves `false` if any file ends in conflict.
  - Diff keys are excluded from persisted `ProjectLayout.openPaths` and from external-change detection, and the tab label for a diff key is `<basename> (diff)` (a `diffTabLabel(key: string): string` helper exported from `src/renderer/src/workspace/tab-labels.ts`).

- [ ] **Step 1: Write failing tests:** `openDiff adds a tab without calling readFile`; `openDiff twice for the same target does not duplicate the tab`; `diff keys are not written to saved layout`; `saveAll flushes dirty buffers and returns false on conflict`; `diffTabLabel shows basename with (diff)`.
- [ ] **Step 2: Run** `npx vitest run src/renderer/src/workspace`. Expected: FAIL.
- [ ] **Step 3: Implement** by branching `#open`/layout persistence/tab rendering on `isDiffKey`; follow how PDF tabs bypass the editor in `EditorPane.tsx:104-174`.
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Commit** `feat: add diff tabs to workspace`.

### Task 7: Source Control sidebar view (Changes)

**Files:**

- Create: `src/renderer/src/components/git/SourceControlView.tsx`, `ChangeRow.tsx`, `CommitBox.tsx`, `GitIcons.tsx`, `GitEmptyState.tsx`
- Modify: `src/renderer/src/components/Sidebar.tsx` (add `"git"` to `VIEWS` at line 15 and the conditional at 198-202), `src/renderer/src/App.tsx` (create and provide `GitStore`, dispose on project close; refresh on window focus), `src/renderer/src/styles.css`

**Interfaces:**

- Consumes: `useGit`/`useGitSnapshot` (Task 5), `Workspace.openDiff` and `saveAll` (Task 6).
- Produces: `<SourceControlView />` (no props, reads contexts). Behavior:
  - Empty states: `git-missing` shows "Git is not installed" with a short hint; `no-repo` shows an "Initialize repository" primary button.
  - Header: branch name with a branch icon, a refresh icon button, and a segmented `Changes | History` switch (History body arrives in Task 8).
  - Sections "Staged Changes" and "Changes" with counts, collapsible, each with bulk action icon buttons (stage all, unstage all, discard all unstaged with confirm). Rows (`ChangeRow`) are 28px like `.tree__row`: file icon, basename, dimmed directory, status letter badge colored (M warning, A success, D danger, R/U accent/muted), hover reveals icon buttons (open file, discard, stage/unstage). Click opens the diff via `workspace.openDiff`; double click pins; untracked files open the diff against empty.
  - `CommitBox`: autosizing textarea ("Message (Cmd+Enter to commit)"), primary Commit button disabled when nothing staged or message empty. Commit calls `workspace.saveAll()` first; if it returns `false`, show "Resolve save conflicts before committing" and do not commit. On success the box clears.
  - Discard asks for confirmation using a small inline confirm in the row (the app has no generic confirm dialog; reuse `Dialog` for bulk discard).
  - Errors from the store show in an `.error-banner` inside the view with a dismiss button.
  - Styling matches `.tree__row`, `.button`, `.menu` conventions and includes `.app[data-interface="flat"]` overrides for any shadowed surface.

- [ ] **Step 1: Write failing tests** for pure helpers extracted to `src/renderer/src/components/git/change-format.ts`: `splitPath("a/b/c.tex")` returns basename `c.tex` and dir `a/b`; `statusLetter(kind)` returns M, A, D, R, U, C, T; `canCommit({stagedCount, message})`.
- [ ] **Step 2: Run** `npx vitest run src/renderer/src/components/git`. Expected: FAIL.
- [ ] **Step 3: Implement** helpers, components, sidebar wiring, GitStore provider and styles.
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Manual check** in the running app (`npm run dev`): open a project, initialize, stage, commit; confirm light, dark, cards and flat looks. Fix visual issues.
- [ ] **Step 6: Commit** `feat: add source control view`.

### Task 8: History view with graph and file history

**Files:**

- Create: `src/renderer/src/components/git/HistoryView.tsx`, `CommitRow.tsx`, `GraphCell.tsx`, `CommitDetail.tsx`, `src/renderer/src/components/git/relative-time.ts`, `relative-time.test.ts`
- Modify: `SourceControlView.tsx` (render History when the segment is active), `src/main/ipc.ts` file tree context menu (~lines 206-214, add "Show File History"), the corresponding shared/preload/renderer action path for that menu item, `styles.css`

**Interfaces:**

- Consumes: `layoutGraph`, `GitStore.loadHistory/selectCommit/showFileHistory` (Task 5).
- Produces:
  - `formatRelativeTime(unixSeconds: number, nowMs: number): string` ("just now", "5m ago", "3h ago", "2d ago", then a short date like "Dec 11").
  - `HistoryView`: virtualization is not required; infinite "Load more" button after 100 commits. Rows show an SVG graph cell (lane colors cycling through accent-derived hues from tokens, 18px per lane, round commit dot, curved connectors), subject, ref chips (branch, tag, HEAD) and author with relative time on a second line. Selecting a commit expands `CommitDetail` showing full hash, author, date and the changed file list; clicking a file calls `workspace.openDiff({kind: "commit", ...})`. A filter chip "History: <path>" with a clear button appears in file-history mode.
  - Context menu action on a file tree item opens the Source Control view in History mode filtered by that path.

- [ ] **Step 1: Write failing test** `relative-time.test.ts` with fixed `nowMs` covering each bucket boundary.
- [ ] **Step 2: Run** the test. Expected: FAIL.
- [ ] **Step 3: Implement** helper, components, menu action and styles (flat overrides included).
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Manual check** with a repo containing a branch and merge (create one in a temp folder): graph lines align across rows in both interface styles. Fix visual issues.
- [ ] **Step 6: Commit** `feat: add git history view`.

### Task 9: Diff view

**Files:**

- Create: `src/renderer/src/components/git/DiffView.tsx`, `src/renderer/src/editor/diff-theme.ts`
- Modify: `package.json`/lockfile (add `@codemirror/merge`, pinned), `EditorPane.tsx` (render `DiffView` for the active diff tab beside `PdfFileView`, hidden when inactive), `styles.css`

**Interfaces:**

- Consumes: `decodeDiffKey`, `LatexAppApi.gitDiffSides` (Tasks 1 and 4), the app's existing CodeMirror theme/extension setup for syntax and colors.
- Produces: `<DiffView targetKey={string} />`: loads `GitDiffSides`, renders `@codemirror/merge` `MergeView` read-only with a toolbar toggle between side-by-side and unified (default side-by-side, remembered in component state), line numbers, syntax highlighting reusing the LaTeX language extension, and diff colors derived from `--success`/`--danger` tokens at low alpha so they work in light and dark. Placeholders: "Binary file not shown" and "File too large to diff". Reloads when `onGitChanged` fires and the target is a working-tree target. Header strip shows the path and the kind (Staged / Working tree / commit short hash).

- [ ] **Step 1: Install** `npm install --save-exact -D @codemirror/merge` and confirm it resolves with the pinned `@codemirror/view`/`state` versions without duplicates (`npm ls @codemirror/state`).
- [ ] **Step 2: Write failing test** for a pure helper in `src/renderer/src/components/git/diff-header.ts`: `diffHeader(target: GitDiffTarget): { path: string; label: string }` returns `Staged`, `Working tree`, or the 7 char hash.
- [ ] **Step 3: Run** the test. Expected: FAIL, then implement helper, `diff-theme.ts`, `DiffView` and `EditorPane` wiring.
- [ ] **Step 4: Run** `npm run check`. Expected: green.
- [ ] **Step 5: Manual check:** open a working diff and a commit diff, toggle modes, check dark and flat looks, binary placeholder, and that the editor and PDF tabs still work. Fix visual issues.
- [ ] **Step 6: Commit** `feat: add diff view`.

### Task 10: Command, shortcut and final verification

**Files:**

- Modify: `src/shared/api.ts` (`MenuCommand`), `src/shared/commands.ts`, `src/main/menu.ts`, `src/renderer/src/commands/actions.ts`, `src/renderer/src/components/Sidebar.tsx` (accept a requested view)

**Interfaces:**

- Produces: menu command `show-source-control` ("Source Control", View menu, `CmdOrCtrl+Shift+G`) that expands the sidebar if collapsed and switches to the Source Control view. It appears in the command palette via the existing definitions.

- [ ] **Step 1: Write failing test** extending the existing commands tests (or a new `commands.test.ts`) asserting `show-source-control` exists in `commandDefinitions("darwin")` with the accelerator.
- [ ] **Step 2: Run** `npx vitest run src/shared`. Expected: FAIL, then implement across the listed files.
- [ ] **Step 3: Run** `npm run check`. Expected: green.
- [ ] **Step 4: End-to-end manual pass** against the spec's goals: not-a-repo init, status refresh on edit/save/external change/focus, stage/unstage/discard, commit with unsaved buffer, missing-identity message, history graph, file history, diff tabs, light/dark, cards/flat. Fix defects found.
- [ ] **Step 5: Commit** `feat: add source control command`.
