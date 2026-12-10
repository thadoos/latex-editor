# Scroll Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scrolling the editor or the PDF preview scrolls the other to the same content.

**Architecture:** The main process parses SyncTeX once per build into line anchors and ships them with the PDF. The renderer turns anchors into pixel pairs and interpolates between the two scroll positions. A small DOM-free controller decides which pane leads.

**Tech Stack:** Electron, React, TypeScript, CodeMirror 6, pdf.js, Vitest (Node, no DOM).

**Spec:** `docs/superpowers/specs/2026-12-10-scroll-sync-design.md`

## Global Constraints

- No code comments. No ESLint disable comments. No new dependencies.
- tsconfig is `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`.
- Reference line is one third down the visible area. Top meets top and bottom meets bottom in the root file.
- Setting `scrollSync` defaults to on, is global, and is reachable from the PDF toolbar (split view only), the settings dialog and the command palette.
- Never switch the open file because the PDF scrolled.
- `npm run check` passes before every commit. No co-author trailers.

## Review Focus

- Two-column or float-heavy pages: panes may be approximate but must never move backwards or jitter (Task 4 monotonic test).
- Map older than the buffer (lines deleted since the build): no crash, clamp to the last line (Task 4).
- File with no anchors (`.bib`, `.sty`, not yet included): nothing moves (Task 5).
- Typing, recompile, zoom and resize: the other pane stays put (Task 5 quiet test, Task 6 manual).
- XeTeX/LuaTeX compressed records (`=`, `line,column`) and `./` input paths: parsed, not dropped (Task 1).

## Files

| File                                                                       | Role                                               |
| -------------------------------------------------------------------------- | -------------------------------------------------- |
| `src/main/compile/synctex-map.ts` (new)                                    | SyncTeX text to `SyncMap`                          |
| `src/renderer/src/sync/sync-map.ts` (new)                                  | Pure mapping math                                  |
| `src/renderer/src/sync/scroll-sync.ts` (new)                               | Leader/follower controller                         |
| `src/renderer/src/sync/use-scroll-sync.ts` (new)                           | Connects controller to CodeMirror and `PdfPreview` |
| `compiler.ts`, `session.ts`, `ipc.ts`, `preload/index.ts`, `shared/api.ts` | Deliver map with PDF; setting type                 |
| `app-settings.ts`, `settings/definitions.ts`, `AppearanceSection.tsx`      | Setting                                            |
| `workspace.ts`, `latex-extensions.ts`, `pdf-preview.ts`, `PreviewPane.tsx` | Events and wiring                                  |

---

### Task 1: SyncTeX map parser

**Files:**

- Create: `src/main/compile/synctex-map.ts`, `src/main/compile/synctex-map.test.ts`
- Modify: `src/shared/api.ts` (next to `SyncTexBox`)

**Interfaces:**

- Consumes: `toProjectFile(root, input)` from `./synctex`.
- Produces:
  - `interface SyncAnchor { readonly line: number; readonly page: number; readonly y: number }` (`y` in bp from the page top)
  - `type SyncMap = Readonly<Record<string, readonly SyncAnchor[]>>` (keys are project-relative `/` paths, anchors sorted by line)
  - `buildSyncMap(root: string, gzipped: Uint8Array): Promise<SyncMap | null>`

Parsing rules:

- `Input:<tag>:<path>` may appear anywhere. `{n` / `}n` delimit pages.
- Read `Magnification`, `Unit`, `Y Offset`. `bp = (v * Unit + YOffset) * Magnification / 1000 / 65536 * 72 / 72.27`.
- `(` opens an hbox and `)` closes it; the box has its own `tag,line`. Leaf records are `x k g $ v h r`, shaped `<type><tag>,<line>[,<column>]:<h>,<v>[:...]`. A `v` of `=` repeats the previous `v`.
- Within one hbox, drop leaf records whose tag and line equal the box's own, unless the box has no other leaf records from that tag. TeX stamps the paragraph-end line on indents and line-end glue, which would otherwise pin that line to the paragraph's first row.
- One anchor per (file, line): the smallest (page, y).
- Drop inputs outside the project. Return `null` if gunzip fails or no anchors remain.

- [ ] **Step 1: Write the failing test**

