# Selectable App Icon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user choose between the `xl` and `braces` app icons in Settings > Appearance.

**Architecture:** An `appIcon` app setting drives the Dock icon (macOS) or window icon (Windows, Linux) from the main process. Two pre-rendered PNGs in `resources/icons/` serve both the main process and the picker thumbnails.

**Tech Stack:** Electron 45, electron-vite, React 19, Vitest, `rsvg-convert` (one-off asset generation).

**Spec:** `docs/superpowers/specs/2026-12-12-app-icon-choice-design.md`

## Global Constraints

- Values are `"xl" | "braces"`; default `"xl"`.
- PNGs are 1024x1024 with an 824x824 body at offset 100 and corner radius 185.
- No code comments, no new dependencies, no new branch, no commits unless asked.

## Review Focus

- Existing `settings.json` with no or unknown `appIcon`: shows `xl`.
- Windows/Linux launch with `braces` saved: settings apply before the window exists, so the window must get the icon when created.
- Switching back to `xl` on macOS: the Dock changes back without a restart.
- Packaged app: both PNGs must be inside `out/`, since `build/` is not shipped.
- Keyboard and screen reader users: each thumbnail has a name and a visible selected state.

---

### Task 1: Icon assets

**Files:**

- Create: `scripts/make-icons.sh`, `resources/icons/xl.png`, `resources/icons/braces.png`
- Modify: `build/icon.png`
- Delete: `build/icon.svg` (source of the old icon, referenced nowhere)

**Interfaces:**

- Consumes: `build/logos/xl.jpg`, `build/logos/braces.jpg`
- Produces: `resources/icons/{xl,braces}.png`

- [ ] **Step 1:** Write `scripts/make-icons.sh` (`set -euo pipefail`, run from the repo root). For each logo, pipe an SVG into `rsvg-convert` that embeds the JPG as a base64 data URI, placed at `x=100 y=100 width=824 height=824` and clipped by a `rect` of the same box with `rx=185`. Copy `resources/icons/xl.png` to `build/icon.png`.
- [ ] **Step 2:** Run `bash scripts/make-icons.sh && sips -g pixelWidth -g hasAlpha resources/icons/*.png build/icon.png`. Expected: all `1024`, `hasAlpha: yes`.
- [ ] **Step 3:** Delete `build/icon.svg`. Open both PNGs and check the corners are transparent and the mark is intact. Run `git status --short`; expected: `resources/icons/` is not ignored.

### Task 2: Setting and main process

**Files:**

- Create: `src/main/app-icon.ts`, `src/main/app-icon.test.ts`
- Modify: `src/shared/api.ts:85-114,300-316`, `src/main/settings/app-settings.ts`, `src/main/index.ts:72-188`, `tsconfig.node.json:6`
- Test: `src/main/settings/app-settings.test.ts`, `src/renderer/src/settings/definitions.test.ts:5-19` (add `appIcon` to the literal)

**Interfaces:**

- Produces:
  - `type AppIcon = "xl" | "braces"` and `AppSettings.appIcon: AppIcon`, also accepted by `updateSettings` and `RendererSettingsPatch`
  - `applyAppIcon(path: string, surfaces: IconSurfaces): void`, where `IconSurfaces = { readonly dock: IconTarget | undefined; readonly windows: readonly IconTarget[] }` and `IconTarget = { setIcon(path: string): void }`

- [ ] **Step 1: Write the failing tests.** Also add `appIcon: "xl"` to the full-object assertion at `app-settings.test.ts:70`.

```ts
it("uses the xl app icon unless braces is chosen", () => {
  expect(parseAppSettings("{}").appIcon).toBe("xl");
  expect(parseAppSettings('{"appIcon":"braces"}').appIcon).toBe("braces");
  expect(sanitiseSettingsPatch({ appIcon: "braces" })).toEqual({ appIcon: "braces" });
  expect(sanitiseSettingsPatch({ appIcon: "star" })).toEqual({ appIcon: "xl" });
});
```

```ts
it("sets only the dock icon when there is a dock", () => {
  const dock = { setIcon: vi.fn() };
  const window = { setIcon: vi.fn() };
  applyAppIcon("/icons/xl.png", { dock, windows: [window] });
  expect(dock.setIcon).toHaveBeenCalledExactlyOnceWith("/icons/xl.png");
  expect(window.setIcon).not.toHaveBeenCalled();
});

it("sets every window icon when there is no dock", () => {
  const windows = [{ setIcon: vi.fn() }, { setIcon: vi.fn() }];
  applyAppIcon("/icons/braces.png", { dock: undefined, windows });
  for (const window of windows) {
    expect(window.setIcon).toHaveBeenCalledExactlyOnceWith("/icons/braces.png");
  }
});
```

- [ ] **Step 2:** Run `npx vitest run src/main`. Expected: FAIL on the new tests.
- [ ] **Step 3:** Add the type and field, then default, allowed set, parse and sanitise following `interfaceStyle`. Write `applyAppIcon`.
- [ ] **Step 4:** Wire `src/main/index.ts`: import both PNGs with `?asset` into `APP_ICON_PATHS: Readonly<Record<AppIcon, string>>`; call `applyAppIcon` in `applySettings` with `app.dock` and `BrowserWindow.getAllWindows()`; give `createMainWindow` an `icon: string` parameter passed to `new BrowserWindow`, at both call sites. Add `"electron-vite/node"` to `tsconfig.node.json` types.
- [ ] **Step 5:** Run `npm run typecheck && npx vitest run`. Expected: PASS.

### Task 3: Appearance picker

**Files:**

- Create: `src/renderer/src/components/settings/AppIconSetting.tsx`
- Modify: `src/renderer/src/settings/definitions.ts`, `src/renderer/src/components/settings/AppearanceSection.tsx`, `src/renderer/src/styles.css` (after the `.setting-row` rules, line 2354)
- Test: `src/renderer/src/settings/definitions.test.ts`

**Interfaces:**

- Consumes: `AppSettings.appIcon`, `resources/icons/*.png`
- Produces: setting id `"app-icon"`; `AppIconSetting({ definition, settings })`, same props as `SegmentedSetting`

- [ ] **Step 1: Write the failing tests.** Insert `"app-icon"` into the id lists after `"sidebar-style"` on macOS and after `"interface-style"` elsewhere, and add these rows to the `it.each` tables: choices `["app-icon", ["braces", "xl"]]`, current value `["app-icon", "xl"]`, save `["app-icon", "braces", { appIcon: "braces" }]`.
- [ ] **Step 2:** Run `npx vitest run src/renderer/src/settings`. Expected: FAIL.
- [ ] **Step 3:** Add the definition: label `App Icon`, hint `The icon shown while the app is running.`, options `XL` and `Braces`.
- [ ] **Step 4:** Write `AppIconSetting`: a `SettingRow` whose control is a `radiogroup` of image buttons (`role="radio"`, `aria-checked`, `aria-label` = option label, 48px images imported from `resources/icons/`), with a visible ring on the selected and focused button. Render it from `AppearanceSection` for `"app-icon"`.
- [ ] **Step 5:** Run `npm run check && npm run build && find out -name '*.png'`. Expected: check passes, and both icons appear under `out/main` and `out/renderer`.
- [ ] **Step 6:** Run `npm run dev`. Switch `xl` → `braces` → `xl` in Settings and from the command palette; the Dock follows each time. Restart with `braces` selected; it persists.
