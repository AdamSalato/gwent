#!/usr/bin/env python3
"""
Erzeugt kleine WebP-Vorschaubilder für alle Karten (images/cards/) und
komprimierte Kartenrücken. Danach lädt das Spiel ~95 % weniger Bilddaten.

Aufruf (im Projektordner):  python3 tools/make_thumbs.py
Benötigt: Pillow  (pip install pillow)
Wird auch automatisch von .github/workflows/pages.yml ausgeführt.
"""
import os, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "images", "sm")
DST = os.path.join(ROOT, "images", "cards")
ICONS = os.path.join(ROOT, "images", "icons")
W, H = 248, 356          # Kartengröße (Verhältnis wie das Original 309x444)
QUALITY = 74

def fit(im, w, h):
    im = im.convert("RGB")
    r = max(w / im.width, h / im.height)
    im = im.resize((max(w, round(im.width * r)), max(h, round(im.height * r))), Image.LANCZOS)
    left = (im.width - w) // 2
    return im.crop((left, 0, left + w, h))

def main():
    os.makedirs(DST, exist_ok=True)
    n = before = after = 0
    for name in sorted(os.listdir(SRC)):
        if not name.lower().endswith((".jpg", ".jpeg", ".png")):
            continue
        src = os.path.join(SRC, name)
        dst = os.path.join(DST, os.path.splitext(name)[0] + ".webp")
        if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src):
            continue
        with Image.open(src) as im:
            fit(im, W, H).save(dst, "WEBP", quality=QUALITY, method=6)
        n += 1
        before += os.path.getsize(src)
        after += os.path.getsize(dst)
    # Kartenrücken
    for name in os.listdir(ICONS):
        if name.startswith("deck_back_") and name.endswith(".jpg"):
            dst = os.path.join(DST, "back_" + name[len("deck_back_"):-4] + ".webp")
            with Image.open(os.path.join(ICONS, name)) as im:
                fit(im, 200, 300).save(dst, "WEBP", quality=70, method=6)
    with open(os.path.join(ROOT, "javascript", "thumbs.js"), "w", encoding="utf-8") as f:
        f.write("// automatisch erzeugt von tools/make_thumbs.py\nwindow.GWENT_THUMBS = true;\n")
    if n:
        print(f"{n} Vorschaubilder erzeugt: {before/1e6:.1f} MB -> {after/1e6:.1f} MB")
    else:
        print("Alle Vorschaubilder sind aktuell.")

if __name__ == "__main__":
    sys.exit(main())
