"""Stitch the Dominion panorama (public/sprites/dome_panorama.webp).

The chamber painting (public/sprites/dome_interior.jpg) is the middle. The vertical expansion art carries it up to
the glass ceiling and down to the drydock; the horizontal expansion art adds the west and east wings. Both were
painted outward from the chamber, so features in their middles match it: the script finds that match (SIFT), puts
all three in the chamber's pixel coordinates, matches their lightness to the chamber, cuts seams where the pictures
agree and blends across them. The vertical art is mirrored sideways to fill the four corners.

    python3 tools/dome-panorama.py [horizontal.jpg vertical.jpg] [--scale 0.625] [--quality 78]

Defaults read assets/dome/expansion_*.jpg. For the shipped file both expansions were first enlarged 2x with a
compact Real-ESRGAN model (any upscaler will do; pass the enlarged files instead). The canvas rectangle below must
stay in step with PANO in src/ui/dome.ts. Needs opencv-python and numpy.
"""
import argparse, os, cv2, numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ap = argparse.ArgumentParser()
ap.add_argument('horizontal', nargs='?', default=os.path.join(ROOT, 'assets/dome/expansion_horizontal.jpg'))
ap.add_argument('vertical', nargs='?', default=os.path.join(ROOT, 'assets/dome/expansion_vertical.jpg'))
ap.add_argument('--scale', type=float, default=0.625, help='panorama pixels per chamber-painting pixel')
ap.add_argument('--quality', type=int, default=78)
ap.add_argument('--out', default=os.path.join(ROOT, 'public/sprites/dome_panorama.webp'))
args = ap.parse_args()
F = args.scale
X0, Y0, CW, CH = -1232, -1840, 5272, 5000                        # canvas rect in chamber coordinates (PANO in src/ui/dome.ts)
core = cv2.imread(os.path.join(ROOT, 'public/sprites/dome_interior.jpg')); hz = cv2.imread(args.horizontal); vt = cv2.imread(args.vertical)

def fit(img):
    """Axis-aligned map from an expansion picture to chamber coordinates: (x scale, y scale, x shift, y shift)."""
    k = 2576 / max(img.shape[:2]); small = cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) if k < 1 else img; k = min(k, 1)
    sift = cv2.SIFT_create(nfeatures=30000, contrastThreshold=0.02)
    feats = lambda im: sift.detectAndCompute(cv2.createCLAHE(2.0, (8, 8)).apply(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)), None)
    (ka, da), (kb, db) = feats(small), feats(core)
    good = [a for a, b in cv2.BFMatcher().knnMatch(da, db, k=2) if a.distance < 0.75 * b.distance]
    s = np.float32([ka[g.queryIdx].pt for g in good]) / k; t = np.float32([kb[g.trainIdx].pt for g in good])
    _, inl = cv2.estimateAffine2D(s, t, method=cv2.RANSAC, ransacReprojThreshold=6, maxIters=50000, confidence=0.9999)
    i = inl.ravel() == 1; s, t = s[i], t[i]
    sx, tx = np.polyfit(s[:, 0], t[:, 0], 1); sy, ty = np.polyfit(s[:, 1], t[:, 1], 1)
    print('  matched', len(s), 'points; scale', round(float(sx), 4), round(float(sy), 4), 'shift', round(float(tx), 1), round(float(ty), 1))
    return float(sx), float(sy), float(tx), float(ty)
T = {'hz': fit(hz), 'vt': fit(vt)}
W, H = round(CW * F), round(CH * F)
def place(img, t):
    """Resize a source to canvas scale; return (image, x, y) with its top-left in canvas pixels."""
    sx, sy, tx, ty = t
    w, h = round(img.shape[1] * sx * F), round(img.shape[0] * sy * F)
    return cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA if w < img.shape[1] else cv2.INTER_LANCZOS4), round((tx - X0) * F), round((ty - Y0) * F)
hz_i, hx, hy = place(hz, T['hz']); vt_i, vx, vy = place(vt, T['vt'])
core_i = cv2.resize(core, (round(2816 * F), round(1536 * F)), interpolation=cv2.INTER_AREA); cx, cy = round(-X0 * F), round(-Y0 * F)
def match_to_core(img, ix, iy):
    """Per-channel LAB histogram match, learnt where the source and the core painting show the same thing."""
    m = 0.1; x0, y0 = cx + int(core_i.shape[1] * m), cy + int(core_i.shape[0] * m); x1, y1 = cx + int(core_i.shape[1] * (1 - m)), cy + int(core_i.shape[0] * (1 - m))
    a = cv2.cvtColor(img[y0 - iy:y1 - iy, x0 - ix:x1 - ix], cv2.COLOR_BGR2LAB); b = cv2.cvtColor(core_i[y0 - cy:y1 - cy, x0 - cx:x1 - cx], cv2.COLOR_BGR2LAB)
    l = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    # Lightness by histogram; colour by a plain shift, so warm lamps and green domes keep their own hue.
    ha = np.cumsum(np.bincount(a[..., 0].ravel(), minlength=256)).astype(np.float64); hb = np.cumsum(np.bincount(b[..., 0].ravel(), minlength=256)).astype(np.float64)
    ha /= ha[-1]; hb /= hb[-1]
    lut = np.interp(ha, hb, np.arange(256)); lut = np.convolve(np.pad(lut, 6, mode='edge'), np.ones(13) / 13, mode='valid')
    l[..., 0] = np.clip(lut, 0, 255).astype(np.uint8)[l[..., 0]]
    for c in (1, 2):
        d = float(b[..., c].mean()) - float(a[..., c].mean())
        l[..., c] = np.clip(l[..., c].astype(np.float32) + d, 0, 255).astype(np.uint8)
    return cv2.cvtColor(l, cv2.COLOR_LAB2BGR)
