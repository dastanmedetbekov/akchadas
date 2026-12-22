#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

INSTALL_BASE="${XDG_DATA_HOME:-$HOME/.local/share}/akchadas"
APP_DIR="$INSTALL_BASE/app"
BIN_DIR="$HOME/.local/bin"
APPS_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICON_ROOT="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor"

echo "=================================================="
echo "  akchadas - Linux Desktop Installer"
echo "=================================================="

if [[ ! -f "$PROJECT_DIR/dist/index.html" ]] || [[ "${1:-}" == "--rebuild" ]]; then
  echo "[1/5] Building akchadas frontend..."
  if [[ ! -d "$PROJECT_DIR/node_modules" ]]; then
    npm --prefix "$PROJECT_DIR" install
  fi
  npm --prefix "$PROJECT_DIR" run build
else
  echo "[1/5] Using existing production build in dist/"
fi

echo "[2/5] Installing application files to $APP_DIR..."
mkdir -p "$APP_DIR" "$BIN_DIR" "$APPS_DIR"
rm -rf "$APP_DIR/dist"
cp -r "$PROJECT_DIR/dist" "$APP_DIR/dist"
cp "$PROJECT_DIR/linux/akchadas_desktop.py" "$APP_DIR/akchadas_desktop.py"
cp "$PROJECT_DIR/public/icon.png" "$APP_DIR/icon.png"
chmod +x "$APP_DIR/akchadas_desktop.py"

echo "[3/5] Creating launcher at $BIN_DIR/akchadas..."
cat > "$BIN_DIR/akchadas" <<EOF
#!/usr/bin/env bash
exec python3 "$APP_DIR/akchadas_desktop.py" "\$@"
EOF
chmod +x "$BIN_DIR/akchadas"

echo "[4/5] Installing PNG icons & desktop entry for application search..."
python3 - "$PROJECT_DIR/public/icon.png" "$ICON_ROOT" <<'PYEOF'
import sys
from pathlib import Path
from PIL import Image

src = Path(sys.argv[1])
root = Path(sys.argv[2])
img = Image.open(src).convert("RGBA")
for size in (128, 256, 512):
    out_dir = root / f"{size}x{size}" / "apps"
    out_dir.mkdir(parents=True, exist_ok=True)
    img.resize((size, size), Image.Resampling.LANCZOS).save(out_dir / "akchadas.png", format="PNG")
PYEOF

sed "s|__EXEC_PATH__|$BIN_DIR/akchadas|g" \
  "$PROJECT_DIR/linux/akchadas.desktop.template" > "$APPS_DIR/akchadas.desktop"
chmod 644 "$APPS_DIR/akchadas.desktop"

echo "[5/5] Updating desktop application database..."
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" 2>/dev/null || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "$ICON_ROOT" 2>/dev/null || true
fi

echo ""
echo "[OK] akchadas installed successfully."
echo "   - Search 'akchadas' or 'Бюджет' in your app launcher (Super key)."
echo "   - Or run from terminal: akchadas"
echo "   - Data stored in: $INSTALL_BASE/data.json"
