#!/usr/bin/env python3
"""
Generate Android launcher & adaptive icon assets from public/icon.png
for the akchadas app (deep obsidian #090F1A background + frosted glass Som icon).
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

PROJECT_DIR = Path(__file__).resolve().parent.parent
SRC_ICON = PROJECT_DIR / "public" / "icon.png"
RES_DIR = PROJECT_DIR / "android" / "app" / "src" / "main" / "res"

BG_HEX = "#090F1A"
LEGACY_SIZES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}
ADAPTIVE_SIZES = {
    "mipmap-mdpi": 108,
    "mipmap-hdpi": 162,
    "mipmap-xhdpi": 216,
    "mipmap-xxhdpi": 324,
    "mipmap-xxxhdpi": 432,
}


def make_round_icon(img: Image.Image) -> Image.Image:
    size = img.size[0]
    mask = Image.new("L", (size * 4, size * 4), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
    mask = mask.resize((size, size), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def main():
    if not SRC_ICON.exists():
        print(f"ERROR: Source icon not found at {SRC_ICON}", file=sys.stderr)
        sys.exit(1)
    if not RES_DIR.exists():
        print(f"ERROR: Android res directory not found at {RES_DIR}", file=sys.stderr)
        sys.exit(1)

    base = Image.open(SRC_ICON).convert("RGBA")

    # Legacy & round launcher icons
    for folder, size in LEGACY_SIZES.items():
        d = RES_DIR / folder
        d.mkdir(parents=True, exist_ok=True)
        resized = base.resize((size, size), Image.Resampling.LANCZOS)
        resized.save(d / "ic_launcher.png", format="PNG")
        make_round_icon(resized).save(d / "ic_launcher_round.png", format="PNG")

    # Adaptive icon foreground (scaled to 68% centered so masks never clip the Som symbol)
    for folder, size in ADAPTIVE_SIZES.items():
        d = RES_DIR / folder
        d.mkdir(parents=True, exist_ok=True)
        canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        inner_size = int(round(size * 0.68))
        # Subtle rounded corners on the inner art to blend seamlessly into #090F1A
        fg = base.resize((inner_size, inner_size), Image.Resampling.LANCZOS)
        offset = (size - inner_size) // 2
        # Soft circular/squircle feather? No, keep solid square background matches #090F1A cleanly
        canvas.paste(fg, (offset, offset), fg)
        canvas.save(d / "ic_launcher_foreground.png", format="PNG")

    # Adaptive icon background color
    values_dir = RES_DIR / "values"
    values_dir.mkdir(parents=True, exist_ok=True)
    bg_xml = values_dir / "ic_launcher_background.xml"
    bg_xml.write_text(
        f'<?xml version="1.0" encoding="utf-8"?>\n'
        f'<resources>\n'
        f'    <color name="ic_launcher_background">{BG_HEX}</color>\n'
        f'</resources>\n',
        encoding="utf-8",
    )

    print("Android launcher and adaptive icons generated from public/icon.png")


if __name__ == "__main__":
    main()
