#!/usr/bin/env python3
"""
Convert every PNG under public/sprites to WebP (same pixel size, same transparency) and delete the PNG.

    python3 tools/sprites-webp.py

The game asks for sprites as .webp (src/ui/html.ts `sprite()` turns a `.png` key or a bare key into `.webp`), so new
art can be dropped in as a PNG and converted with this script. Quality 90 with full-quality alpha: visually the
same at game sizes, at roughly a fifth of the bytes. App icons (public/icons) stay PNG: the web manifest needs them.
Needs Pillow.
"""
import os
from PIL import Image

before = after = n = 0
for d, _, files in os.walk('public/sprites'):
    for f in sorted(files):
        if not f.lower().endswith('.png'): continue
        src = os.path.join(d, f); dst = src[:-4] + '.webp'
        im = Image.open(src); im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') and ('A' in im.mode or 'transparency' in im.info) else 'RGB')
        im.save(dst, 'WEBP', quality=90, alpha_quality=100, method=6)
        before += os.path.getsize(src); after += os.path.getsize(dst); n += 1
        os.remove(src)
print(f'{n} sprites: {before / 1e6:.2f} MB -> {after / 1e6:.2f} MB')
