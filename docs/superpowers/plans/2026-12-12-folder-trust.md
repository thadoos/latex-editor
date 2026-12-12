# Folder Trust Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Edits to existing files go to the `editor` subagent.

**Goal:** No git runs in a folder until the user trusts it.

**Architecture:** `ProjectGit` wraps `openGit` and creates no handle for an untrusted folder, so nothing can spawn git. `ipc.ts` talks to `ProjectGit`; the renderer gets a new `untrusted` git state and a `gitTrust` call.

**Spec:** `docs/superpowers/specs/2026-12-12-folder-trust-design.md`

## Global Constraints

- Copy: title "Source control is off"; hint "This folder's git settings can run programs on your computer. Trust it only if you know where it came from."; button "Trust this folder"; error "Trust this folder to use source control."
- `trustedFolders`: real paths, uncapped, not writable from the renderer. `gitTrust` takes no path.
- New Project is auto-trusted only when the folder was empty (ignoring `.DS_Store`) with no git data above it.
- No code comments, no `eslint-disable`, no new branch, no commit.

## Review Focus

- `.GIT` spelled in another case on a case-insensitive disk: counts as git data.
- A trusted folder reopened through a symlink: still trusted.
- An unreadable subfolder: treated as holding git data.
- Double-clicked Trust: one handle, one watcher.
- Project closed while trust is in flight: the new handle is closed.

## Tasks

### 1. Trust storage and disk checks

**Files:** create `src/main/git/folder-trust.ts`; modify `src/main/settings/app-settings.ts`, `src/shared/api.ts` (`AppSettings.trustedFolders: readonly string[]`), full `AppSettings` literals in `actions.test.ts`, `definitions.test.ts`, `app-settings.test.ts`.

**Produces:** `hasGitData(root): Promise<boolean>`, `canTrustNewProject(root): Promise<boolean>`, `AppSettingsStore.isTrustedFolder(root): Promise<boolean>`, `AppSettingsStore.trustFolder(root): Promise<void>`.

- [ ] Failing tests in `src/main/git/project-git.test.ts`
- [ ] Implement, run tests

### 2. ProjectGit and IPC

**Files:** create `src/main/git/project-git.ts`; modify `src/main/ipc.ts`, `src/preload/index.ts`, `src/shared/api.ts`, `src/shared/git.ts`.

**Produces:** `ProjectGit.open(root, trust: FolderTrust, notify, options?)`, `.service`, `.state()`, `.trust()`, `.init()`, `.refresh()`, `.close()`; `UNTRUSTED_MESSAGE`; `IpcChannel.gitTrust = "git:trust"`; `LatexAppApi.gitTrust(): Promise<GitActionResult>`; `GitState` adds `{ kind: "untrusted" }`.

- [ ] Failing tests, implement, run tests

### 3. Source Control UI

**Files:** modify `src/renderer/src/git/git-store.ts`, `git-store.test.ts`, `components/git/SourceControlView.tsx`.

**Produces:** `GitStore.trust(): Promise<boolean>`; history, remotes and branches reload on external change only when the state is `repo`.

- [ ] Failing store tests, implement, run tests

### 4. Verify

- [ ] `npm run check` passes
- [ ] In the running app: untrusted folder shows the button, trusting it shows Source Control
- [ ] Review the diff
