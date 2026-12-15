"""RETIRED (Dec 15, 2026): the game now uses the Royal Dome (src/ui/domeart.ts, tools/royal-dome.py), which is shown
exactly as painted, with no grade. Kept for the record of how the previous dome was made.

The Dome environment's colour grade, and the pieces the game draws (src/ui/painted.ts FLOOR and SURROUND).

Sources (assets/art/):
  dome_floor_original.webp, dome_floor_original@2x.webp   the dome painting as delivered (art pack 02)
  dome_surround_composite.webp                             the art team's surroundings fitted round it at 1x
                                                           (258 px a side; the painting itself in the middle)
  dome_floor_edge_alpha.png                                the fade (0-1) over the painting's outer 56 px

Writes public/sprites/dome/painted/: floor.webp and floor@2x.webp (graded, edges fading out) and
surround_{top,bottom,left,right}.webp (graded the same way, so the two meet without a seam).

The grade moves the painting toward the art direction of the premium reference (Dec 2026): richer, more saturated
royal blue and cyan, deeper stone with more contrast between the slabs and their light, without dulling anything:
the mid-tones keep their brightness and highlights are never clipped.

Run: python3 tools/dome-grade.py [--preview out.jpg]
"""
import os
import sys

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.path.join(ROOT, 'assets/art')
OUT = os.path.join(ROOT, 'public/sprites/dome/painted')
M, BAND, W, H = 258, 56, 1199, 1312

CONTRAST, CHROMA, PIVOT = 1.2, 1.48, 120.0   # L contrast about PIVOT (0-255 LAB), chroma gain
SHIFT_A, SHIFT_B = 1.5, -2.0                  # a touch toward royal blue, away from teal-green


def grade(bgr):
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    L, a, b = lab[..., 0], lab[..., 1] - 128, lab[..., 2] - 128
    Lc = PIVOT + (L - PIVOT) * CONTRAST
    # soft shoulder: nothing bright clips, lamps and glints keep their shape
    hi = Lc > 225
    Lc[hi] = 225 + (255 - 225) * np.tanh((Lc[hi] - 225) / (255 - 225))
    Lc = np.maximum(Lc, L * 0.55)                 # the darkest shadows keep some detail
    # the muted stone gains the most colour; colours already rich (the glass, the coral) gain less, so none of them
    # burns out
    c = np.hypot(a, b)
    gain = 1 + (CHROMA - 1) / (1 + (c / 42) ** 2)
    a2, b2 = a * gain + SHIFT_A, b * gain + SHIFT_B
    out = np.dstack([np.clip(Lc, 0, 255), np.clip(a2 + 128, 0, 255), np.clip(b2 + 128, 0, 255)]).astype(np.uint8)
    return cv2.cvtColor(out, cv2.COLOR_LAB2BGR)


def save_webp(img, path, q):
    cv2.imwrite(path, img, [cv2.IMWRITE_WEBP_QUALITY, q])


def main():
    edge = cv2.imread(os.path.join(ART, 'dome_floor_edge_alpha.png'), cv2.IMREAD_GRAYSCALE)
    for src, name, scale in (('dome_floor_original.webp', 'floor.webp', 1), ('dome_floor_original@2x.webp', 'floor@2x.webp', 2)):
        im = grade(cv2.imread(os.path.join(ART, src), cv2.IMREAD_COLOR))
        h, w = im.shape[:2]
        al = edge if scale == 1 else cv2.resize(edge, (w, h), interpolation=cv2.INTER_LINEAR)
        save_webp(np.dstack([im, al]), os.path.join(OUT, name), 88)
    comp = grade(cv2.imread(os.path.join(ART, 'dome_surround_composite.webp'), cv2.IMREAD_COLOR))
    cw = W + 2 * M
    strips = {'top': (0, 0, cw, M + BAND), 'bottom': (0, M + H - BAND, cw, H + 2 * M),
              # the sides run 3 px under the top and bottom strips (painted.ts SURROUND)
              'left': (0, M + BAND - 3, M + BAND, M + H - BAND + 3), 'right': (M + W - BAND, M + BAND - 3, cw, M + H - BAND + 3)}
    for k, (x0, y0, x1, y1) in strips.items():
        save_webp(comp[y0:y1, x0:x1], os.path.join(OUT, f'surround_{k}.webp'), 86)
    if '--preview' in sys.argv:
        cv2.imwrite(sys.argv[sys.argv.index('--preview') + 1], comp, [cv2.IMWRITE_JPEG_QUALITY, 88])


if __name__ == '__main__':
    main()
