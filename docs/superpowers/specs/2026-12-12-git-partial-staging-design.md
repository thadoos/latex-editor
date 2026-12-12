# Git partial staging - design

Builds on `2026-12-11-git-version-control-design.md` (phase 1) and `2026-12-11-git-phase-2-design.md` (phase 2). Phase 3 is split into three separate designs, in this order: merge conflicts, then partial staging (this one), then stash.

## Intent and why

Let the user commit part of a file's changes, so one file's edits can go into separate commits without leaving the app.

## Goals

- Stage, unstage and discard individual lines from the diff view. The smallest unit is one line.
- Breakpoint-style dots in the gutter left of the line numbers, in diff views only. Not a mode toggle. The normal editor gets nothing new (change bars unchanged).
- Dots only on changed lines. A faint dot appears on hover, click toggles, drag down the gutter or shift-click selects a range.
- Clicking only selects. A "N lines selected" count and action buttons appear in the diff header only when something is selected.
- Unstaged diff: Stage and Discard. Staged diff: Unstage. Commit (history) diffs: no dots.
- Side-by-side view: a dot on every changed line, both sides. Unified view: one dot per removed block, one per added line.

## Non-goals

- Stash, merge conflicts.
- Sub-line, word or sentence staging.
- Keyboard shortcuts for line selection.
- Editing inside the diff view.

## Constraints

- Reuse the existing plumbing: `GitRepository` serialized queue, path validation, `--literal-pathspecs`, `--no-ext-diff --no-textconv`, `GitService`, IPC, `GitStore`.
- Global constraints of phase 1 apply.
- Repo-configured commands: `--no-ext-diff --no-textconv` do not disable clean/smudge filters. Checked with git 2.54: `git diff` on the worktree (also `--no-index`) runs clean filters, `git apply` on the worktree runs clean and smudge, `git apply --cached` and `diff --cached` run neither. Any index write runs the `post-index-change` hook. Existing status, add and restore already run these, so this adds no new class of exposure. Filtered files get no dots (below), and the app must check attributes before running diff or apply on them.

## Approaches considered

1. **Act from the current diff, by block buttons or selection (chosen).** With gutter dots instead of block buttons, because it is cleaner.
2. Checkboxes on every changed line. Busier.
3. A separate list of changes with checkboxes. Simplest, but shows the diff a second way.

## Design

- **Git applies the change (my call).** The main process builds a partial patch from git's own diff of that file and applies it: `git apply --cached` to stage, `--cached -R` to unstage, `-R` on the worktree to discard.
- **Raw bytes (my call).** The patch is never round-tripped through decoded strings, so encoding, BOM and CRLF survive. The `runGit` `input` option must also accept a `Buffer`.
- **Fixed diff and apply format (my call).** User config must not change the patch or its result: set prefixes, context and rename options explicitly (`diff.noprefix`, `diff.mnemonicPrefix`, `diff.relative`), and pass `--whitespace=nowarn` with whitespace ignoring off (`apply.whitespace=fix` silently alters the applied lines). Patch paths are relative to the repo root: when the project is a subfolder, `git apply` silently skips paths that do not match and exits 0.
- **Dottable lines come from git's diff (my call)**, not CodeMirror's chunks, so what is selected is exactly what git applies. Known limit: CodeMirror may align differently, so highlighting can disagree with dots; in unified view or a collapsed region a git-changed line may not be shown at all.
- **Stale requests (my call).** The diff response carries an identity of the diff shown. The action sends it back; if the file or index changed, refuse, refresh and say so.
- **Discard asks for confirmation (my call).**
- **View state (my call).** Selection clears when the diff content changes. Scroll position survives an action (today `DiffView.tsx` destroys and rebuilds the view).
- **Which files (my call).** Modified and new text files. No dots, whole-file actions only, for: binary, too large, deleted, pure rename, conflicted, type change (including symlinks and submodules), and any file whose displayed line numbers cannot be trusted to match git's (lone CR; `filter`, `ident` or `working-tree-encoding` attributes). Plain CRLF conversion (`core.autocrlf`, `eol`) is fine.
- **Patch cases the builder must get right:**
  - Untracked files do not appear in `git diff`; build their patch as a new file (`--no-index` exits 1 on differences).
  - Partially unstaging or discarding a new file must change it, not delete it. Selecting every line behaves like the whole-file action.
  - A missing newline at end of file must stay with the right line, so that no two lines get joined.
  - In a renamed and edited file, unstaging lines keeps the rename. Mode changes are left as they are.

## Existing bugs to fix with this (my call)

- Stage, stage all, unstage, discard, branch switch, pull and sync do not flush unsaved editor buffers (only commit calls `saveAll`). Flush first; if a save conflicts, abort the action with an error. The new line actions do the same.
- Discarding an untracked file leaves its open buffer showing the old text.

## Testing

- Main-process tests with real temporary repos: CRLF, latin1, no newline at end of file, untracked file, stale request, adjacent selections, project in a repo subfolder, hostile diff/apply config.
- Pure selection logic is unit tested.

## Left to the builder

- Dot styling, hover and drag behaviour details, button labels and confirmation layout.
- How the diff identity is computed.
- How a removed-block dot looks when only part of its block is selected (possible after switching from side-by-side).
- What an open buffer does when its untracked file is discarded (close the tab or mark it deleted).
