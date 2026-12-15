"""The Royal Dome's pictures for the game, from the approved artwork (assets/art/royal_dome_approved.png, 1122 x 1402).

Writes public/sprites/dome/royal/:
  floor.webp        the artwork itself, near-lossless
  floor@2x.webp     the artwork at twice the size for sharp phone screens: resampled (Lanczos) with a light unsharp
                    mask, nothing redrawn. A painting delivered at 2244 x 2804 replaces this with the real thing.
  glass-mask.webp   where the ocean shows through the glass, so fish swim behind the glass and never over the ribs,
                    the rim or the deck: the area above the railing, keeping the saturated water and leaving out the
                    ribs, studs and ornaments (less saturated) and anything not in that area

Positions in the painting are in src/ui/domeart.ts. Run: python3 tools/royal-dome.py
"""
import os

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets/art/royal_dome_approved.png')
OUT = os.path.join(ROOT, 'public/sprites/dome/royal')
# the top of the railing round the deck: everything above it is glass, ribs and ocean
RAIL = [(0, 0), (1122, 0), (1122, 505), (1062, 462), (960, 422), (830, 388), (560, 378), (300, 388), (160, 422), (60, 462), (0, 505)]


def main():
    os.makedirs(OUT, exist_ok=True)
    im = cv2.imread(SRC, cv2.IMREAD_COLOR)
    h, w = im.shape[:2]
    cv2.imwrite(os.path.join(OUT, 'floor.webp'), im, [cv2.IMWRITE_WEBP_QUALITY, 96])
    big = cv2.resize(im, (w * 2, h * 2), interpolation=cv2.INTER_LANCZOS4)
    soft = cv2.GaussianBlur(big, (0, 0), 1.3)
    big = cv2.addWeighted(big, 1.35, soft, -0.35, 0)
    cv2.imwrite(os.path.join(OUT, 'floor@2x.webp'), big, [cv2.IMWRITE_WEBP_QUALITY, 90])
    # the glass
    S = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)[..., 1].astype(int)
    reg = np.zeros((h, w), np.uint8)
    cv2.fillPoly(reg, [np.array(RAIL, np.int32)], 1)
    m = ((S > 205) & (reg > 0)).astype(np.uint8)
    # fill the small holes the painted fish and specks leave; the ribs are long and stay out
    holes = (1 - m).astype(np.uint8)
    holes[reg == 0] = 0
    n, lab, st, _ = cv2.connectedComponentsWithStats(holes, connectivity=8)
    m[np.isin(lab, [i for i in range(1, n) if st[i, 4] < 260])] = 1
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    a = (cv2.GaussianBlur(m.astype(np.float32), (0, 0), 0.9) * 255).astype(np.uint8)
    cv2.imwrite(os.path.join(OUT, 'glass-mask.webp'), np.dstack([np.full_like(a, 255)] * 3 + [a]), [cv2.IMWRITE_WEBP_QUALITY, 101])


if __name__ == '__main__':
    main()