```ts
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { makeProject } from "../test-support";
import { buildSyncMap } from "./synctex-map";

const sp = (bp: number) => String(Math.round((bp * 65536 * 72.27) / 72));

function synctex(root: string, body: readonly string[]): Uint8Array {
  return gzipSync(
    [
      "SyncTeX Version:1",
      `Input:1:${root}/./main.tex`,
      "Input:2:/usr/local/texlive/article.cls",
      "Magnification:1000",
      "Unit:1",
      "X Offset:0",
      "Y Offset:0",
      "Content:",
      ...body,
      "Postamble:",
    ].join("\n"),
  );
}

describe("buildSyncMap", () => {
  it("keeps the earliest position of each line, ignoring paragraph-end stamps", async () => {
    const root = await makeProject({ "main.tex": "", "part.tex": "" });
    const map = await buildSyncMap(
      root,
      synctex(root, [
        "{1",
        `(1,4:0,${sp(100)}:1,1,0`,
        `x1,4:0,${sp(100)}`,
        `x1,2:5,${sp(100)}`,
        `k1,4:9,${sp(100)}:3`,
        ")",
        `(1,4:0,${sp(112)}:1,1,0`,
        `x1,4:0,${sp(112)}`,
        ")",
        "}1",
      ]),
    );
    expect(map?.["main.tex"]?.map(({ line, page }) => [line, page])).toEqual([
      [2, 1],
      [4, 1],
    ]);
    expect(map?.["main.tex"]?.[0]?.y).toBeCloseTo(100, 2);
    expect(map?.["main.tex"]?.[1]?.y).toBeCloseTo(112, 2);
  });

  it("reads columns, repeated v and late inputs, and drops outside files", async () => {
    const root = await makeProject({ "main.tex": "", "part.tex": "" });
    const map = await buildSyncMap(
      root,
      synctex(root, [
        "{2",
        `Input:3:${root}/part.tex`,
        `x3,7,12:0,${sp(50)}`,
        "g3,8:0,=",
        `x2,1:0,${sp(10)}`,
        "}2",
      ]),
    );
    expect(Object.keys(map ?? {})).toEqual(["part.tex"]);
    expect(map?.["part.tex"]?.map(({ line, page }) => [line, page])).toEqual([
      [7, 2],
      [8, 2],
    ]);
    expect(map?.["part.tex"]?.[1]?.y).toBeCloseTo(50, 2);
  });

  it("returns null for unreadable data", async () => {
    const root = await makeProject({ "main.tex": "" });
    expect(await buildSyncMap(root, new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
```

- [ ] **Step 2:** `npx vitest run src/main/compile/synctex-map.test.ts` - FAIL, module not found.
- [ ] **Step 3:** Add the two types to `shared/api.ts` and implement `synctex-map.ts` per the rules above. Gunzip with `promisify(gunzip)` from `node:zlib`; resolve each tag with `toProjectFile` once.
- [ ] **Step 4:** Same command - 3 pass.
- [ ] **Step 5:** `git add src/main/compile/synctex-map*.ts src/shared/api.ts docs/superpowers && git commit -m "feat: parse synctex into a source line map"`

### Task 2: Deliver the map with the PDF

**Files:**

- Modify: `src/main/compile/compiler.ts` (`#snapshotSynctex`, `CompileOutcome`), `src/main/project/session.ts`, `src/main/ipc.ts` (`readPdf` handler), `src/preload/index.ts`, `src/shared/api.ts`, `src/renderer/src/components/PreviewPane.tsx`
- Test: `src/main/compile/synctex.test.ts` (round trip)

**Interfaces:**

- Consumes: Task 1.
- Produces:
  - `CompileOutcome.synctex?: Uint8Array` (the snapshot's `.synctex.gz` bytes, present exactly when `synctexPdfPath` is)
  - `interface PreviewDocument { readonly pdf: Uint8Array; readonly syncMap: SyncMap | null }`
  - `LatexAppApi.readPdf(): Promise<PreviewDocument | null>`
  - `ProjectSession.preview: PreviewDocument | null`, replacing `lastGoodPdf` for this handler

The session builds the map from `outcome.synctex` inside `#runCompile`, before publishing the new `pdfVersion`, and stores it with the PDF in one assignment. Never re-read the snapshot files later: a running compile may be rewriting them. Update any other `lastGoodPdf` or `readPdf` caller the typechecker reports.

- [ ] **Step 1:** In the existing `SyncTeX round trip` test add:

```ts
const map = await buildSyncMap(root, outcome.synctex ?? new Uint8Array());
expect(map?.["chapters/part.tex"]?.map((anchor) => anchor.line)).toContain(3);
```

- [ ] **Step 2:** `npx vitest run src/main/compile/synctex.test.ts` - FAIL (`synctex` missing).
- [ ] **Step 3:** Implement the interfaces. In `PreviewPane`, keep `syncMap` in state, set from the same response that is passed to `preview.load`, after the load resolves; reset on project change.
- [ ] **Step 4:** `npm run check` - passes, and the round trip is not skipped (TeX is installed here).
- [ ] **Step 5:** `git commit -am "feat: send the source line map with the preview"`

### Task 3: Setting

**Files:**

- Modify: `src/shared/api.ts` (`AppSettings`, `updateSettings` pick), `src/main/settings/app-settings.ts`, `src/renderer/src/settings/definitions.ts`, `src/renderer/src/components/settings/AppearanceSection.tsx` (add the id to the filter)
- Test: `app-settings.test.ts`, `definitions.test.ts`, `commands/actions.test.ts` (add `scrollSync: true` to literals)

**Interfaces:**

- Produces: `AppSettings.scrollSync: boolean`; setting id `"scroll-sync"`, label `Scroll Sync`, hint `Scrolling the editor or the PDF moves the other.`, options `on`/`On`, `off`/`Off`. Present on every platform. The command palette lists it with no extra code.

- [ ] **Step 1:** Failing tests: add `"scroll-sync"` to the expected id lists in `definitions.test.ts`, and:

```ts
it("turns scroll sync on unless explicitly disabled", () => {
  expect(parseAppSettings("{}").scrollSync).toBe(true);
  expect(parseAppSettings('{"scrollSync":false}').scrollSync).toBe(false);
  expect(sanitiseSettingsPatch({ scrollSync: false })).toEqual({ scrollSync: false });
});
```

- [ ] **Step 2:** `npm test` - FAIL.
- [ ] **Step 3:** Implement. Parse as `record.scrollSync !== false`.
- [ ] **Step 4:** `npm run check` - passes.
- [ ] **Step 5:** `git commit -am "feat: add scroll sync setting"`

### Task 4: Mapping math

**Files:**

- Create: `src/renderer/src/sync/sync-map.ts`, `sync-map.test.ts`

**Interfaces:**

- Consumes: `SyncAnchor`.
- Produces:
  - `type Knot = readonly [editor: number, preview: number]`
  - `interface ScrollRange { readonly viewport: number; readonly max: number }`
  - `orderedAnchors(anchors: readonly SyncAnchor[]): SyncAnchor[]` - longest subsequence (by line) whose (page, y) never decreases
  - `anchorPoints(anchors, lineCount: number, lineTop: (line: number) => number, offsetOf: (page: number, y: number) => number | null): Knot[]` - lines clamped to `lineCount`, unknown pages skipped
  - `buildKnots(points: readonly Knot[], editor: ScrollRange, preview: ScrollRange, pinEnds: boolean): Knot[]` - subtract `viewport / 3` from each side; if `pinEnds`, keep only knots strictly inside `(0, max)` on both sides, then add `[0, 0]` and `[editor.max, preview.max]`
  - `interpolate(knots: readonly Knot[], value: number, from: 0 | 1): number | null` - piecewise linear into the other column, clamped to the first and last knot, `null` when empty

- [ ] **Step 1: Write the failing test**

```ts
const anchor = (line: number, page: number, y: number) => ({ line, page, y });
const range = { viewport: 300, max: 1000 };

it("drops anchors that run backwards", () => {
  const anchors = [anchor(1, 1, 100), anchor(2, 2, 700), anchor(3, 1, 120), anchor(4, 1, 140)];
  expect(orderedAnchors(anchors).map((a) => a.line)).toEqual([1, 3, 4]);
});

it("clamps stale lines and skips unknown pages", () => {
  const points = anchorPoints(
    [anchor(2, 1, 5), anchor(99, 1, 9), anchor(100, 7, 1)],
    10,
    (line) => line * 20,
    (page, y) => (page === 1 ? y * 2 : null),
  );
  expect(points).toEqual([
    [40, 10],
    [200, 18],
  ]);
});

it("pins both ends and aligns a third down between them", () => {
  const knots = buildKnots([[500, 700]], range, range, true);
  expect(knots).toEqual([
    [0, 0],
    [400, 600],
    [1000, 1000],
  ]);
  expect(interpolate(knots, 200, 0)).toBe(300);
  expect(interpolate(knots, 800, 1)).toBe(700);
});

it("stops at the first and last line of an unpinned file", () => {
  const knots = buildKnots(
    [
      [400, 600],
      [500, 800],
    ],
    range,
    range,
    false,
  );
  expect(interpolate(knots, 0, 0)).toBe(500);
  expect(interpolate(knots, 900, 1)).toBe(400);
  expect(interpolate([], 5, 0)).toBeNull();
});
```

- [ ] **Step 2:** `npx vitest run src/renderer/src/sync` - FAIL.
- [ ] **Step 3:** Implement. `orderedAnchors` uses the O(n log n) patience method; `interpolate` uses binary search and must handle equal neighbouring values without dividing by zero.
- [ ] **Step 4:** Same command - 4 pass.
- [ ] **Step 5:** `git add src/renderer/src/sync && git commit -m "feat: map scroll positions between source and pdf"`

### Task 5: Controller

**Files:**

- Create: `src/renderer/src/sync/scroll-sync.ts`, `scroll-sync.test.ts`

**Interfaces:**

- Consumes: Task 4.
- Produces:

```ts
export type SyncSide = "editor" | "preview";
export interface ScrollBox {
  scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
}
export interface SyncSurfaces {
  readonly box: (side: SyncSide) => ScrollBox | null;
  readonly points: () => { readonly points: readonly Knot[]; readonly pinEnds: boolean } | null;
}
export const QUIET_MS = 150;
export class ScrollSync {
  constructor(surfaces: SyncSurfaces, nextFrame: (run: () => void) => void, now: () => number);
  scrolled(side: SyncSide): void;
  quiet(side: SyncSide): void;
  jump(): void;
  destroy(): void;
}
```

Behaviour:

- `scrolled(side)` is ignored while that side is quiet. Otherwise `side` leads; on the next frame (one follow per frame) the other side is set.
- Before writing the follower, quiet it for `QUIET_MS`, so its echo and CodeMirror's own height corrections never drive back.
- After writing, recompute once on the following frame and write again if more than 1px off (CodeMirror line heights are estimates until drawn).
- `jump()` leads from the editor after two frames, even if the editor is quiet.
- `points()` returning `null`, or no knots, moves nothing. After `destroy()`, nothing moves.

- [ ] **Step 1: Write the failing test**

```ts
import { beforeEach, describe, expect, it } from "vitest";
import { QUIET_MS, ScrollSync, type SyncSurfaces } from "./scroll-sync";

let time = 0;
let frames: (() => void)[] = [];
const flush = () => {
  while (frames.length > 0) {
    frames.shift()?.();
  }
};
const box = () => ({ scrollTop: 0, scrollHeight: 1300, clientHeight: 300 });
let editor = box();
let preview = box();
let points: ReturnType<SyncSurfaces["points"]> = null;
const make = () =>
  new ScrollSync(
    { box: (side) => (side === "editor" ? editor : preview), points: () => points },
    (run) => frames.push(run),
    () => time,
  );

describe("ScrollSync", () => {
  beforeEach(() => {
    time = 0;
    frames = [];
    editor = box();
    preview = box();
    points = { points: [[500, 700]], pinEnds: true };
  });

  it("moves the follower and ignores its echo", () => {
    const sync = make();
    editor.scrollTop = 200;
    sync.scrolled("editor");
    flush();
    expect(preview.scrollTop).toBe(300);
    preview.scrollTop = 310;
    sync.scrolled("preview");
    flush();
    expect(editor.scrollTop).toBe(200);
    time = QUIET_MS + 1;
    preview.scrollTop = 600;
    sync.scrolled("preview");
    flush();
    expect(editor.scrollTop).toBe(400);
  });

  it("ignores scrolls from a quiet side but still follows a jump", () => {
    const sync = make();
    sync.quiet("editor");
    editor.scrollTop = 200;
    sync.scrolled("editor");
    flush();
    expect(preview.scrollTop).toBe(0);
    sync.jump();
    flush();
    expect(preview.scrollTop).toBe(300);
  });

  it("does nothing without anchors or after destroy", () => {
    points = null;
    const sync = make();
    editor.scrollTop = 200;
    sync.scrolled("editor");
    flush();
    expect(preview.scrollTop).toBe(0);
    points = { points: [[500, 700]], pinEnds: true };
    sync.destroy();
    sync.jump();
    flush();
    expect(preview.scrollTop).toBe(0);
  });
});
```

- [ ] **Step 2:** `npx vitest run src/renderer/src/sync/scroll-sync.test.ts` - FAIL.
- [ ] **Step 3:** Implement. `max` is `max(0, scrollHeight - clientHeight)`; clamp the interpolated result to it.
- [ ] **Step 4:** Same command - 3 pass.
- [ ] **Step 5:** `git add src/renderer/src/sync && git commit -m "feat: add scroll sync controller"`

### Task 6: Wire it up

**Files:**

- Create: `src/renderer/src/sync/use-scroll-sync.ts`
- Modify: `workspace/workspace.ts`, `editor/latex-extensions.ts`, `preview/pdf-preview.ts`, `components/PreviewPane.tsx`, `styles.css` (only if the pressed state needs it)
- Test: `workspace/workspace.test.ts`

**Interfaces:**

- Consumes: Tasks 2-5.
- Produces:
  - `Workspace`: `get editorView(): EditorView | null`, `type EditorSyncEvent = "jump" | "quiet"`, `onEditorSync(listener: (event: EditorSyncEvent) => void): () => void`
  - `EditorHooks.onContentShift(): void`, called from the update listener on every `docChanged`, external reloads included
  - `PdfPreview`: `get scroller(): HTMLDivElement` (front layer), `offsetOf(page: number, y: number): number | null`, `onSyncEvent(listener: (event: "scroll" | "quiet") => void): () => void`
  - `useScrollSync(previewRef: RefObject<PdfPreview | null>, syncMap: SyncMap | null, enabled: boolean): void`

When each event fires:

| Source                                                                              | Event                     |
| ----------------------------------------------------------------------------------- | ------------------------- |
| `#syncView` calling `setState`; `onContentShift`                                    | editor `quiet`            |
| `revealLine` after its dispatch; `openMatch` after its dispatch (only with a match) | editor `jump`             |
| `revealLine` called from `syncToSource`                                             | `quiet` instead of `jump` |
| Front layer `scroll`                                                                | preview `scroll`          |
| `scalechanging`, resize observer, layer swap in `load`, `highlight()`               | preview `quiet`           |
| Editor `scrollDOM` `scroll`                                                         | `sync.scrolled("editor")` |
| Editor `scrollDOM` resize                                                           | `quiet` both              |

`quiet` must be emitted before the scroll it covers. PDF page buttons, find and internal links need nothing: they are ordinary front-layer scrolls.

`offsetOf`: the page view's `div.offsetTop + div.clientTop + (y / (viewBox[3] - viewBox[1])) * div.clientHeight`; `null` without a document or page.

`useScrollSync`: one `ScrollSync` per effect, with `requestAnimationFrame` and `performance.now`. `points()` returns `null` unless `activePath` has anchors; otherwise `anchorPoints(orderedAnchors(...))` with `lineTop = view.lineBlockAt(view.state.doc.line(line).from).top + view.documentPadding.top`, and `pinEnds = activePath === compile.rootFile`. Read `activePath` and `rootFile` from `workspace.getSnapshot()` at call time. Both paths are project-relative. All listeners are removed on cleanup.

Toggle button in `PreviewPane`, beside `Sync`, rendered only when `layout.viewMode === "split"`: `text-button` (`text-button--active` when on), text `Follow`, `aria-pressed`, disabled when `syncMap === null`. Titles: `Scroll the editor and PDF together`, or when disabled `Scroll sync needs a successful compile`. Click calls `workspace.updateSettings({ scrollSync: !on })`. `enabled` is split view and `settings.scrollSync`.

- [ ] **Step 1:** Failing test in `workspace.test.ts`, using its existing `fakeView` and setup helpers: subscribe with `onEditorSync`, call `revealLine("main.tex", 1)` and assert the events end with `"jump"`; make `api.syncToSource` resolve `{ file: "main.tex", line: 1 }`, clear, call `syncToSource(1, 0, 0)` and assert events contain `"quiet"` and not `"jump"`.
- [ ] **Step 2:** `npx vitest run src/renderer/src/workspace/workspace.test.ts` - FAIL.
- [ ] **Step 3:** Implement the interfaces and the table.
- [ ] **Step 4:** `npm run check` - passes.
- [ ] **Step 5:** `git commit -am "feat: scroll the editor and pdf together"` (plus `git add` for the new hook)
- [ ] **Step 6:** Manual check with `npm run dev`, on a multi-page project with an `\input` chapter and a figure. Confirm: both directions are smooth; no jitter when stopping; top and bottom meet; typing, recompile, zoom, pinch and divider drag leave the other pane still; outline, search result and problem jumps (including into another file) move the PDF; page box, PDF find and a `\ref` link move the editor; Sync and double-click behave as before; the toggle works from toolbar, settings and palette.
