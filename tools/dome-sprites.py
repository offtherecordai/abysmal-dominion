#!/usr/bin/env python3
"""
Cuts the Dome's building sprites out of the building concept sheet (21 buildings, 7 x 3, each above a
nameplate) into public/sprites/buildings/dome/<building id>.webp.

For each cell: crop it above its nameplate, paint out the "Lv 1" badge drawn on the platform's front edge,
take away the dark backdrop (everything of its colour that reaches the cell's edge, with a soft, colour-
unmixed rim), and set the building on a square canvas with its platform base at a fixed height, so every
sprite stands on the map the same way. The sheet is drawn at one scale, so the buildings keep their relative
sizes.

Run:  python3 tools/dome-sprites.py path/to/sheet.jpg
Needs: pillow, numpy, scipy, opencv-python-headless
"""
import os
import sys

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'sprites', 'buildings', 'dome')
# The sheet's grid, in its own pixels (2576 x 1438): the middle of each column, and for each row the top of the
# cell and the top edge of its nameplates.
COLS = [239, 589, 940, 1289, 1643, 1992, 2341]
ROWS = [(0, 386), (452, 836), (902, 1300)]
HALF = 175
# The sheet's order, read row by row, and the building each one is.
ORDER = ['magmacore', 'exchanger', 'messhall', 'quarters', 'sickbay', 'kelpfarm', 'quarry',
         'ventrig', 'smeltery', 'vault', 'barracks', 'hullbay', 'spearbay', 'diverbay',
         'goliathbay', 'dome', 'bulkhead', 'subdock', 'hall', 'archive', 'relicbeacon']
CANVAS = 440        # output side, in sheet pixels (no scaling)
BASE_Y = 0.83       # where the platform's lowest edge sits on the canvas
T_BG, T_FG = 16.0, 34.0   # colour distance from the backdrop: below T_BG is backdrop, above T_FG is solid
PLAT_H = 150        # how much of the bottom of a cell the shared platform silhouette covers
ROW_DROP = [7, 0, 2]    # how many pixels lower in its cell each row's platforms sit than the second row's


def hexagon(cx, top, w=60, h=70):
    """The level badge: a pointy-topped hexagon whose bottom tip touches the nameplate."""
    y0, y1 = top - h + 4, top + 4
    q = h / 4
    return np.array([[cx, y0], [cx + w / 2, y0 + q], [cx + w / 2, y1 - q], [cx, y1], [cx - w / 2, y1 - q], [cx - w / 2, y0 + q]], np.int32)


def crop(sheet, cx, y0, y1):
    """One cell above its nameplate, the backdrop colour round it, and the level badge's mask."""
    x0 = cx - HALF
    cell = sheet[y0:y1, x0:cx + HALF].copy()
    h, w = cell.shape[:2]
    badge = np.zeros((h, w), np.uint8)
    cv2.fillPoly(badge, [hexagon(cx - x0, y1 - y0)], 255)
    badge = cv2.dilate(badge, np.ones((7, 7), np.uint8)).astype(bool)
    bg = np.median(np.concatenate([cell[0], cell[:, 0], cell[:, -1]]), axis=0)
    return cell, bg, badge


def by_colour(cell, bg, badge):
    """A first, colour-only cut: solid wherever the picture is not backdrop reaching the cell's edge."""
    dist = np.sqrt(((cell.astype(float) - bg) ** 2).sum(2))
    lab, _ = ndimage.label((dist < T_FG) | badge)
    edge = set(np.unique(np.concatenate([lab[0], lab[:, 0], lab[:, -1], lab[-1]]))) - {0}
    return ~np.isin(lab, list(edge))


