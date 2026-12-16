"""The dome residents' sprite sheets, made ready for the game (src/ui/residents.ts draws them).

Reads the art team's sheets (assets/art/residents/<role>_<walk|idle|work>.webp, cells 192 x 256, soles on y = 248,
body centred on x = 96):
  walk  5 rows (S, SE, E, NE, N) x 8 frames, one full two-step cycle per row
  idle  5 rows (S, SE, E, NE, N) x 4 frames, a gentle standing loop
  work  1 row (facing NE, toward a building) x 8 frames
The other three directions (SW, W, NW) are the game's mirror images of SE, E and NE.

Fixes made here, so the game shows clean, matching pictures:
  - leftover background: the light fringe round the worker's standing frames, and the white patches left between
    the legs in the worker's and engineer's working frames, are taken out
  - colour: where a standing or working sheet came out in different colours from the same character's walk (the
    diver's, medic's and guard's standing sheets; the medic's and guard's working sheets), it is matched to the walk
    (Lab mean and spread of the painted pixels, direction by direction), so stopping does not change the colours
  - the worker's walk: the last frame toward the camera (S and SE) has the case in the other hand, and the last frame
    away to the right (NE, revision 2) has the near leg stretched out of shape; the frame before is shown twice instead
  - the diver's standing frames (revision 2) drift up to 6 px sideways; each is lined up on the body

Writes public/sprites/dome/painted/life/crew-<role>.<hash>.webp: cells 96 x 128 (half size: sharp at the dome's
nearest zoom on a phone, light enough for slow ones), 8 columns x 9 rows:
  rows 0-4  walk S, SE, E, NE, N (8 frames)
  rows 5-7  idle: S | SE, E | NE, N | (empty)  (4 frames each, two directions to a row)
  row  8    work facing NE (8 frames)
Names carry a hash of the contents so phones fetch a changed sheet (src/ui/crewfiles.json lists them).

Run: python3 tools/resident-sheets.py
"""
import glob
import hashlib
import json
import os

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets/art/residents')
OUT = os.path.join(ROOT, 'public/sprites/dome/painted/life')
ROLES = ['engineer', 'medic', 'diver', 'guard', 'scientist', 'worker']
SW, SH = 192, 256          # the art team's cells
CW, CH = 96, 128           # the game's cells
COLS, ROWS = 8, 9

# what each sheet needs (see the notes at the top)
FRINGE = {('worker', 'idle')}
PATCHES = {('worker', 'work'), ('engineer', 'work')}
MATCH = {('diver', 'idle'), ('medic', 'idle'), ('guard', 'idle'), ('medic', 'work'), ('guard', 'work')}
REPEAT = {('worker', 0): {7: 6}, ('worker', 1): {7: 6}, ('worker', 3): {7: 6}}   # (role, walk row): {frame: shown instead}
REGISTER = {('diver', 'idle')}   # frames lined up on the body, so standing does not sway sideways


def load(role, kind):
    return np.array(Image.open(os.path.join(SRC, f'{role}_{kind}.webp')).convert('RGBA'))


def cell(sheet, row, col):
    return sheet[row * SH:(row + 1) * SH, col * SW:(col + 1) * SW].copy()


def take_fringe(c):
    """The light rim left round the figure by the background removal: off, with the outline eased in 2 px."""
    a = c[..., 3] > 0
    inner = ndimage.binary_erosion(a, iterations=2)
    rim = a & ~inner
    rgb = c[..., :3].astype(int)
    light = (rgb.min(2) > 150) & (rgb.max(2) - rgb.min(2) < 40)
    c[rim & light, 3] = 0
    # soften what is left of the edge by one pixel
    edge = (c[..., 3] > 0) & ~ndimage.binary_erosion(c[..., 3] > 0)
    c[edge, 3] = (c[edge, 3] * 0.55).astype(np.uint8)
    return c


def take_patches(c):
    """Flat white patches of background left inside the figure (between the legs): any sizeable white blob."""
    rgb = c[..., :3].astype(int)
    white = (c[..., 3] > 0) & (rgb.min(2) > 205) & (rgb.max(2) - rgb.min(2) < 22)
    lab, n = ndimage.label(white)
    if n:
        sizes = ndimage.sum(white, lab, range(1, n + 1))
        big = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= 60])
        big = ndimage.binary_dilation(big, iterations=1) & (c[..., 3] > 0) & (rgb.min(2) > 175)
        c[big, 3] = 0
    return c


