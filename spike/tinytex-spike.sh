#!/usr/bin/env bash
set -euo pipefail

TINYTEX_VERSION="${TINYTEX_VERSION:-v2026.12.04}"
TINYTEX_VARIANT="${TINYTEX_VARIANT:-TinyTeX-1}"
REQUIRED_PACKAGES=(latexmk biber biblatex)

SPIKE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORK_DIR="$SPIKE_DIR/.work"
APP_DATA="$WORK_DIR/App Support"
TEX_ROOT="$APP_DATA/TinyTeX"
DOWNLOAD_DIR="$WORK_DIR/downloads"
BUILD_DIR="$WORK_DIR/build"
REPORT="$WORK_DIR/report.txt"

case "$(uname -s)" in
  Darwin) PLATFORM=darwin; ARCHIVE_EXT=tar.xz ;;
  Linux) PLATFORM=linux; ARCHIVE_EXT=tar.xz ;;
  *) echo "Unsupported platform: $(uname -s)" >&2; exit 1 ;;
esac

ARCHIVE_NAME="$TINYTEX_VARIANT-$PLATFORM-$TINYTEX_VERSION.$ARCHIVE_EXT"
ARCHIVE_URL="https://github.com/rstudio/tinytex-releases/releases/download/$TINYTEX_VERSION/$ARCHIVE_NAME"

now() { python3 -c 'import time; print(f"{time.time():.1f}")'; }
elapsed() { python3 -c "print(f'{$2 - $1:.1f}s')"; }
size_of() { du -sh "$1" | cut -f1; }
report() { echo "$*" | tee -a "$REPORT"; }

rm -rf "$APP_DATA" "$BUILD_DIR"
mkdir -p "$APP_DATA" "$DOWNLOAD_DIR" "$BUILD_DIR"
: > "$REPORT"
report "platform: $(uname -s) $(uname -m)"
report "archive: $ARCHIVE_NAME"

if [[ ! -f "$DOWNLOAD_DIR/$ARCHIVE_NAME" ]]; then
  start=$(now)
  curl -fsSL --retry 3 -o "$DOWNLOAD_DIR/$ARCHIVE_NAME.part" "$ARCHIVE_URL"
  mv "$DOWNLOAD_DIR/$ARCHIVE_NAME.part" "$DOWNLOAD_DIR/$ARCHIVE_NAME"
  report "download: $(elapsed "$start" "$(now)")"
fi
report "archive size: $(size_of "$DOWNLOAD_DIR/$ARCHIVE_NAME")"
report "archive sha256: $(shasum -a 256 "$DOWNLOAD_DIR/$ARCHIVE_NAME" | cut -d' ' -f1)"

start=$(now)
tar -xf "$DOWNLOAD_DIR/$ARCHIVE_NAME" -C "$APP_DATA"
report "extract: $(elapsed "$start" "$(now)")"

BIN_DIR="$(find "$TEX_ROOT/bin" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
report "bin dir: ${BIN_DIR#"$TEX_ROOT/"}"

export PATH="$BIN_DIR:/usr/bin:/bin:/usr/sbin:/sbin"
export TEXMFHOME="$WORK_DIR/texmf-home"
export TEXMFVAR="$WORK_DIR/texmf-var"
export TEXMFCONFIG="$WORK_DIR/texmf-config"

assert_managed() {
  local resolved
  resolved="$(command -v "$1" || true)"
  if [[ "$resolved" != "$BIN_DIR/"* ]]; then
    echo "$1 resolved outside managed TinyTeX: ${resolved:-not found}" >&2
    exit 1
  fi
}

assert_managed tlmgr
report "size after extract: $(size_of "$TEX_ROOT")"

missing=()
for pkg in "${REQUIRED_PACKAGES[@]}"; do
  if [[ "$(tlmgr info --data installed "$pkg")" != "1" ]]; then
    missing+=("$pkg")
  fi
done
report "required packages missing from $TINYTEX_VARIANT: ${missing[*]:-none}"

if (( ${#missing[@]} > 0 )); then
  start=$(now)
  tlmgr install "${missing[@]}"
  report "install required: $(elapsed "$start" "$(now)")"
fi
assert_managed latexmk
assert_managed biber
report "biber arch: $(file -b "$(readlink -f "$(command -v biber)")")"
report "size after required: $(size_of "$TEX_ROOT")"

PROJECT_DIR="$BUILD_DIR/project"
cp -R "$SPIKE_DIR/samples" "$PROJECT_DIR"

compile() {
  local name="$1"
  shift
  latexmk -norc -pdf -interaction=nonstopmode -halt-on-error -file-line-error \
    "$@" -outdir="$BUILD_DIR/$name" -cd "$PROJECT_DIR/$name.tex"
}

start=$(now)
compile biblatex
report "biblatex cold compile: $(elapsed "$start" "$(now)")"
if ! grep -q "Knuth" "$BUILD_DIR/biblatex/biblatex.bbl"; then
  report "biber did not produce the expected bibliography"
  exit 1
fi
report "bibliography resolved: ok"

start=$(now)
compile biblatex
report "biblatex no-change rerun: $(elapsed "$start" "$(now)")"

perl -pi -e 's/Typesetting follows/Typesetting closely follows/' "$PROJECT_DIR/biblatex.tex"
start=$(now)
compile biblatex
report "biblatex compile after text edit: $(elapsed "$start" "$(now)")"

if compile missing-package >/dev/null 2>&1; then
  report "missing-package: compiled without install, pick another package"
  exit 1
fi
missing_file="$(grep -oE "File \`[^']+' not found" "$BUILD_DIR/missing-package/missing-package.log" | head -n 1 | sed -E "s/File \`([^']+)' not found/\1/")"
report "missing file detected: $missing_file"

start=$(now)
search_output="$(tlmgr search --global --file "/$missing_file")"
report "tlmgr search: $(elapsed "$start" "$(now)")"
providing_pkg="$(echo "$search_output" | grep -E '^[^[:space:]].*:$' | head -n 1 | tr -d ':')"
report "providing package: $providing_pkg"

start=$(now)
tlmgr install "$providing_pkg"
report "install $providing_pkg: $(elapsed "$start" "$(now)")"

compile missing-package -g
report "missing-package compile after install (needs -g): ok"
report "final size: $(size_of "$TEX_ROOT")"
