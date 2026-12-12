# Git merge and conflict resolution - design

Builds on `2026-12-11-git-version-control-design.md` (phase 1) and `2026-12-11-git-phase-2-design.md` (phase 2). Part of phase 3, built before partial staging and stash.

## Intent and why

The user works on the same LaTeX project from two machines. When both have new commits, the app should merge instead of stopping at "Can't fast-forward", and let them resolve conflicts in the app.

## Goals

- Pull and Sync merge when they cannot fast-forward. A clean merge needs no interaction.
- Conflicts are resolved in the normal editor, or with a whole-file choice.
- A merge can be finished or aborted in the app, including one started in a terminal.
- No path in the app silently drops either side's changes or commits conflict markers.

## Non-goals

- Merging one local branch into another, rebase (including a rebase in progress), stash.
- Sentence-level re-merge (possible later), three-pane view.

## Constraints

- Reuse the existing plumbing: `GitRepository` serialized queue, path validation, `--literal-pathspecs`, `GitService`, IPC, `GitStore`. Global constraints of phase 1 apply.
- Git stays non-interactive.

## Approaches considered

1. **Highlight conflict blocks in the normal editor (chosen).**
2. Two panes, yours beside an editable result. A second editing surface.
3. Three panes: yours, result, theirs. Clearest, but cramped beside the PDF preview and most to build.

Chosen by the user: 1, and merge support before partial staging and stash.

## Design

### Merging

- Pull and Sync fetch, then merge `@{upstream}`, which fast-forwards when possible. Merge, not rebase (my call): rebase swaps ours and theirs and can conflict once per commit.
- User config must not change the behaviour: pass `--no-edit --ff --commit --no-squash --no-autostash --no-log --no-signoff --no-stat --strategy=ort`, and set `merge.conflictStyle=merge`, `merge.renames=true`, `merge.directoryRenames=conflict` and `rerere.enabled=false` (my call; no silent resolutions) with `-c`. Signature verification and signing stay as configured (my call). Default merge message.
- Before an app merge, extend the config guard to refuse repo-scoped `merge.*.driver` and `merge.default`, and `branch.*.mergeoptions` at any config scope, including global, with a message naming the setting (my call). Flags are not enough: with git 2.54, `mergeoptions = -X ours` silently wins conflicts despite `--strategy=ort`. Hooks and filters behave as for commit today (my call).
- Fetch first, while editing continues. Then flush unsaved buffers (stop on a save conflict), lock all editors read-only, merge, reload open files and unlock (my call).
- No autostash (my call). If git refuses because local changes would be overwritten (two different messages: staged and unstaged), say to commit first. Show clear messages for untracked files in the way, unrelated histories and missing identity.
- Sync pushes only if the merge finished cleanly. A failed hook can leave a merge with no conflicts; it shows as a merge in progress.

### Merge state

- "Merging" means `MERGE_HEAD` exists, however the merge was started. Status carries it, plus each conflict's XY code and the repo-wide unresolved count.
- The watcher must watch the paths from `git rev-parse --git-dir --git-common-dir` and treat `MERGE_HEAD` as relevant. Today it watches only `<root>/.git`, which does not exist for a project in a subfolder and is a file in a linked worktree.
- Conflicts from cherry-pick, stash pop or rebase have no `MERGE_HEAD`: no banner, labels or conflict buttons (my call; in a rebase the sides are swapped). The safety fixes still apply.

### Banner and finishing