def match(c, ref):
    """c's painted colours (Lab mean and spread) brought to ref's."""
    m, rm = c[..., 3] > 128, ref[..., 3] > 128
    if m.sum() < 50 or rm.sum() < 50:
        return c
    sl = cv2.cvtColor(np.ascontiguousarray(c[..., :3]), cv2.COLOR_RGB2LAB).astype(np.float32)
    rl = cv2.cvtColor(np.ascontiguousarray(ref[..., :3]), cv2.COLOR_RGB2LAB).astype(np.float32)
    for k in range(3):
        sm, ss = sl[..., k][m].mean(), sl[..., k][m].std() + 1e-3
        rmn, rs = rl[..., k][rm].mean(), rl[..., k][rm].std() + 1e-3
        sl[..., k] = (sl[..., k] - sm) * (rs / ss) + rmn
    c[..., :3] = cv2.cvtColor(np.clip(sl, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB)
    return c


def body_x(c):
    """Across-the-picture centre of the upper body (head and shoulders: the top 35% of the figure)."""
    m = c[..., 3] > 40
    ys = np.where(m.any(1))[0]
    top = m[ys[0]:ys[0] + int((ys[-1] - ys[0]) * 0.35)]
    return np.where(top)[1].mean()


def shift_x(c, dx):
    out = np.zeros_like(c)
    if dx > 0:
        out[:, dx:] = c[:, :-dx]
    elif dx < 0:
        out[:, :dx] = c[:, -dx:]
    else:
        out = c
    return out


def row_strip(sheet, row, n):
    return np.concatenate([cell(sheet, row, i) for i in range(n)], 1)


def half(c):
    """Down to the game's cell, with the colour weighted by coverage (no dark or light edges)."""
    h = np.array(Image.fromarray(c, 'RGBA').convert('RGBa').resize((CW, CH), Image.LANCZOS).convert('RGBA'))
    h[h[..., 3] < 10] = 0     # faint specks round the figure: nothing to see, but they cost bytes
    return h


def build(role):
    walk, idle, work = load(role, 'walk'), load(role, 'idle'), load(role, 'work')
    out = np.zeros((ROWS * CH, COLS * CW, 4), np.uint8)

    def put(c, row, col):
        out[row * CH:(row + 1) * CH, col * CW:(col + 1) * CW] = half(c)

    for d in range(5):
        fix = REPEAT.get((role, d), {})
        for f in range(8):
            put(cell(walk, d, fix.get(f, f)), d, f)
    for d in range(5):
        ref = row_strip(walk, d, 8)
        mid = np.median([body_x(cell(idle, d, f)) for f in range(4)])
        for f in range(4):
            c = cell(idle, d, f)
            if (role, 'idle') in REGISTER:
                c = shift_x(c, int(round(mid - body_x(c))))
            if (role, 'idle') in FRINGE:
                c = take_fringe(c)
            if (role, 'idle') in MATCH:
                c = match(c, ref)
            put(c, 5 + d // 2, (d % 2) * 4 + f)
    ref = row_strip(walk, 3, 8)
    for f in range(8):
        c = cell(work, 0, f)
        if (role, 'work') in PATCHES:
            c = take_patches(c)
        if (role, 'work') in MATCH:
            c = match(c, ref)
        put(c, 8, f)
    return out


def main():
    files = {}
    for f in glob.glob(os.path.join(OUT, 'crew-*.*.webp')):
        os.remove(f)
    for role in ROLES:
        sheet = Image.fromarray(build(role), 'RGBA')
        tmp = os.path.join(OUT, f'crew-{role}.tmp.webp')
        sheet.save(tmp, 'WEBP', quality=80, alpha_quality=85, method=6)
        h = hashlib.sha256(open(tmp, 'rb').read()).hexdigest()[:10]
        os.rename(tmp, os.path.join(OUT, f'crew-{role}.{h}.webp'))
        files[role] = f'dome/painted/life/crew-{role}.{h}.webp'
    with open(os.path.join(ROOT, 'src/ui/crewfiles.json'), 'w') as f:
        json.dump(files, f, indent=1)


if __name__ == '__main__':
    main()
