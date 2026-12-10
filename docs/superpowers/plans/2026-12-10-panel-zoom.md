# Panel Zoom Shortcuts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cmd +/- zooms the panel in use and Cmd 0 resets it.

**Architecture:** Three menu commands go through the existing `MenuCommand` path. `FindRegistry` already tracks the last used panel, so it becomes `PaneRegistry` and each target also handles zoom. PDF panes use their pdf.js zoom; the editor uses a persisted font size applied as a CSS variable.

**Tech Stack:** Electron, React 19, CodeMirror 6, pdfjs-dist, Vitest (node environment, no DOM).

**Spec:** `docs/superpowers/specs/2026-12-10-panel-zoom-design.md`

## Global Constraints

- Menu items: `Zoom In` `CmdOrCtrl+=`, `Zoom Out` `CmdOrCtrl+-`, `Reset Zoom` `CmdOrCtrl+0`.
- Editor font size: default 13, range 8-32, step 1, persisted in app settings.
- PDF reset is fit to width. PDF zoom is not persisted.
- No code comments. No new branch. Commits have no co-author line.
- `npm run check` passes at the end of every task.

## Review Focus

- Held or rapidly repeated Cmd+=: no step is lost to the async settings write (Task 1).
- Zoom past 8 or 32: size stays at the bound (Task 1).
- Bad `editorFontSize` in `settings.json`: falls back or clamps (Task 1).
- Preview with no PDF loaded: zoom does nothing, no error (Task 2).
- Zoom while a dialog is open: nothing changes (Task 3).

---

### Task 1: Persisted editor font size

**Files:**

- Create: `src/shared/zoom.ts`, `src/shared/zoom.test.ts`
- Modify: `src/shared/api.ts` (`AppSettings`, `updateSettings` patch)
- Modify: `src/main/settings/app-settings.ts`
- Modify: `src/renderer/src/workspace/workspace.ts`
- Modify: `src/renderer/src/editor/latex-extensions.ts:44`, `src/renderer/src/components/EditorPane.tsx`
- Test: `app-settings.test.ts`, `workspace.test.ts`; add `editorFontSize: 13` to the `AppSettings` fixtures in `commands/actions.test.ts` and `settings/definitions.test.ts`

**Interfaces:**

- Produces, in `src/shared/zoom.ts`:
  - `type ZoomAction = "in" | "out" | "reset"`
  - `DEFAULT_EDITOR_FONT_SIZE = 13`
  - `clampEditorFontSize(value: unknown): number` (non-finite or non-number gives 13; otherwise rounded and clamped to 8-32)
  - `zoomedFontSize(size: number, action: ZoomAction): number`
- Produces: `AppSettings.editorFontSize: number`; `Workspace.zoomEditorFont(action: ZoomAction): Promise<void>`; `Workspace.quietEditorSync(): void`

- [ ] **Step 1: Write failing tests**

```ts
it("steps and clamps", () => {
  expect(zoomedFontSize(13, "in")).toBe(14);
  expect(zoomedFontSize(13, "out")).toBe(12);
  expect(zoomedFontSize(20, "reset")).toBe(13);
  expect(zoomedFontSize(32, "in")).toBe(32);
  expect(zoomedFontSize(8, "out")).toBe(8);
});

it("repairs bad values", () => {
  expect(clampEditorFontSize("big")).toBe(13);
  expect(clampEditorFontSize(undefined)).toBe(13);
  expect(clampEditorFontSize(1000)).toBe(32);
  expect(clampEditorFontSize(14.6)).toBe(15);
});
```

In `app-settings.test.ts`:

```ts
it("parses the editor font size", () => {
  expect(parseAppSettings("{}").editorFontSize).toBe(13);
  expect(parseAppSettings('{"editorFontSize":99}').editorFontSize).toBe(32);
  expect(sanitiseSettingsPatch({ editorFontSize: 16 })).toEqual({ editorFontSize: 16 });
});
```

In `workspace.test.ts`, with its existing fake API and settings loaded at 13:

```ts
const first = workspace.zoomEditorFont("in");
const second = workspace.zoomEditorFont("in");
expect(workspace.getSnapshot().settings?.editorFontSize).toBe(15);
await Promise.all([first, second]);
expect(workspace.getSnapshot().settings?.editorFontSize).toBe(15);
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL (missing module and field).
- [ ] **Step 3: Implement.**
  - Add the field to every place `scrollSync` appears in `api.ts` and `app-settings.ts`, parsing with `clampEditorFontSize`.
  - `zoomEditorFont` does nothing while `settings` is null. It writes the new size into the snapshot before calling `updateSettings`.
  - `quietEditorSync` emits `"quiet"` to the `onEditorSync` listeners.
  - Theme: `fontSize: "var(--editor-font-size, 13px)"`.
  - `EditorPane`: a layout effect on `settings?.editorFontSize` calls `workspace.quietEditorSync()`, sets `--editor-font-size` on the host and calls `workspace.editorView?.requestMeasure()`.
- [ ] **Step 4:** Run `npm run check`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: add persisted editor font size`.

