# Git version control (phase 1) - design

## Intent and why

Add VS Code style source control to the editor so users can see what changed in their LaTeX project, commit it, and browse history. Projects are plain user-owned folders, so we use the project's own git repository rather than a hidden store. The user's real git setup (config, SSH, credential helpers) must keep working.

## Goals (phase 1)

- Detect whether the open project is a git repo; offer "Initialize repository" if not.
- Changes pane: staged and unstaged lists with status letters, stage/unstage per file (and all), discard with confirmation, commit message box, Commit.
- Diff view: click a changed file to see a side-by-side or inline diff in the editor area.
- History: commit list with branch graph, author, date, message. Selecting a commit shows its changed files and per-file diffs. File history from the file tree context menu.
- Status refreshes automatically (watcher, compile, window focus).

## Non-goals (phase 1)

- Push, pull, fetch, remotes, ahead/behind, sync button (phase 2).
- Branch switch/create, gutter change markers (phase 2).
- Merge conflict UI, stash, hunk/line staging (phase 3).
- Bundling git (dugite) as a fallback.
- Preserving history across project moves is irrelevant here (repo lives in the project).

## Anti-goals

- Never prompt interactively or hang on git. Never modify the user's git config. Never create files in the project besides what `git init` creates.
- Never silently lose uncommitted work (discard always confirms).

## Constraints

- Stack: Electron, electron-vite, React 19, TypeScript, CodeMirror 6 (vim mode). Code split into src/main, src/preload, src/renderer.
- Project root and path safety come from `src/main/project/session.ts` (`resolveRealProjectPath`). All git paths must go through the same resolution.
- Watcher (`src/main/project/watcher.ts`) uses recursive `fs.watch` with a 150ms debounce and `ignore.ts`. `.git/` is currently ignored and must stay ignored for file-tree events, except that changes to `.git/HEAD` and `.git/index` should trigger a git status refresh.
- Editor saves go through `session.writeFile` (atomic write, conflict check). Unsaved buffers are not visible to git.

## Approaches considered

1. Hidden git dir outside the project (auto-snapshots). Zero friction, but it is not the user's real git and duplicates what they already have.
2. Project's own git via system `git` binary (chosen). Matches the user's workflow; real credentials and config work.
3. Pure-JS git (isomorphic-git) on the project's repo. No binary dependency, but slow status on large trees, no gc, weaker auth story.
4. Bundled git (dugite). Always available, but larger app and worse credential integration. Possible later fallback.

Chosen: 2, because it is robust and simple and honors the user's environment. Phase 1 scope picked by the user.

## Design (decided)

- **Git binary:** system `git`, detected at startup. If missing, the pane shows an "install git" empty state.
- **Main process module `src/main/git/`:** spawns git in the project root with `-c core.quotepath=off` and machine-readable output (`status --porcelain=v2 -z`, `log` with a custom format, `diff`, `show`). One serialized command queue per project. Non-interactive: `GIT_TERMINAL_PROMPT=0` and no pager; failures return structured errors shown in the UI.
- **IPC:** preload exposes typed git API (status, stage, unstage, discard, commit, init, log, commitFiles, diff, showFile). Renderer never runs git.
- **Refresh triggers:** watcher events (including `.git/HEAD` and `.git/index`), after compile, window focus, and after every git action.
- **UI:** new activity-bar view "Source Control" with the Changes pane; "History" view with the commit graph; diff opens in the editor area using `@codemirror/merge`. Working-tree diffs are read-only in phase 1.
- **Unsaved buffers:** Commit saves all dirty buffers first (or warns if a save conflicts).
- **Commit identity:** uses the user's git config. If `user.name`/`user.email` is unset, show an actionable error rather than inventing an identity.

## Left to the builder

- Exact graph rendering approach for history, pagination size, and file status icon set.
- Inline vs side-by-side default for diffs.
- Binary and very large file handling in diffs (show "binary file changed").
- Test strategy for the git module (temp repos).
