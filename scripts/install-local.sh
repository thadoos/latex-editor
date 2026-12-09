#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

PRODUCT_NAME="$(sed -n 's/^productName: //p' electron-builder.yml)"
if [[ -z "$PRODUCT_NAME" ]]; then
  echo "productName missing from electron-builder.yml" >&2
  exit 1
fi

case "$(uname -m)" in
  arm64) SOURCE_APP="release/mac-arm64/$PRODUCT_NAME.app" ;;
  x86_64) SOURCE_APP="release/mac/$PRODUCT_NAME.app" ;;
  *) echo "Unsupported architecture: $(uname -m)" >&2; exit 1 ;;
esac

if [[ ! -d "$SOURCE_APP" ]]; then
  echo "No build at $SOURCE_APP. Run npm run dist:local first." >&2
  exit 1
fi

INSTALLED_APP="/Applications/$PRODUCT_NAME.app"
INSTALLED_BINARY="$INSTALLED_APP/Contents/MacOS/$PRODUCT_NAME"

if pgrep -qf "$INSTALLED_BINARY"; then
  echo "Quitting running $PRODUCT_NAME"
  pkill -f "$INSTALLED_BINARY"
  for _ in $(seq 1 50); do
    pgrep -qf "$INSTALLED_BINARY" || break
    sleep 0.1
  done
  if pgrep -qf "$INSTALLED_BINARY"; then
    echo "$PRODUCT_NAME did not quit within 5s; close it and retry." >&2
    exit 1
  fi
fi

rm -rf "$INSTALLED_APP"
ditto "$SOURCE_APP" "$INSTALLED_APP"
echo "Installed $INSTALLED_APP"
open "$INSTALLED_APP"