- Banner "Merge in progress" replaces the Commit button, with Abort and Finish merge (my call).
- **Finish merge** is enabled when nothing is unresolved. It flushes buffers, refuses if markers remain, and runs `git commit --no-edit --cleanup=strip` (otherwise the `# Conflicts:` list ends up in the message). It works when nothing differs from HEAD, and must skip today's "Nothing staged" and "staged outside this project folder" checks.
- **Abort** asks first, flushes buffers, then saves a backup before changing anything; if the backup fails, abort does not run. It locks editors and reloads open files as a merge does.
  - `git merge --abort` resets everything staged during the merge to HEAD, even in files the merge did not touch; only unstaged edits in untouched files are kept.
  - Plain `git merge --abort` fails ("not uptodate") if a file the merge changed was edited afterwards, so restore those files from the index first. This step must skip unmerged paths ("path is unmerged"), which plain abort handles.
  - Backup (my call): a timestamped folder in the app's user data directory, outside the project and git, mirroring relative paths. It holds the working copy of every tracked file that differs from HEAD (including unresolved ones, as they are), plus the staged version where it differs from the working copy.
  - After aborting, a message offers "Show backup" to reveal the folder; the user restores by copying files back. Backups are not deleted automatically (my call).
- Conflicts outside the project folder cannot be resolved in the app: the banner says to use a terminal or Abort.

### Resolving in the editor

- Clicking a conflicted text file opens it in the editor, not the diff view.
- Each conflict block is highlighted and labelled "This computer" / "Other machine", with buttons Keep this computer, Keep other, Keep both. Differing words are marked (`presentableDiff`). Typing a fix by hand also works. Next and previous conflict. Vim, undo and autosave keep working.
- Only files git reports as conflicted are parsed. Handle diff3 and zdiff3 base sections (terminal merges). The editor buffer is already LF (`text-files.ts`); main-process marker checks read disk bytes and must handle CRLF.
- When no markers remain, the file offers **Mark resolved** (flush, then stage).

### Whole-file conflicts

- For modify/delete, rename, binary and other conflicts that have no usable markers: Keep this computer's, Keep the other, or Delete, as applicable. No Mark resolved on absence of markers alone: a conflicted binary holds this computer's version and has none.
- Decide from the XY code, binary content and the `merge` attribute. A rename/rename shows as three entries (`DD`, `AU`, `UA`), each resolved on its own.
- Text files the editor cannot open get the same choices (my call); hand merging them needs an external editor.

### Compiling

- Auto-compile is paused while files are unresolved, including compile on open; manual compile still works (my call).

## Safety fixes

Needed even for terminal merges.

- During a merge disable Unstage all, **all single-file unstage** (unstaging a cleanly merged file silently drops the other side's change from the merge commit), Discard all, Sync, Pull, branch switch and create. Enforce in the main process too.
- Unstage and discard are unavailable on conflicted files.
- Stage, Stage all and commit refuse leftover conflict markers (`<<<<<<<`, `|||||||`, `>>>>>>>` lines; `=======` alone does not count). Check conflicted files when staging, and at commit also the resolved ones (`git ls-files --resolve-undo`).
- Stage and Mark resolved flush buffers first.
- The disk-changed banner's "Keep my version" (`workspace.keepMine`) must, during a merge or after a merge or abort changed the file, save the on-disk version to the same backup folder before overwriting, so neither side is lost (my call; this covers merges run in a terminal).
- Conflict status keeps git's XY code.
- The conflict diff no longer shows the whole file as added (there is no stage 0; compare against stage 2).

## Testing

- Main-process tests with temporary repos and a local bare remote: clean merge; each XY kind, including rename and binary; CRLF; hostile config (`mergeoptions`, merge driver, `merge.ff=only`, `merge.autoStash`); dirty and staged refusals; finish with no diff; abort after editing a merged file; marker refusal; project in a subfolder with changes outside it; linked worktree watcher; backup contents, including a staged change in an untouched file; abort not running when the backup fails; `rerere.enabled`; global `mergeoptions`.
- Tests that editors are locked during a merge and that Keep my version backs up first.
- Unit tests for the conflict block parser and each resolve button.

## Left to the builder

- Highlight styling, button placement, keys for next and previous conflict.
- Whether the XY code extends `GitChange` or is a separate list.
- How the editor learns that a file is conflicted.
- Non-default `conflict-marker-size`.
