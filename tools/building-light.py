"""Seat every building painting in the Dome's light (art packs 01-02, public/sprites/buildings/painted/).

The buildings were painted one by one on empty backgrounds, so on the deck they can look pasted on. This pass lights
each one as if it stood in the dome, from its own pixels only, and changes nothing else about it:

  sea light   the tops facing the glass catch a faint cyan from the ocean above, strongest at the top
  rim         edges facing up and toward the glass pick up a thin cyan edge light, as polished metal under water would
  lamplight   the lower walls take a little warm gold bounced off the lit deck
  contact     the very base darkens where it meets the deck (ambient occlusion), so it sits on the stone

The unlit paintings are kept in assets/art/buildings_unlit/ and are what this reads, so running it twice changes
nothing. Run: python3 tools/building-light.py [--preview name ...]
"""
import glob
import os
import sys

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets/art/buildings_unlit')
OUT = os.path.join(ROOT, 'public/sprites/buildings/painted')
SEA, WARM = np.array([255, 205, 95], np.float32) / 255, np.array([110, 190, 255], np.float32) / 255  # BGR


def screen(base, col, k):
    return 1 - (1 - base) * (1 - col * k[..., None])


def light(rgba):
    bgr = rgba[..., :3].astype(np.float32) / 255
    a = rgba[..., 3].astype(np.float32) / 255
    h, w = a.shape
    solid = a > 0.5
    rows = np.where(solid.any(1))[0]
    if not len(rows):
        return rgba
    top, bot = rows[0], rows[-1]
    yn = np.clip((np.arange(h, dtype=np.float32) - top) / max(bot - top, 1), 0, 1)[:, None] * np.ones((1, w), np.float32)
    # sea light from above
    out = screen(bgr, SEA, 0.1 * (1 - yn) ** 1.6)
    # warm bounce on the lower walls
    s = np.clip((yn - 0.55) / 0.4, 0, 1)
    out = screen(out, WARM, 0.06 * s * s * (3 - 2 * s))
    # rim: just inside an edge whose outside lies up or up-left (toward the glass)
    ab = cv2.GaussianBlur(a, (0, 0), 1.6)
    gy = cv2.Sobel(ab, cv2.CV_32F, 0, 1, ksize=3)
    gx = cv2.Sobel(ab, cv2.CV_32F, 1, 0, ksize=3)
    facing = np.clip((gy * 0.85 + gx * 0.45) * 2.2, 0, 1)      # alpha rises downward/rightward: the edge faces up-left
    inner = np.clip(a * (1 - cv2.erode(a, np.ones((5, 5), np.uint8))) * 1.6, 0, 1)
    out = screen(out, SEA, 0.45 * facing * inner * (1 - 0.6 * yn))
    # contact: darken toward the lowest solid pixel of each column
    low = np.where(solid.any(0), h - 1 - np.argmax(solid[::-1], 0), -1).astype(np.float32)
    d = (low[None, :] - np.arange(h, dtype=np.float32)[:, None]) / max(bot - top, 1)
    ao = 1 - 0.38 * np.exp(-np.clip(d, 0, None) / 0.04) * (low[None, :] >= 0)
    out *= ao[..., None]
    res = rgba.copy()
    res[..., :3] = np.clip(out * 255 + 0.5, 0, 255).astype(np.uint8)
    return res


def main():
    files = sorted(glob.glob(os.path.join(SRC, '*.webp')))
    prev = sys.argv[sys.argv.index('--preview') + 1:] if '--preview' in sys.argv else None
    for f in files:
        name = os.path.basename(f)[:-5]
        if prev is not None and name not in prev:
            continue
        rgba = cv2.imread(f, cv2.IMREAD_UNCHANGED)
        lit = light(rgba)
        if prev is not None:
            pair = np.concatenate([rgba, lit], 1)
            bg = np.full(pair.shape[:2] + (3,), (110, 92, 78), np.uint8)  # deck-ish slate behind
            al = pair[..., 3:4].astype(np.float32) / 255
            cv2.imwrite(f'/tmp/lit_{name}.jpg', (pair[..., :3] * al + bg * (1 - al)).astype(np.uint8))
        else:
            cv2.imwrite(os.path.join(OUT, name + '.webp'), lit, [cv2.IMWRITE_WEBP_QUALITY, 90])


if __name__ == '__main__':
    main()
