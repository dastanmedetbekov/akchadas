#!/usr/bin/env bash
set -euo pipefail

INSTALL_BASE="${XDG_DATA_HOME:-$HOME/.local/share}/akchadas"
BIN_FILE="$HOME/.local/bin/akchadas"
DESKTOP_FILE="${XDG_DATA_HOME:-$HOME/.local/share}/applications/akchadas.desktop"
ICON_ROOT="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor"

rm -rf "$INSTALL_BASE/app" "$BIN_FILE" "$DESKTOP_FILE"
for size in 128 256 512; do
  rm -f "$ICON_ROOT/${size}x${size}/apps/akchadas.png"
done

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${XDG_DATA_HOME:-$HOME/.local/share}/applications" 2>/dev/null || true
fi

echo "[OK] akchadas application uninstalled."
echo "   (Your data in $INSTALL_BASE/data.json was preserved.)"
echo "   To remove data as well: rm -rf \"$INSTALL_BASE\""