def platform(cells):
    """
    The platform every building stands on is the same disc in every cell, and some are as dark as the backdrop,
    so colour alone eats into them. Its silhouette is what most cells agree is solid in the lower part of the
    cell, once the rows are lined up (each row sits a few pixels differently above its nameplates).
    """
    stack = []
    for r, (cell, bg, badge) in enumerate(cells):
        m = np.zeros((PLAT_H, 2 * HALF), bool)
        solid = by_colour(cell, bg, badge)
        drop = ROW_DROP[r // 7]
        m[:PLAT_H - drop] = solid[solid.shape[0] - PLAT_H + drop:]
        stack.append(m)
    vote = np.mean(stack, axis=0) >= 0.5
    vote = ndimage.binary_closing(ndimage.binary_opening(vote, iterations=2), iterations=2)
    # the disc is convex: fill each row from its left edge to its right, which also closes the gap the badges leave
    for row in vote:
        xs = np.where(row)[0]
        if len(xs) > 40: row[xs.min():xs.max() + 1] = True
    return ndimage.binary_erosion(vote, iterations=2)


def mirror_fill(cell, badge, floor):
    """
    Paint out the level badge with the platform's own rim: each badge pixel takes the picture's colour from the
    same height above the platform's lower edge (`floor`, per column), mirrored out past the badge's left and
    right edges and cross-faded between the two.
    """
    out = cell.astype(float).copy()
    h, w = badge.shape
    xs = np.where(badge.any(0))[0]
    m0, m1 = xs.min(), xs.max()
    for x in range(m0, m1 + 1):
        ys = np.where(badge[:, x])[0]
        xl, xr = 2 * m0 - x - 2, 2 * m1 - x + 2
        t = (x - m0) / max(1, m1 - m0)
        for y in ys:
            dy = y - floor[x]
            yl, yr = int(np.clip(floor[xl] + dy, 0, h - 1)), int(np.clip(floor[xr] + dy, 0, h - 1))
            out[y, x] = (1 - t) * cell[yl, xl] + t * cell[yr, xr]
    soft = cv2.GaussianBlur(out.astype(np.float32), (5, 5), 1.2)
    rim = cv2.dilate(badge.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool) & ~ndimage.binary_erosion(badge, iterations=3)
    out[rim] = soft[rim]
    return out.astype(np.uint8)


def cut(cell, bg, badge, plat, drop):
    h, w = cell.shape[:2]
    # the platform's silhouette in this cell, and its lower edge per column
    disc = np.zeros((h, w), bool)
    disc[h - PLAT_H + drop:] = plat[:PLAT_H - drop]
    floor = np.array([np.where(disc[:, x])[0].max() if disc[:, x].any() else h - 1 for x in range(w)])
    filled = mirror_fill(cell, badge, floor)
    # the backdrop: pixels near its colour that reach the cell's edge without crossing the platform
    dist = np.sqrt(((filled.astype(float) - bg) ** 2).sum(2))
    # a badge pixel off the platform is backdrop whatever colour was painted into it
    dist[badge & ~disc] = 0
    near = (dist < T_FG) & ~disc
    lab, _ = ndimage.label(near)
    edge = set(np.unique(np.concatenate([lab[0], lab[:, 0], lab[:, -1], lab[-1]]))) - {0}
    outside = np.isin(lab, list(edge))
    alpha = np.where(outside, np.clip((dist - T_BG) / (T_FG - T_BG), 0, 1), 1.0)
    # drop specks: keep the building and anything of real size (smoke, bubbles)
    solid = alpha > 0.5
    lab2, n = ndimage.label(solid)
    if n > 1:
        sizes = ndimage.sum(solid, lab2, range(1, n + 1))
        keep = np.isin(lab2, [i + 1 for i, s in enumerate(sizes) if s >= 120])
        alpha[solid & ~keep] = 0
    alpha = cv2.GaussianBlur(alpha.astype(np.float32), (3, 3), 0.6)
    # unmix the backdrop out of the soft rim
    a3 = np.maximum(alpha, 1e-3)[..., None]
    rgb = np.clip((filled.astype(float) - (1 - a3) * bg) / a3, 0, 255)
    rgb = np.where(alpha[..., None] > 0.02, rgb, 0)
    return np.dstack([rgb, alpha * 255]).astype(np.uint8)


def place(rgba):
    """Trim to the building and set it on the canvas, centred, with the platform's lowest edge at BASE_Y."""
    a = rgba[..., 3]
    ys, xs = np.where(a > 24)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    mid = rgba.shape[1] // 2
    # the platform's lowest edge: the lowest solid row near the middle of the cell
    cols = a[:, mid - 60:mid + 60] > 128
    base = np.where(cols.any(1))[0].max()
    out = np.zeros((CANVAS, CANVAS, 4), np.uint8)
    dy = int(round(CANVAS * BASE_Y)) - base
    dx = CANVAS // 2 - mid
    sy0, sx0 = max(y0, -dy), max(x0, -dx)
    sy1, sx1 = min(y1, CANVAS - dy), min(x1, CANVAS - dx)
    out[sy0 + dy:sy1 + dy, sx0 + dx:sx1 + dx] = rgba[sy0:sy1, sx0:sx1]
    return out, (sy0 < y0 or sy1 < y1 or sx0 > x0 or sx1 < x1)


def main(path):
    sheet = cv2.cvtColor(cv2.imread(path), cv2.COLOR_BGR2RGB)
    os.makedirs(OUT, exist_ok=True)
    cells = [crop(sheet, cx, y0, y1 - 1) for (y0, y1) in ROWS for cx in COLS]
    plat = platform(cells)
    for i, (cell, bg, badge) in enumerate(cells):
        rgba, clipped = place(cut(cell, bg, badge, plat, ROW_DROP[i // 7]))
        f = os.path.join(OUT, f'{ORDER[i]}.webp')
        Image.fromarray(rgba, 'RGBA').save(f, 'WEBP', quality=88, method=6, exact=False)
        print(f'{ORDER[i]:12s} {os.path.getsize(f):7,d} bytes{"  (clipped)" if clipped else ""}')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'sheet.jpg')
