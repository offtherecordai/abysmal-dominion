"""The light that water throws across the Dome's deck: one seamless (tiling) caustic pattern, drawn the way caustics
form, as the bright seams between cells of a warped Voronoi net, softened, with no hard edges. The game slides two
copies of it across the deck in different directions and scales (styles.css .pd-caustic), so the net never repeats
visibly and the light seems to ripple. It is light, not artwork: colour with alpha, laid over the painting with
screen blending, already tinted the pale cyan of light through sea water.

Writes public/sprites/dome/painted/caustics.webp (512 x 512). Run: python3 tools/dome-caustics.py
"""
import os

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
N, CELLS, SEED = 512, 34, 7


def main():
    rng = np.random.default_rng(SEED)
    # cell centres kept well apart (measured across the tile's wrap too): two centres close together would smear
    # their seam into a wide fan of light
    pts = []
    while len(pts) < CELLS:
        p = rng.random(2) * N
        if all(np.hypot(*((p - q + N / 2) % N - N / 2)) > 62 for q in pts):
            pts.append(p)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    # warp the sample position with two low sine waves (periodic over the tile) so the cells bend like water light
    k = 2 * np.pi / N
    wx = xx + 9 * np.sin(yy * k * 2 + 1.3) + 5 * np.sin((xx + yy) * k * 3)
    wy = yy + 9 * np.sin(xx * k * 2 + 0.4) + 5 * np.sin((xx - yy) * k * 3 + 2)
    f1 = np.full((N, N), 1e9, np.float32)
    f2 = np.full((N, N), 1e9, np.float32)
    for px, py in pts:
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                dx = (wx - px - ox)
                dy = (wy - py - oy)
                d = np.sqrt(dx * dx + dy * dy)
                f2 = np.where(d < f1, f1, np.minimum(f2, d))
                f1 = np.minimum(f1, d)
    edge = f2 - f1                                   # 0 on the seams between cells
    line = np.exp(-(edge / 5.5) ** 2)                # bright seam
    glow = np.exp(-(edge / 12) ** 2) * 0.14          # its soft spill
    a = np.clip(line * 0.85 + glow, 0, 1)
    # vary the strength across the tile so some seams are bright and some faint
    var = 0.55 + 0.45 * (0.5 + 0.5 * np.sin(xx * k + 0.7) * np.cos(yy * k * 2 + 1.9))
    a = cv2.GaussianBlur(a * var, (0, 0), 1.1)
    # pale cyan light (BGR)
    rgba = np.dstack([np.full((N, N), v, np.uint8) for v in (255, 242, 178)] + [(a * 255).astype(np.uint8)])
    cv2.imwrite(os.path.join(ROOT, 'public/sprites/dome/painted/caustics.webp'), rgba, [cv2.IMWRITE_WEBP_QUALITY, 90])


if __name__ == '__main__':
    main()
