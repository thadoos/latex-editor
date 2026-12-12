# Folder trust for git

## Intent

Opening a project must not run code that the project supplies. A folder's `.git` can run commands through filters, hooks, config-based hooks, `gpg.program`, `core.alternateRefsCommand` and more (12 paths reproduced with Git 2.54). So git does not run in a folder until the user trusts it.

Non-goals: restricting what a trusted repo can do, gating editing or compiling (latexmk already runs with `-norc`), a UI to revoke trust.

## Approaches

- **Trust every new folder (chosen).** One gate, no list of dangerous settings, covers future git features. Costs one click per existing folder.
- **Ask only for risky repos.** Fewer prompts, but any gap in the safe list runs code silently.
- **Neutralise hooks and filters.** Not viable: config-based hooks ran despite `core.hooksPath=/dev/null`, and it breaks git-lfs and pre-commit.

## Design

**Gate (main process).** For an untrusted folder no `GitHandle` is created, so nothing can spawn git: no status, no watcher, no `info/exclude` write. Every git IPC call other than state, init and trust rejects.

**State.** `GitState` gains `untrusted`. Source Control shows "Source control is off" with the hint "This folder's git settings can run programs on your computer. Trust it only if you know where it came from." and a **Trust this folder** button.

**No repository.** If there is no `.git` in the folder, above it or anywhere below it (checked on disk, without git), the panel shows today's "No repository yet". **Initialize repository** then trusts the folder and runs `git init`. A nested `.git` counts, because git reads it once the outer repo tracks that folder.

**Storage.** `trustedFolders` in the app's `settings.json`: real paths, not capped, not writable from the renderer. Trust covers that exact folder only. The trust call takes no path; it applies to the open project.

**New Project.** Trusted automatically only if the chosen folder was empty (ignoring `.DS_Store`), since the dialog also accepts existing folders.

**Existing projects.** Recent projects are not grandfathered; each asks once.

**Kept as is.** The lazy-fetch fix and the current blocking of custom commands for network and merge stay, also for trusted folders.

**Limits.** Trust follows the path, so replacing the contents of a trusted folder keeps it trusted. Trusting a folder inside a parent repo lets git use that repo's settings.

## Tests

Hostile fixtures (filter, hooks, config-based hook) opened untrusted run nothing through open, state, init-refusal and commit; the same folder works normally once trusted; New Project trusts only empty folders; the panel state and trust action are covered in the store tests.
