"""The Royal Dome's pictures for the game, from the approved artwork (assets/art/royal_dome_approved.png, 1199 x 1312, the art
team's revised Royal Dome: 28 pads round a round centre platform, solid foundation).

Writes public/sprites/dome/royal/:
  floor.webp        the artwork itself, near-lossless
  floor@2x.webp     the artwork at twice the size for sharp phone screens: resampled (Lanczos) with a light unsharp
                    mask, nothing redrawn. A painting delivered at 2244 x 2804 replaces this with the real thing.
  glass-mask.webp   where the ocean shows through the glass, so fish swim behind the glass and never over the ribs,
                    the rim or the deck: the area above the back wall, keeping the saturated water and leaving out
                    the pillars, ribs, banners and ornaments, and anything not in that area

Positions in the painting are in src/ui/domeart.ts. Run: python3 tools/royal-dome.py
"""
import hashlib
import glob
import json
import os

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# the approved artwork with its painted fish taken out (tools/royal-dome-nofish.py): the game's own fish swim there
SRC = os.path.join(ROOT, 'assets/art/royal_dome_nofish.png')
OUT = os.path.join(ROOT, 'public/sprites/dome/royal')
# the top of the railing round the floor (an ellipse; at the sides the glass comes down to its middle height):
# everything above it is glass, frame and ocean
CX, CY, RX, RY = 600, 655, 580, 330
RAIL = [(0, 0), (1199, 0)] + [(int(x), int(CY - RY * np.sqrt(max(0.0, 1 - ((x - CX) / RX) ** 2)) - 26)) for x in range(1199, -1, -20)]
# the cyan crystal posts on the railing (as saturated as the water): never water
BANNERS = [(40, 330, 112, 485), (1088, 330, 1160, 485)]


def main():
    os.makedirs(OUT, exist_ok=True)
    im = cv2.imread(SRC, cv2.IMREAD_COLOR)
    h, w = im.shape[:2]
    for f in glob.glob(os.path.join(OUT, '*.webp')):
        os.remove(f)
    cv2.imwrite(os.path.join(OUT, 'floor.webp'), im, [cv2.IMWRITE_WEBP_QUALITY, 96])
    big = cv2.resize(im, (w * 2, h * 2), interpolation=cv2.INTER_LANCZOS4)
    soft = cv2.GaussianBlur(big, (0, 0), 1.3)
    big = cv2.addWeighted(big, 1.35, soft, -0.35, 0)
    cv2.imwrite(os.path.join(OUT, 'floor@2x.webp'), big, [cv2.IMWRITE_WEBP_QUALITY, 90])
    # the glass
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    Hh, S = hsv[..., 0].astype(int), hsv[..., 1].astype(int)
    reg = np.zeros((h, w), np.uint8)
    cv2.fillPoly(reg, [np.array(RAIL, np.int32)], 1)
    for x0, y0, x1, y1 in BANNERS:
        reg[y0:y1, x0:x1] = 0
    # water is saturated blue-cyan (the pale light rays included); the gold and the steel of the frame are not
    V = hsv[..., 2].astype(int)
    m = (((S > 130) | ((V > 190) & (S > 35))) & (Hh >= 78) & (Hh <= 135) & (reg > 0)).astype(np.uint8)
    # fill the small holes the painted fish and specks leave; the ribs are long and stay out
    holes = (1 - m).astype(np.uint8)
    holes[reg == 0] = 0
    n, lab, st, _ = cv2.connectedComponentsWithStats(holes, connectivity=8)
    m[np.isin(lab, [i for i in range(1, n) if st[i, 4] < 600])] = 1
    # the glass's own thin dark lines (the panes' frames): fish pass behind them too, so they are left out as well,
    # a pixel wider than drawn
    L = cv2.cvtColor(im, cv2.COLOR_BGR2LAB)[..., 0]
    lines = (cv2.morphologyEx(L, cv2.MORPH_BLACKHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11))) > 22).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(lines, connectivity=8)
    lines = np.isin(lab, [i for i in range(1, n) if max(st[i, 2], st[i, 3]) >= 25]).astype(np.uint8)
    m[cv2.dilate(lines, np.ones((3, 3), np.uint8)) > 0] = 0
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    a = (cv2.GaussianBlur(m.astype(np.float32), (0, 0), 0.9) * 255).astype(np.uint8)
    cv2.imwrite(os.path.join(OUT, 'glass-mask.webp'), np.dstack([np.full_like(a, 255)] * 3 + [a]), [cv2.IMWRITE_WEBP_QUALITY, 101])

    # Every picture is named after its contents (floor.<hash>.webp): phones keep pictures they have seen (the
    # service worker stores them for offline play), so a changed picture must get a new name to be fetched again.
    names = {}
    for key in ('floor', 'floor@2x', 'glass-mask'):
        path = os.path.join(OUT, f'{key}.webp')
        h = hashlib.sha256(open(path, 'rb').read()).hexdigest()[:10]
        os.rename(path, os.path.join(OUT, f'{key}.{h}.webp'))
        names[key] = f'dome/royal/{key}.{h}.webp'
    with open(os.path.join(ROOT, 'src/ui/domeart-files.json'), 'w') as f:
        json.dump(names, f, indent=1)


if __name__ == '__main__':
    main()