hz_i = match_to_core(hz_i, hx, hy); vt_i = match_to_core(vt_i, vx, vy)
# Vertical art mirrored sideways until it spans the whole canvas: the base layer, so no corner is ever empty.
padl, padr = max(0, vx), max(0, W - (vx + vt_i.shape[1]))
def mirror_pad(img, l, r):
    out = img
    while l > 0 or r > 0:
        a, b = min(l, out.shape[1] - 1), min(r, out.shape[1] - 1)
        out = cv2.copyMakeBorder(out, 0, 0, a, b, cv2.BORDER_REFLECT_101); l -= a; r -= b
    return out
vxm = mirror_pad(vt_i, padl, padr)
base = np.zeros((H, W, 3), np.uint8)
ys, ye = max(0, vy), min(H, vy + vxm.shape[0]); base[ys:ye] = vxm[ys - vy:ye - vy, :W]
if ys > 0: base[:ys] = base[ys:ys + 1]
if ye < H: base[ye:] = base[ye - 1:ye]
hz_c = np.zeros((H, W, 3), np.uint8); mh_valid = np.zeros((H, W), np.uint8)
def paste(dst, msk, img, ix, iy):
    x0, y0 = max(0, ix), max(0, iy); x1, y1 = min(W, ix + img.shape[1]), min(H, iy + img.shape[0])
    dst[y0:y1, x0:x1] = img[y0 - iy:y1 - iy, x0 - ix:x1 - ix]; msk[y0:y1, x0:x1] = 255
    return x0, y0, x1, y1
hbox = paste(hz_c, mh_valid, hz_i, hx, hy)
core_c = np.zeros((H, W, 3), np.uint8); mc = np.zeros((H, W), np.uint8); cbox = paste(core_c, mc, core_i, cx, cy)
# Where each layer may appear (canvas pixels). B* are the overlap bands the seam is searched in.
BC, BX, BH = round(200 * F), round(260 * F), round(360 * F)
c0x, c0y, c1x, c1y = cbox; h0x, h0y, h1x, h1y = hbox
def ramp(n, r):
    """0..1 smoothstep over r pixels from both ends of a length-n axis."""
    d = np.minimum(np.arange(n), np.arange(n)[::-1]).astype(np.float32) / max(1, r); d = np.clip(d, 0, 1)
    return d * d * (3 - 2 * d)
# The horizontal art dissolves into the base along its own top and bottom edges, so a seam there is never a straight line.
ah = np.zeros((H, W), np.float32); ah[h0y:h1y, h0x:h1x] = ramp(h1y - h0y, round(200 * F))[:, None]
hz_s = (hz_c.astype(np.float32) * ah[..., None] + base.astype(np.float32) * (1 - ah[..., None])).astype(np.uint8)
mh = np.zeros((H, W), np.uint8); mh[h0y:h1y, h0x:c0x + BX] = 255; mh[h0y:h1y, c1x - BX:h1x] = 255
mv = np.full((H, W), 255, np.uint8)
mv[h0y + BH:h1y - BH, :c0x] = 0; mv[h0y + BH:h1y - BH, c1x:] = 0   # never deep inside a wing
S = 0.25 / F if F > 0.25 else 1.0
def small(a, inter=cv2.INTER_AREA): return cv2.resize(a, None, fx=S, fy=S, interpolation=inter)
def seams(images, masks):
    finder = cv2.detail_GraphCutSeamFinder('COST_COLOR_GRAD')
    out = finder.find([small(i).astype(np.float32) for i in images], [(0, 0)] * len(images), [cv2.UMat(small(m, cv2.INTER_NEAREST)) for m in masks])
    res = []
    for o, orig in zip(out, masks):
        o = o.get() if hasattr(o, 'get') else o
        o = cv2.resize(cv2.dilate(o, np.ones((3, 3), np.uint8)), (W, H), interpolation=cv2.INTER_LINEAR)
        res.append(cv2.bitwise_and((o > 127).astype(np.uint8) * 255, orig))
    return res
def blend(layers, bands):
    bl = cv2.detail_MultiBandBlender(); bl.setNumBands(bands); bl.prepare((0, 0, W, H))
    for img, m in layers: bl.feed(img.astype(np.int16), m, (0, 0))
    r, _ = bl.blend(None, None); return np.clip(r, 0, 255).astype(np.uint8)
NB = 6
sh, sv = seams([hz_s, base], [mh, mv])
sv = sv | cv2.bitwise_not(sh | sv)
under = blend([(base, sv), (hz_s, sh)], NB)
# The core painting dissolves into what lies under it along all four edges, then sits on top.
ac = np.zeros((H, W), np.float32); r = round(110 * F)
ac[c0y:c1y, c0x:c1x] = np.minimum(ramp(c1y - c0y, r)[:, None], ramp(c1x - c0x, r)[None, :])
core_s = (core_c.astype(np.float32) * ac[..., None] + under.astype(np.float32) * (1 - ac[..., None])).astype(np.uint8)
mcore = np.zeros((H, W), np.uint8); i = round(40 * F); mcore[c0y + i:c1y - i, c0x + i:c1x - i] = 255
res = blend([(under, cv2.bitwise_not(mcore)), (core_s, mcore)], 5)
cv2.imwrite(args.out, res, [cv2.IMWRITE_WEBP_QUALITY, args.quality])
print('wrote', args.out, res.shape[1], 'x', res.shape[0])
