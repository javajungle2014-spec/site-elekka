#!/usr/bin/env python3
"""
Génère des copies JPEG optimisées des photos produits pour les flux marchands
(ChatGPT, Google Shopping) : mêmes images, mêmes dimensions, 5 à 10 fois plus légères.

  public/products/<chemin>.png  →  public/feed-images/<chemin>.jpg

À relancer après chaque ajout ou remplacement de photo produit :
  python3 scripts/build-feed-images.py
Le test du flux (npm run test:feed) signale toute photo sans copie JPEG.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC, DST = ROOT / "public" / "products", ROOT / "public" / "feed-images"
created = skipped = 0
for src in sorted(SRC.rglob("*")):
    if src.suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp"}:
        continue
    out = DST / src.relative_to(SRC).with_suffix(".jpg")
    if out.exists() and out.stat().st_mtime >= src.stat().st_mtime:
        skipped += 1
        continue
    out.parent.mkdir(parents=True, exist_ok=True)
    img = Image.open(src)
    if img.mode in ("RGBA", "LA", "P"):
        img = img.convert("RGBA")
        bg = Image.new("RGB", img.size, (255, 255, 255))
        bg.paste(img, mask=img.split()[-1])
        img = bg
    else:
        img = img.convert("RGB")
    img.save(out, "JPEG", quality=86, optimize=True, progressive=True)
    created += 1
print(f"{created} image(s) générée(s), {skipped} déjà à jour → {DST.relative_to(ROOT)}")
