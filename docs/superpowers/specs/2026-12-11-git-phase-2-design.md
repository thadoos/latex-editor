# Git version control, phase 2 (sync, branches, remotes, gutter markers) - design

Builds on `2026-12-11-git-version-control-design.md` (phase 1, shipped). Work happens on branch `feat/git-phase-2`.

## Intent and why

Phase 1 covers local work: changes, commits, history. Phase 2 lets users share that work and organize it: sync with a remote, switch and create branches, manage remotes, and see line changes in the editor. The target workflow is GitHub-style or Overleaf-style collaboration on a LaTeX project, where credentials are already configured on the user's machine.

## Goals

- **Sync:** the Source Control header shows the branch, ahead/behind counts and a Sync button. Sync runs `pull --ff-only`, then `push`. A menu offers Fetch, Pull and Push separately.
- **Branches:** a branch picker popover lists local and remote branches with a filter box, switches branch, and creates a branch from the current HEAD.
- **Remotes:** list remotes and add one (name and URL) from the same popover.
- **Gutter markers:** the editor shows added, modified and deleted line markers against HEAD for the open file.

## Non-goals

- Authentication. Git stays non-interactive; the app never prompts for or stores credentials.
- Auto-fetch or background polling (possible later as a setting).
- Merge or rebase UI, conflict resolution, stash, hunk staging (phase 3).
- Force push, branch delete or rename, remote edit or remove, tags.
- A global status bar (the app has none); the controls live in the Source Control view.

## Anti-goals

- Never hang waiting for input. Never force push. Never run a transport that executes commands (`ext::`, `fd::`). Never change git config except what `remote add` and `push -u` do by design.
- Never let a failed network operation leave the UI stuck in a busy state.

## Constraints

- Reuse phase 1 plumbing: `GitRepository` (`src/main/git/repository.ts`) with its serialized queue, `runGit`, `GitService`, IPC pattern in `src/main/ipc.ts`, `src/shared/api.ts`, `GitStore`.
- Global constraints of phase 1 apply: no code comments, strict TS, `npm run check` green, exact-pinned deps, flat-mode overrides, existing design tokens.
- Network commands run with `GIT_TERMINAL_PROMPT=0`, no pager, a 120 s timeout (kill on timeout), and `-c protocol.ext.allow=never` plus `GIT_ALLOW_PROTOCOL=file:git:http:https:ssh`.
- User-supplied names and URLs are validated before reaching git: branch names via `git check-ref-format --branch`; remote names matching `^[A-Za-z0-9._-]+$` and not starting with `-`; URLs not starting with `-`, not containing whitespace or NUL, and not using `ext::` or `fd::`.

## Approaches considered

1. **One Sync button plus a menu (chosen).** Familiar VS Code model; non-fast-forward cases stop with a clear message.
2. Separate Fetch/Pull/Push buttons only. Simpler, more clicks.
3. Option 1 plus background auto-fetch. More polish, needs timers and offline handling; deferred.

Chosen by the user: 1, with auth explicitly out of scope.

## Design (decided)

- **Status model:** `GitRepoStatus` gains `upstream: string | null`, `ahead: number`, `behind: number`, parsed from `status --porcelain=v2 --branch` (`# branch.upstream`, `# branch.ab`).
- **GitRepository additions:** `fetch()`, `pull()` (`pull --ff-only`), `push()` (when no upstream, `push -u <remote> <branch>` using `origin` if present else the only remote; with no remote return a message "No remote configured"), `sync()` (pull then push; stops at the first failure), `branches(): Promise<GitBranches>` (`{ current: string | null; local: string[]; remote: string[] }`), `switchBranch(name)` (`git switch`, which tracks a unique remote branch automatically), `createBranch(name)` (`git switch -c`), `remotes(): Promise<GitRemote[]>` (`{ name, url }`), `addRemote(name, url)`. All return `GitActionResult` except the listings.
- **Error mapping:** known failure text is mapped to actionable messages: authentication ("Authentication failed. Set up a credential helper or SSH key in a terminal, then try again."), non-fast-forward pull ("Can't fast-forward. Pull in a terminal to merge or rebase."), rejected push ("Push rejected: the remote has new commits. Pull first."), no upstream or remote, unreachable host, timeout. Unrecognized errors show git's stderr (trimmed to the last lines).
- **Dirty tree on switch:** git's own refusal message is shown; no stashing.
- **IPC and store:** new channels and `LatexAppApi` methods for each operation plus `gitBranches`, `gitRemotes`, `gitLineChanges`. `GitStore` gains `branches`, `remotes`, a `syncing: "fetch" | "pull" | "push" | "sync" | null` state, and actions; network actions set `syncing`, clear it in `finally`, and refresh status.
- **UI:** Source Control header becomes: branch picker button (branch icon, name, chevron), Sync button (counts such as `2↓ 1↑`, spinner while running), overflow menu (Fetch, Pull, Push). The branch popover has a filter input, Local and Remote sections, "Create branch from HEAD...", and a Remotes section listing remotes with "Add remote...". Disabled with a tooltip when no remote exists or an operation is running. Styled with existing `.menu`/popover tokens and flat overrides.
- **Gutter markers:** `GitRepository.lineChanges(path): Promise<GitLineChange[]>` from `git diff -U0 --no-ext-diff --no-textconv HEAD -- <path>`, parsing hunks into `{ kind: "added" | "modified" | "deleted"; startLine; endLine }` (deleted markers sit on the following line); an untracked file reports all lines added; no HEAD (unborn) reports all lines added for tracked-in-index or untracked files. The renderer adds a CodeMirror gutter extension with a state effect; `Workspace` refreshes it on file open, after save, and on `onGitChanged`. Colors use the muted success/danger/accent tokens from phase 1.

## Left to the builder

- Popover keyboard navigation details and exact layout.
- Marker shapes (bar vs triangle) and widths.
- Whether `lineChanges` results are cached per file between refreshes.
- Test approach for network operations: use local bare repos as remotes (no network).
