# Selectable app icon

## Intent

Let the user pick the app icon from two logos (originals in `build/logos/`).

## Design

- An "App icon" picker in Settings > Appearance with two thumbnails: `xl` and `braces`.
- The choice is saved in app settings, applies immediately and on every launch.
- `xl` is the default and replaces the blue integral icon as the packaged icon.
- Both icons are PNGs with rounded corners and standard margins (1024px canvas, 824px body), since the originals are full squares.

## Non-goals

- Changing the icon shown while the app is closed (Finder, installer, pinned shortcuts).
- Custom user-supplied icons.
- An in-app logo.

## Approaches

1. **Runtime icon (chosen):** set the Dock icon (macOS) and window/taskbar icon (Windows, Linux) while running. Simple and safe; the closed app shows the default.
2. **Rewrite the installed app or shortcuts:** persists when closed, but breaks code signing and is undone by updates.
3. **Choose at build time:** no in-app switcher, so it does not meet the request.
