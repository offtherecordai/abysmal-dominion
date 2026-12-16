"""Take the painted fish out of the Royal Dome's water (the game's own fish, sharks and rays swim there instead).

Reads assets/art/royal_dome_approved.png, writes assets/art/royal_dome_nofish.png (tools/royal-dome.py makes the game's
pictures from it). Only the fish change: inside each ellipse below, the open-water pixels that differ from the water round
them are filled with the water's colour from round them, and the ripple texture of open water nearby is laid back on
top, so no smooth patch shows. Ribs, frame and seabed that cross a fish are never touched. Everything outside the ellipses is untouched.

Run: python3 tools/royal-dome-nofish.py [--preview out.jpg]
"""
import os
import sys

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets/art/royal_dome_approved.png')
OUT = os.path.join(ROOT, 'assets/art/royal_dome_nofish.png')
# each painted fish as an ellipse [cx, cy, rx, ry] (painting px), top to bottom
FISH = [
    (50, 45, 40, 32), (1158, 50, 40, 38), (255, 101, 17, 12), (20, 107, 20, 20), (951, 113, 28, 18), (676, 134, 10, 8),
    (395, 137, 8, 7), (125, 143, 22, 12), (722, 149, 30, 17), (822, 150, 15, 6), (1077, 150, 23, 11), (490, 154, 26, 8),
    (1090, 174, 16, 13), (112, 175, 16, 13), (216, 180, 24, 13), (801, 186, 16, 9), (1021, 198, 56, 27), (210, 207, 15, 9),
    (330, 207, 12, 13), (757, 214, 56, 26), (487, 216, 15, 9), (680, 219, 12, 13), (395, 225, 8, 12), (460, 233, 20, 10),
    (643, 236, 14, 8), (1044, 243, 22, 10), (741, 254, 28, 15),
]


def open_water(im):
    """1 where the picture shows only water behind the glass: saturated blue (fish included, ribs, frame and seabed
    not), above the railing."""
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    Hh, S, V = hsv[..., 0].astype(int), hsv[..., 1].astype(int), hsv[..., 2].astype(int)
    w = ((Hh >= 88) & (Hh <= 125) & (S > 120) & (V > 90)).astype(np.uint8)
    w[300:] = 0
    # fill the fish-sized holes, then keep a pixel clear of anything else
    holes = (1 - w).astype(np.uint8)
    holes[300:] = 0
    n, lab, st, _ = cv2.connectedComponentsWithStats(holes, connectivity=8)
    w[np.isin(lab, [i for i in range(1, n) if st[i, 4] < 400 and st[i, 2] < 70 and st[i, 3] < 40])] = 1
    # the frame and ribs: long thin non-water shapes; the rest of the non-water is left out by the colour test
    return cv2.erode(w, np.ones((3, 3), np.uint8))


def ellipse_mask(shape, cx, cy, rx, ry):
    m = np.zeros(shape, np.uint8)
    cv2.ellipse(m, (cx, cy), (rx, ry), 0, 0, 360, 255, -1)
    return m


def main():
    im = cv2.imread(SRC, cv2.IMREAD_COLOR)
    H, W = im.shape[:2]
    water = open_water(im)
    # the fish themselves: inside each ellipse, open-water pixels that differ from the water round them
    L = cv2.cvtColor(im, cv2.COLOR_BGR2LAB).astype(np.float32)
    bgL = cv2.medianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2LAB), 31).astype(np.float32)
    differ = (np.abs(L - bgL)[..., 0] > 9) | (np.hypot(*(L - bgL)[..., 1:].transpose(2, 0, 1)) > 10)
    zone = np.zeros((H, W), np.uint8)
    for cx, cy, rx, ry in FISH:
        cv2.ellipse(zone, (cx, cy), (rx + 4, ry + 3), 0, 0, 360, 1, -1)
    hole = (zone > 0) & (water > 0) & differ
    hole = cv2.dilate(hole.astype(np.uint8), np.ones((5, 5), np.uint8)) & zone & water
    # the water's colour across each hole: filled in from round it (smooth), then the ripples laid back on top,
    # taken from open water nearby so the fill has the same texture as the water round it
    base = cv2.inpaint(im, hole * 255, 7, cv2.INPAINT_TELEA).astype(np.float32)
    hf = im.astype(np.float32) - cv2.GaussianBlur(im, (0, 0), 2.5).astype(np.float32)
    tex = np.zeros_like(hf)
    for cx, cy, rx, ry in FISH:
        bw, bh = 2 * rx + 20, 2 * ry + 16
        bx0, by0 = max(0, cx - bw // 2), max(0, cy - bh // 2)
        bw, bh = min(bw, W - bx0), min(bh, H - by0)
        best = None
        for dx in range(-4 * bw, 4 * bw + 1, max(4, bw // 3)):
            for dy in range(-2 * bh, 2 * bh + 1, max(3, bh // 3)):
                x0, y0 = bx0 + dx, by0 + dy
                if (abs(dx) < bw and abs(dy) < bh) or x0 < 0 or y0 < 0 or x0 + bw > W or y0 + bh > 290:
                    continue
                if water[y0:y0 + bh, x0:x0 + bw].mean() < 0.995 or zone[y0:y0 + bh, x0:x0 + bw].any():
                    continue
                d = dx * dx + dy * dy
                if best is None or d < best[0]:
                    best = (d, x0, y0)
        if best:
            _, x0, y0 = best
            tex[by0:by0 + bh, bx0:bx0 + bw] = np.where(hole[by0:by0 + bh, bx0:bx0 + bw, None] > 0, hf[y0:y0 + bh, x0:x0 + bw], tex[by0:by0 + bh, bx0:bx0 + bw])
    a = cv2.GaussianBlur(hole.astype(np.float32), (0, 0), 1.2)[..., None]
    out = np.clip(im * (1 - a) + (base + tex) * a, 0, 255).astype(np.uint8)
    cv2.imwrite(OUT, out)
    if '--preview' in sys.argv:
        p = sys.argv[sys.argv.index('--preview') + 1]
        cv2.imwrite(p, np.vstack([im[0:300], out[0:300]]), [cv2.IMWRITE_JPEG_QUALITY, 92])


if __name__ == '__main__':
    main()