### Task 2: Pane registry with zoom

**Files:**

- Rename (`git mv`): `src/renderer/src/find/find-registry.ts` to `src/renderer/src/panes/pane-registry.ts`, same for its test; update all imports
- Modify: `src/renderer/src/components/EditorPane.tsx`, `components/find/PdfFind.tsx`, `preview/pdf-preview.ts`
- Test: `panes/pane-registry.test.ts`, `preview/pdf-preview.test.ts`

**Interfaces:**

- Consumes: `ZoomAction`, `Workspace.zoomEditorFont`
- Produces: `PaneKind`, `PaneTarget` (the old `FindTarget` plus `readonly zoom: (action: ZoomAction) => void`), `PaneRegistry`, `paneRegistry`, `PdfPreview.zoom(action: ZoomAction): void`

- [ ] **Step 1: Write failing test** in `pdf-preview.test.ts`. Give the mock `PDFViewer` spies for `increaseScale` and `decreaseScale`, then assert on the front viewer:
  - loaded document: `zoom("in")` calls `increaseScale` once, `zoom("out")` calls `decreaseScale` once, `zoom("reset")` leaves `currentScaleValue === "page-width"`
  - no document: `zoom("in")` and `zoom("out")` call neither spy
- [ ] **Step 2:** Run `npm test`. Expected: FAIL, `zoom` is not a function.
- [ ] **Step 3: Implement.** `PdfPreview.zoom` returns early when the front viewer has no pages, else delegates to `zoomIn`, `zoomOut` or `fitWidth`. Rename the registry. The editor target calls `void workspace.zoomEditorFont(action)`; the `PdfFind` target calls `previewRef.current?.zoom(action)`. Add `zoom: () => undefined` to the target factory in the registry test.
- [ ] **Step 4:** Run `npm run check`. Expected: PASS.
- [ ] **Step 5:** Commit `refactor: track panes for zoom as well as find`.

### Task 3: Commands, menu and shortcuts

**Files:**

- Modify: `src/shared/api.ts` (`MenuCommand`), `src/shared/commands.ts`, `src/main/menu.ts`, `src/renderer/src/commands/actions.ts`, `src/renderer/src/App.tsx`
- Create: `src/renderer/src/commands/zoom-keys.ts`, `zoom-keys.test.ts`
- Test: `commands.test.ts`, `actions.test.ts`

**Interfaces:**

- Consumes: `paneRegistry.current()?.zoom(action)`
- Produces: `MenuCommand` members `"zoom-in" | "zoom-out" | "zoom-reset"`; `isShiftedZoomIn(event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">): boolean`

- [ ] **Step 1: Write failing tests**

```ts
const keys = { key: "+", metaKey: true, ctrlKey: false, shiftKey: true, altKey: false };

it("matches Cmd+Shift+= only", () => {
  expect(isShiftedZoomIn(keys)).toBe(true);
  expect(isShiftedZoomIn({ ...keys, key: "=" })).toBe(true);
  expect(isShiftedZoomIn({ ...keys, key: "=", shiftKey: false })).toBe(false);
  expect(isShiftedZoomIn({ ...keys, metaKey: false })).toBe(false);
  expect(isShiftedZoomIn({ ...keys, altKey: true })).toBe(false);
});
```

In `actions.test.ts`:

```ts
it("offers zoom only when a pane is open", () => {
  expect(ids(EDITING)).toEqual(expect.arrayContaining(["zoom-in", "zoom-out", "zoom-reset"]));
  expect(ids(WELCOME)).not.toContain("zoom-in");
});
```

Also in `actions.test.ts`: register a stub target on `paneRegistry` and assert `runMenuCommand` passes `"in"`, `"out"`, `"reset"` to it when `dialog` is null, and nothing when `dialog` is `"settings"`.

In `commands.test.ts`: `expect(listedKeys("darwin")).toEqual(expect.arrayContaining(["⌘=", "⌘-", "⌘0"]))`.

- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Definitions in `commandDefinitions`; ids appended to the `View` group of `SHORTCUT_LAYOUT`.
  - Menu: the three items in View after `view-preview`, between separators.
  - `BEHAVIOURS`: same availability predicate as `find` (share it); run only when `dialog === null`.
  - `App.tsx` keydown: if `isShiftedZoomIn(event)`, `preventDefault` and `runMenuCommand(workspace, "zoom-in")`.
- [ ] **Step 4:** Run `npm run check`. Expected: PASS.
- [ ] **Step 5:** Run `npm run dev` and check by hand: each shortcut in editor, preview and PDF tab; font size survives restart; split mode with Follow on does not jump on editor zoom.
- [ ] **Step 6:** Commit `feat: add zoom shortcuts for editor and pdf panes`.
