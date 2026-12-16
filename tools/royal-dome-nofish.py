"""Take the painted sea life out of the Royal Dome's water (the game's own fish, sharks, rays and jellyfish swim there).

Reads assets/art/royal_dome_approved.png, writes assets/art/royal_dome_nofish.png (tools/royal-dome.py makes the game's
pictures from it). Only open water behind the glass changes; ribs, frame, seabed and coral are never touched.

1. Find the creatures: in open water above the seabed, compact shapes darker than the water round them or of another
   colour (fish, sharks, rays, jellyfish), plus the listed big ones and the jellyfish glows, each widened a little.
2. Fill them with OpenCV's frequency-selective reconstruction (xphoto FSR), which carries the water's ripples and light
   rays on through the hole.
3. Where a fill came out greyish or off-colour (near the frame), set it to the colour of the open water round it,
   keeping the fill's fine ripples.

Slow (about 9 minutes). Run: python3 tools/royal-dome-nofish.py
"""
import os

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets/art/royal_dome_approved.png')
OUT = os.path.join(ROOT, 'assets/art/royal_dome_nofish.png')
SEABED = 262   # painting y where the seabed (ruins, coral) starts behind the glass
# the big creatures and the jellyfish glows, as ellipses [cx, cy, rx, ry] (painting px)
FISH = [
    (50, 45, 40, 32), (1158, 50, 40, 38), (255, 101, 17, 12), (20, 107, 20, 20), (951, 113, 28, 18), (676, 134, 10, 8),
    (395, 137, 8, 7), (125, 143, 22, 12), (722, 149, 30, 17), (822, 150, 15, 6), (1077, 150, 23, 11), (490, 154, 26, 8),
    (1090, 174, 16, 13), (112, 175, 16, 13), (216, 180, 24, 13), (801, 186, 16, 9), (1021, 198, 56, 27), (210, 207, 15, 9),
    (330, 207, 12, 13), (757, 214, 56, 26), (487, 216, 15, 9), (680, 219, 12, 13), (395, 225, 8, 12), (460, 233, 20, 10),
    (643, 236, 14, 8), (1044, 243, 22, 10), (741, 254, 28, 15), (145, 193, 12, 12), (187, 224, 12, 11),
]


def open_water(im):
    """1 where the picture shows only water behind the glass (fish-sized holes filled), above the seabed."""
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    Hh, S, V = hsv[..., 0].astype(int), hsv[..., 1].astype(int), hsv[..., 2].astype(int)
    w = ((Hh >= 88) & (Hh <= 125) & (S > 120) & (V > 90)).astype(np.uint8)
    w[300:] = 0
    holes = (1 - w).astype(np.uint8)
    holes[300:] = 0
    n, lab, st, _ = cv2.connectedComponentsWithStats(holes, connectivity=8)
    w[np.isin(lab, [i for i in range(1, n) if st[i, 4] < 400 and st[i, 2] < 70 and st[i, 3] < 40])] = 1
    return cv2.erode(w, np.ones((3, 3), np.uint8))


def creature_mask(im, water):
    H, W = im.shape[:2]
    lab = cv2.cvtColor(im, cv2.COLOR_BGR2LAB)
    d = lab.astype(np.float32) - cv2.medianBlur(lab, 31).astype(np.float32)
    cand = (((d[..., 0] < -14) | (np.hypot(d[..., 1], d[..., 2]) > 18)) & (water > 0)).astype(np.uint8)
    cand[SEABED:] = 0
    cand[:105] = 0
    cand = cv2.morphologyEx(cand, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    n, lab2, st, _ = cv2.connectedComponentsWithStats(cand)
    m = np.zeros((H, W), np.uint8)
    for i in range(1, n):
        _, _, bw, bh, a = st[i]
        if 6 <= a <= 900 and bw < 70 and bh < 40 and a > 0.3 * bw * bh:
            m[lab2 == i] = 1
    for cx, cy, rx, ry in FISH:
        e = np.zeros((H, W), np.uint8)
        cv2.ellipse(e, (cx, cy), (rx + 6, ry + 5), 0, 0, 360, 1, -1)
        m |= e & (water > 0)
    return cv2.dilate(m, np.ones((5, 5), np.uint8)) & cv2.dilate(water, np.ones((3, 3), np.uint8))


def main():
    im = cv2.imread(SRC, cv2.IMREAD_COLOR)
    water = open_water(im)
    m = creature_mask(im, water)
    out = im.copy()
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    for i in range(1, n):
        x, y, bw, bh, _ = st[i]
        p = 24
        x0, y0, x1, y1 = max(0, x - p), max(0, y - p), min(im.shape[1], x + bw + p), min(im.shape[0], y + bh + p)
        src = out[y0:y1, x0:x1].copy()
        valid = np.where(lab[y0:y1, x0:x1] == i, 0, 255).astype(np.uint8)
        dst = np.zeros_like(src)
        cv2.xphoto.inpaint(src, valid, dst, cv2.xphoto.INPAINT_FSR_BEST)
        out[y0:y1, x0:x1] = np.where(valid[..., None] == 0, dst, src)
    # colour repair: off-colour fills take the open water's colour round them, keeping their fine ripples
    lab_o = cv2.cvtColor(out, cv2.COLOR_BGR2LAB).astype(np.float32)
    lab_i = cv2.cvtColor(im, cv2.COLOR_BGR2LAB).astype(np.float32)
    w = ((m == 0) & (water > 0)).astype(np.float32)
    ref = cv2.GaussianBlur(lab_i * w[..., None], (0, 0), 14) / (cv2.GaussianBlur(w, (0, 0), 14)[..., None] + 1e-4)
    sat, rsat = np.hypot(lab_o[..., 1] - 128, lab_o[..., 2] - 128), np.hypot(ref[..., 1] - 128, ref[..., 2] - 128)
    dev = np.hypot(lab_o[..., 1] - ref[..., 1], lab_o[..., 2] - ref[..., 2])
    bad = ((m > 0) & ((dev > 8) | (sat < 0.8 * rsat) | (np.abs(lab_o[..., 0] - ref[..., 0]) > 22))).astype(np.uint8)
    bad = cv2.dilate(bad, np.ones((5, 5), np.uint8)) & m
    a = cv2.GaussianBlur(bad.astype(np.float32), (0, 0), 2.5) * (cv2.dilate(m, np.ones((7, 7), np.uint8)) > 0)
    hf = lab_o[..., 0] - cv2.GaussianBlur(lab_o[..., 0], (0, 0), 2)
    new = ref.copy()
    new[..., 0] = ref[..., 0] + np.clip(hf, -12, 12) * 0.6
    res = lab_o * (1 - a[..., None]) + new * a[..., None]
    cv2.imwrite(OUT, cv2.cvtColor(np.clip(res, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR))


if __name__ == '__main__':
    main()
