# Plan 01: Repo scaffold

Goal: an empty but launchable, secure Electron app with the full quality toolchain, ready for milestone 1.

## Stack

- npm, Node >= 22.12, ESM (`"type": "module"`), `postinstall: install-electron` (Electron 45 no longer downloads its binary on install)
- electron 45, electron-vite 6, vite 8
- React 19 + @vitejs/plugin-react 6 in the renderer
- TypeScript 6.0 (typescript-eslint does not support 7 yet), `strict` plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`
- ESLint 10 flat config: @eslint/js, typescript-eslint strict type-checked, react-hooks, `local/no-comments` at error, `noInlineConfig: true`, `reportUnusedDisableDirectives: "error"`
- Prettier for formatting
- Vitest 5 for unit tests
- simple-git-hooks + lint-staged 16 (17 needs Node >= 22.22.1): pre-commit runs eslint and prettier on staged files
- CodeMirror 6, pdf.js and electron-builder are added by the milestones that use them

## Layout

```
src/main/index.ts        BrowserWindow creation, app lifecycle
src/preload/index.ts     contextBridge API, empty surface for now
src/main/app-protocol.ts serves the built renderer over app://renderer with the CSP header
src/renderer/index.html  React entry
src/renderer/src/        React root
eslint-rules/no-comments.js
```

## Security baseline

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true`
- CSP sent as a response header (app:// protocol handler in production, webRequest for the dev server, which also needs inline scripts and ws:// for HMR): `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:` (inline styles needed by CodeMirror)
- Deny `window.open` and in-app navigation away from the app origin
- No remote content loaded

## Scripts

`dev`, `build`, `typecheck`, `lint`, `format`, `format:check`, `test`, `check` (typecheck + lint + format:check + test)

## Done when

- `npm run check` passes
- `npm run dev` opens a window rendering the React root, with no console CSP or security warnings
- A file containing a comment fails `npm run lint` and the pre-commit hook
- Committed as `chore: scaffold electron-vite React app with lint and test tooling`
