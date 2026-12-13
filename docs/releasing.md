# Releasing

Releases are built by `.github/workflows/release.yml` when a `v*` tag is pushed. The tag must equal
`v` + the `version` in `package.json`. electron-builder uploads every installer and the
`latest*.yml` update manifests to a **draft** GitHub release; publish the draft to ship it.

A version with a prerelease suffix (`0.2.0-beta.1`) is published as a GitHub prerelease. Apps on
the **Beta** update channel (Settings) receive prereleases; apps on **Stable** only receive full
releases.

## Repository secrets

| Secret                                                     | Used for                                            |
| ---------------------------------------------------------- | --------------------------------------------------- |
| `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD`                     | Developer ID Application certificate (.p12, base64) |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | Notarization                                        |
| `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`                     | Windows code signing certificate                    |

Without the macOS secrets the build is unsigned, and macOS auto-update will not work. Without the
Windows secrets the installer is unsigned, so SmartScreen warns on first run.

## Local builds

- `npm run dist:local` builds for this computer: an unpacked app on macOS, an installer on Windows.
- `npm run update:local` builds it and replaces the installed copy.
- `npm run dist` builds every target for the current OS without publishing.
