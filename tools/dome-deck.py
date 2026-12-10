#!/usr/bin/env python3
"""Make the Dome floor painting game-sized.

The painting is delivered as four layers of one size (about 4400 x 3800, aspect 5920 : 5090): the flattened picture,
the far glass wall on transparency, the floor on transparency, and the light strips on black. From them this writes
three files into public/sprites/dome/:

  deck.webp         the flattened painting, 2960 px wide (half a ground unit per pixel: sharp at the default zoom,
                    and small enough for a phone to hold in memory)
  deck_lights.webp  the light strips with a soft bloom, on black and only where the floor is, 1480 px wide. The game
                    blends it over the painting ("screen") and lets it breathe.
  deck_water.webp   a mask of the open water seen through the glass panes, so sea life swims behind the trusses.

Usage: tools/dome-deck.py <flattened> <wall> <lights> <floor>
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / 'public' / 'sprites' / 'dome'
FULL = (2960, 2545)      # the painting in the game
HALF = (1480, 1273)      # the lights and the mask
MASK_ROWS = 400          # the glass wall ends above this row of the half-size mask


def main(flat: str, wall: str, lights: str, floor: str) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    Image.open(flat).convert('RGB').resize(FULL, Image.LANCZOS).save(OUT / 'deck.webp', quality=84, method=6)

    # Lights: crush the blacks so the blend adds nothing where there is no light, keep them off the wall, add bloom.
    on_floor = np.array(Image.open(floor).convert('RGBA').resize(HALF, Image.LANCZOS))[..., 3].astype(np.float32) / 255
    li = np.array(Image.open(lights).convert('RGB').resize(HALF, Image.LANCZOS)).astype(np.float32)
    li = np.clip((li - 26) * 1.25, 0, 255) * cv2.erode(on_floor, np.ones((9, 9)))[..., None]
    li = np.clip(li + cv2.GaussianBlur(li, (0, 0), 5) * .9, 0, 255)
    Image.fromarray(li.astype(np.uint8)).save(OUT / 'deck_lights.webp', quality=80, method=6)

    # Water: behind the glass the picture is saturated blue; the steel trusses are grey.
    w = np.array(Image.open(wall).convert('RGBA').resize(HALF, Image.LANCZOS))
    hsv = cv2.cvtColor(w[..., :3], cv2.COLOR_RGB2HSV).astype(np.float32)
    m = ((hsv[..., 1] > 148) & (hsv[..., 2] > 36) & (w[..., 3] > 200)).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m)
    panes = np.zeros_like(m)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] > 1500:
            panes[lab == i] = 1
    alpha = cv2.GaussianBlur(cv2.erode(panes, np.ones((3, 3), np.uint8)).astype(np.float32) * 255, (0, 0), 1.2)
    out = np.full((MASK_ROWS, HALF[0], 4), 255, np.uint8)
    out[..., 3] = alpha[:MASK_ROWS].astype(np.uint8)
    Image.fromarray(out).save(OUT / 'deck_water.webp', lossless=True, method=6)
    print('wrote', *(p.name for p in sorted(OUT.glob('deck*.webp'))))


if __name__ == '__main__':
    if len(sys.argv) != 5:
        sys.exit(__doc__)
    main(*sys.argv[1:])
