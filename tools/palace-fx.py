"""Masks for the Magma Core's crystal effects (src/ui/palacefx.ts), cut from the paintings themselves.

For each upgrade stage of the Magma Core's painting (assets/art/buildings_unlit/magmacore*.webp) this finds the crystal (the bright cyan
spire at the top, through the stage 3 halo) and writes:

  public/sprites/buildings/painted/fx/<stage>-crystal.webp   white, alpha = the crystal, weighted by each facet's own
                                                              brightness: strongest on the mid-tone facets, low on the
                                                              dark facet edges and on the white highlights
  public/sprites/buildings/painted/fx/magmacore-s3-ring.webp white, alpha = the golden halo of stage 3
  src/ui/palacefx.json                                        where each mask sits: [left, top, width, height] as
                                                              fractions of the painting

Nothing is painted: every mask is the shape of what the artist already drew. Run: python3 tools/palace-fx.py
"""
import json
import os

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# the paintings as painted (tools/building-light.py lights the copies the game shows; the masks follow the shapes)
SRC = os.path.join(ROOT, 'assets/art/buildings_unlit')
OUT = os.path.join(ROOT, 'public/sprites/buildings/painted/fx')
# per stage: lowest brightness a crystal pixel has, and how far down the picture the crystal can reach
CFG = {'magmacore': (205, 0.335), 'magmacore-s2': (165, 0.40), 'magmacore-s3': (165, 0.305)}


def save_mask(alpha, path):
    """Crop-free white image with the given alpha (0-1 float), as lossless webp."""
    a = np.clip(alpha * 255, 0, 255).astype(np.uint8)
    rgba = np.dstack([np.full_like(a, 255)] * 3 + [a])
    cv2.imwrite(path, rgba, [cv2.IMWRITE_WEBP_QUALITY, 101])


def bbox(m, w, h):
    ys, xs = np.nonzero(m)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    return (x0, y0, x1, y1), [round(x0 / w, 4), round(y0 / h, 4), round((x1 - x0) / w, 4), round((y1 - y0) / h, 4)]


def main():
    os.makedirs(OUT, exist_ok=True)
    info = {}
    for name, (vmin, cut) in CFG.items():
        im = cv2.imread(os.path.join(SRC, name + '.webp'), cv2.IMREAD_UNCHANGED)
        h, w = im.shape[:2]
        hsv = cv2.cvtColor(im[:, :, :3], cv2.COLOR_BGR2HSV)
        H, V = hsv[:, :, 0].astype(int), hsv[:, :, 2].astype(int)
        opaque = im[:, :, 3] > 128
        cy = ((H >= 78) & (H <= 110) & (V > vmin) & opaque).astype(np.uint8)
        cy[int(cut * h):] = 0
        cy = cv2.morphologyEx(cy, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
        n, lab, st, cen = cv2.connectedComponentsWithStats(cy)
        top = min([i for i in range(1, n) if st[i, 4] > 600], key=lambda i: st[i, 1])
        x0, x1 = st[top, 0], st[top, 0] + st[top, 2]
        pad = (x1 - x0) * 0.12
        keep = [i for i in range(1, n) if st[i, 4] > 200 and x0 - pad <= cen[i, 0] <= x1 + pad]
        m = np.isin(lab, keep).astype(np.uint8)
        cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        full = np.zeros_like(m)
        cv2.drawContours(full, cs, -1, 1, -1)
        full &= opaque.astype(np.uint8)
        (bx0, by0, bx1, by1), frac = bbox(full, w, h)
        # weight by the facet's own brightness, soften the outline by a pixel
        lum = cv2.cvtColor(im[:, :, :3], cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
        inside = lum[full > 0]
        lo, hi = np.percentile(inside, 5), np.percentile(inside, 99)
        # strongest on the mid-tone facets: the darkest facet edges stay dark, and the whitest highlights, already as
        # bright as they can be, are left alone, so the light is seen to move across the facets
        weight = np.clip(np.sin(np.pi * np.clip((lum - lo) / max(hi - lo, 1e-3), 0, 1) ** 0.9), 0, 1) ** 0.8
        alpha = cv2.GaussianBlur(full.astype(np.float32), (3, 3), 0) * (0.18 + 0.82 * weight)
        # fade out over the bottom of the crystal, where it sinks into its setting, so no straight edge shows
        fade_h = max(4, int((by1 - by0) * 0.12))
        ramp = np.clip((by1 - np.arange(h)) / fade_h, 0, 1)
        alpha *= (ramp * ramp * (3 - 2 * ramp))[:, None]
        save_mask(alpha[by0:by1, bx0:bx1], os.path.join(OUT, f'{name}-crystal.webp'))
        info[name] = {'crystal': frac}
        if name == 'magmacore-s3':
            # The golden halo: fit an ellipse to the gold near the top, take the band it draws. Its front half crosses
            # in front of the crystal (so it leaves the crystal mask); behind the crystal only its gold shows.
            S = hsv[:, :, 1].astype(int)
            gold = (H >= 8) & (H <= 34) & (S > 50) & (V > 80) & opaque
            g = gold.copy()
            g[int(0.2 * h):] = 0
            g[:, :int(0.3 * w)] = 0
            g[:, int(0.7 * w):] = 0
            ys, xs = np.nonzero(g)
            (cx, cy), (d1, d2), ang = cv2.fitEllipse(np.stack([xs, ys], 1).astype(np.float32))
            t = np.deg2rad(ang)
            yy, xx = np.mgrid[0:h, 0:w]
            dx, dy = xx - cx, yy - cy
            u, v = dx * np.cos(t) + dy * np.sin(t), -dx * np.sin(t) + dy * np.cos(t)
            r = np.sqrt((u / (d1 / 2)) ** 2 + (v / (d2 / 2)) ** 2)
            band = (r > 0.78) & (r < 1.22) & opaque
            band[int(0.2 * h):] = False
            front = band & (yy >= cy)
            back = band & (yy < cy) & cv2.dilate(gold.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
            ring = (front | back).astype(np.float32)
            (rx0, ry0, rx1, ry1), rfrac = bbox(ring, w, h)
            save_mask(cv2.GaussianBlur(ring, (3, 3), 0)[ry0:ry1, rx0:rx1], os.path.join(OUT, 'magmacore-s3-ring.webp'))
            info[name]['ring'] = rfrac
            info[name]['ringCentre'] = [round(cx / w, 4), round(cy / h, 4)]
            # take the front of the halo out of the crystal mask
            alpha[front] = 0
            alpha[band & (yy < cy) & (np.abs(xx - cx) > 0.07 * w)] = 0
            alpha[gold] = 0
            save_mask(alpha[by0:by1, bx0:bx1], os.path.join(OUT, f'{name}-crystal.webp'))
    with open(os.path.join(ROOT, 'src/ui/palacefx.json'), 'w') as f:
        json.dump(info, f, indent=1)
    print(json.dumps(info))


if __name__ == '__main__':
    main()
