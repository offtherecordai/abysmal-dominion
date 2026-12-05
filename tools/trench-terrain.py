#!/usr/bin/env python3
"""
Trench Map terrain builder.

Turns the approved seabed reference (assets/art/2135.png, a phone screenshot at X 51, Y 244, zoom 0.5) into the
world-anchored terrain the Trench Map draws under everything:

  * the reference's visible seabed pixels are kept exactly where the camera showed them;
  * the seabed hidden behind the interface, and everything beyond that view, is assembled from the reference's own
    sand and cliff pixels (guided patch synthesis with graph-cut seams), steered by two maps: the distance to the
    shelf rim, and a lighting map;
  * the result is cut into overlapping WebP tiles plus one small whole-world image.

Usage:  python3 tools/trench-terrain.py assets/art/2135.png public/terrain [workdir]
Needs Pillow, numpy, scipy and OpenCV. Deterministic: the same input gives the same terrain.
"""
import os, sys, json, time
import numpy as np, cv2
from scipy import sparse
from scipy.sparse import csgraph

# ---------------------------------------------------------------- geometry (must agree with src/ui/terrain.ts)
REF_W, REF_H = 841, 1870
K = 824 / 841                          # world units per reference pixel: 412 CSS px across at zoom 0.5
TOPBAR = (REF_H - 839 * 841 / 412) / 2  # the screenshot is the 412 x 839 viewport, centred between black bars
REF_WX0 = 53.601 * 2                   # reference camera: translate(-53.601px, -853.871px) scale(0.5), map top at 43 CSS px
REF_WY0 = (853.871 - 43) * 2
TILE, STRIDE, NT = 512, 480, 8         # tiles overlap by 32 px so no hairline shows between them
MASTER = STRIDE * (NT - 1) + TILE      # 3872 px square
OX, OY = 514, 1982                     # master pixel = reference pixel + (OX, OY)
MX0 = REF_WX0 - OX * K                 # world coordinate of the master's first column / row
MY0 = REF_WY0 - (OY + TOPBAR) * K
WORLD = 3000
SY0, SY1 = 332, 1384                   # reference rows that show seabed between the top and bottom interface

B, OV = 72, 24                         # synthesis block and overlap
W_RIPPLE, W_RIM = 9.0, 1.6             # guidance weights: ripple strength (sand), rim distance (cliff)
ST = B - OV
SEAM_BAND = 16                         # reference pixels this close to a cut edge may give way to a better seam
S_CLIP = 220.0                         # rim-distance guidance is clipped to +-this many pixels
DEEP = np.array([62.0, 29.0, 1.0], np.float32)   # open water beyond the shelf (BGR)
DEEP_HEX = '#012046'                   # its average once the haze is on: the map's background colour

rng = np.random.default_rng(2135)


def hud_mask():
    """True where the reference shows interface, the dome or its labels instead of seabed."""
    m = np.zeros((REF_H, REF_W), bool)
    def box(x0, y0, x1, y1): m[max(0, y0):y1, max(0, x0):x1] = True
    # Each box reaches a little past the element itself: its drop shadow darkens the seabed for another 8-18 px.
    box(0, 0, 841, 332)             # status bar, resources, sonar / searchlight / recharge
    box(150, 326, 692, 420)         # coordinate chip
    box(676, 326, 841, 392)         # sliver between the recharge button and the chips
    box(680, 384, 841, 648)         # Ghost Veil and breach chips
    box(698, 636, 841, 764)         # offer chip
    box(730, 738, 841, 1110)        # gather, hunts, reports, raids
    box(44, 684, 776, 912)          # hint box
    box(274, 876, 568, 1066)        # dome, name label, hull plate
    box(0, 1020, 310, 1110)         # speed chips
    box(0, 1384, 841, 1870)         # scrim, objective strip, scan / sweep, home bar, nav
    return m

# Loose stones in the reference (x0, y0, x1, y1): kept out of the samples so stones stay rare; a few are then set down
# one by one (STONE_SPRITES: centre x, centre y, radius x, radius y of the stone with its shadow).
STONES = [(296, 540, 362, 590), (318, 1128, 378, 1172), (628, 1118, 694, 1166), (470, 1370, 510, 1384), (680, 1360, 770, 1384)]

# The shelf rim where the reference does not show it, in reference pixels, north to south. Open water lies to its west.
STONE_SPRITES = [(328, 562, 27, 17), (343, 1156, 27, 16), (655, 1141, 25, 15), (492, 1364, 14, 11)]
N_STONES = 34

RIM = [(-600, -900), (-560, -760), (-400, -520), (-250, -300), (-120, -80), (-20, 100), (30, 230), (88, 335),
       (70, 450), (60, 560), (52, 690), (72, 770), (58, 840), (60, 900), (110, 1000), (160, 1070), (190, 1180),
       (215, 1300), (228, 1384), (245, 1500), (290, 1650), (320, 1800), (340, 1990)]


def fbm(shape, scales, seed, weights=None):
    """Smooth noise in 0..1: blurred white noise summed over a few scales."""
    r = np.random.default_rng(seed); out = np.zeros(shape, np.float32)
    weights = weights or [1.0] * len(scales)
    for sc, w in zip(scales, weights):
        small = r.standard_normal((shape[0] // 4 + 8, shape[1] // 4 + 8)).astype(np.float32)
        n = cv2.GaussianBlur(small, (0, 0), max(0.6, sc / 4))
        n = cv2.resize(n, (shape[1], shape[0]), interpolation=cv2.INTER_CUBIC)
        out += w * (n - n.mean()) / (n.std() + 1e-6)
    out /= np.sqrt(sum(w * w for w in weights))
    return (0.5 + 0.5 * np.tanh(out * 0.9)).astype(np.float32)


def hash01(key, salt=0):
    """The game's placement hash (core/mapgeo.ts), so the builder knows where map locations stand."""
    h = (2166136261 ^ salt) & 0xffffffff
    for ch in key: h = ((h ^ ord(ch)) * 16777619) & 0xffffffff
    return (h % 10000) / 10000

def site_positions():
    """World positions of the 9 x 9 location cells (core/mapgeo.ts tilePos)."""
    out = []
    for y in range(9):
        for x in range(9):
            if x == 4 and y == 4: out.append((1500.0, 1500.0)); continue
            tid = f't{x}_{y}'; j = 290 * 0.22
            dx = 195 + (x + 0.5) * 290 + (hash01(tid, 1) - 0.5) * 2 * j - 1500
            dy = 195 + (y + 0.5) * 290 + (hash01(tid, 2) - 0.5) * 2 * j - 1500
            r = float(np.hypot(dx, dy)) or 1.0; k = (640 + r * (1 - 640 / 1640)) / r
            out.append((1500 + dx * k, 1500 + dy * k))
    return out


def signed_dist(lit):
    a = cv2.distanceTransform(lit.astype(np.uint8), cv2.DIST_L2, 5)
    b = cv2.distanceTransform((~lit).astype(np.uint8), cv2.DIST_L2, 5)
    return (a - b).astype(np.float32)


def boxsum(a, k):
    """Sum over the k x k block whose top-left corner is each pixel (valid positions only)."""
    ii = cv2.integral(a.astype(np.float64))
    return (ii[k:, k:] - ii[:-k, k:] - ii[k:, :-k] + ii[:-k, :-k]).astype(np.float32)


# ---------------------------------------------------------------- graph-cut seam inside one block
_idx = np.arange(B * B).reshape(B, B)
_pairs = np.concatenate([np.stack([_idx[:, :-1].ravel(), _idx[:, 1:].ravel()], 1), np.stack([_idx[:-1].ravel(), _idx[1:].ravel()], 1)])
_SRC, _SNK, _INF = B * B, B * B + 1, 1 << 28

def seam(old_ok, fixed, err):
    """Which already-filled pixels of a block keep their old value. old_ok: filled; fixed: must stay; err: per-pixel mismatch."""
    if old_ok.all(): return np.ones((B, B), bool)
    o = old_ok.ravel(); e = err.ravel()
    p, q = _pairs[:, 0], _pairs[:, 1]
    both = o[p] & o[q]
    w = (e[p] + e[q])[both].astype(np.int64) + 1
    rows = [p[both], q[both]]; cols = [q[both], p[both]]; caps = [w, w]
    # Filled pixels that touch an unfilled one must be free to turn new: tie them to the sink.
    edge = np.zeros(B * B, bool)
    mixed = o[p] != o[q]
    edge[np.where(o[p] & mixed, p, q)[mixed]] = True
    # Filled pixels on the block's border (the world outside the block is fixed) and reference pixels stay old.
    border = np.zeros((B, B), bool); border[0, :] = border[-1, :] = border[:, 0] = border[:, -1] = True
    keep = (border & old_ok) | fixed
    kk = np.flatnonzero(keep.ravel()); ee = np.flatnonzero(edge & ~keep.ravel())
    if len(ee) == 0: return old_ok.copy()
    rows += [np.full(len(kk), _SRC), ee]; cols += [kk, np.full(len(ee), _SNK)]
    caps += [np.full(len(kk), _INF, np.int64), np.full(len(ee), _INF, np.int64)]
    g = sparse.csr_matrix((np.concatenate(caps).astype(np.int32), (np.concatenate(rows), np.concatenate(cols))), shape=(B * B + 2, B * B + 2))
    fl = csgraph.maximum_flow(g, _SRC, _SNK).flow
    res = (g - fl); res.data = (res.data > 0).astype(np.int8); res.eliminate_zeros()
    reach = csgraph.breadth_first_order(res, _SRC, return_predecessors=False)
    keep_old = np.zeros(B * B + 2, bool); keep_old[reach] = True
    return (keep_old[:B * B].reshape(B, B) & old_ok) | fixed


def nconv(img, mask, sigma):
    """Gaussian low-pass of `img` over the pixels in `mask` only (normalised convolution). Returns (value, weight)."""
    m = mask.astype(np.float32)
    num = cv2.GaussianBlur(img * (m[..., None] if img.ndim == 3 else m), (0, 0), sigma)
    den = cv2.GaussianBlur(m, (0, 0), sigma)
    return num / np.maximum(den[..., None] if img.ndim == 3 else den, 1e-4), den

def extend(val, mask, far, d0=50, d1=420):
    """Continue `val` (known where `mask`) smoothly into the unknown (push-pull), easing into `far` with distance."""
    v = val.astype(np.float32); squeeze = v.ndim == 2
    if squeeze: v = v[..., None]
    w = mask.astype(np.float32)
    pv, pw = [v * w[..., None]], [w]
    while min(pw[-1].shape) > 2:
        pv.append(_half(pv[-1]))
        pw.append(_half(pw[-1][..., None])[..., 0])
    cur = pv[-1] / np.maximum(pw[-1], 1e-6)[..., None]
    for lv in range(len(pv) - 2, -1, -1):
        up = cv2.resize(cur, (pv[lv].shape[1], pv[lv].shape[0]), interpolation=cv2.INTER_LINEAR)
        if up.ndim == 2: up = up[..., None]
        a = np.clip(pw[lv] * 4, 0, 1)[..., None]
        cur = (pv[lv] / np.maximum(pw[lv], 1e-6)[..., None]) * a + up * (1 - a)
    cur = cv2.GaussianBlur(cur, (0, 0), 3)
    if cur.ndim == 2: cur = cur[..., None]
    dist = cv2.distanceTransform((~mask).astype(np.uint8), cv2.DIST_L2, 5)
    f = sstep(d0, d1, dist)[..., None]
    farv = far if far.ndim == 3 else far[..., None]
    res = np.where(mask[..., None], v, cur * (1 - f) + farv * f)
    return res[..., 0] if squeeze else res

def _half(a):
    h, w = a.shape[:2]
    a = cv2.copyMakeBorder(a, 0, h % 2, 0, w % 2, cv2.BORDER_REPLICATE)
    if a.ndim == 2: a = a[..., None]
    return 0.25 * (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2])

def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

G_SAND = np.array([118.0, 94.0, 38.0], np.float32)   # the flat tone sand is equalised to while patches are matched (BGR)
G_DEEP = np.array([60.0, 28.0, 1.0], np.float32)


def main():
    src_path, out_dir = sys.argv[1], sys.argv[2]
    work = sys.argv[3] if len(sys.argv) > 3 else None
    region = None
    if os.environ.get('TERRAIN_REGION'): region = [int(v) for v in os.environ['TERRAIN_REGION'].split(',')]  # x0,y0,x1,y1 (dev)
    t0 = time.time()
    ref = cv2.imread(src_path).astype(np.float32)
    assert ref.shape[:2] == (REF_H, REF_W), 'unexpected reference size'
    hud = hud_mask()
    M = MASTER
    R = (slice(OY, OY + REF_H), slice(OX, OX + REF_W))       # the reference inside the master

    # ---- the reference: what is lit shelf top, and what is the dark side (cliff faces and open water)
    lum = cv2.cvtColor(ref.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
    lit_auto = cv2.GaussianBlur(lum, (0, 0), 6) >= 34
    n, lab, stats, _ = cv2.connectedComponentsWithStats(((lit_auto) & ~hud).astype(np.uint8), connectivity=4)
    lit_vis = np.zeros_like(lit_auto)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] > 2500 and stats[i, cv2.CC_STAT_LEFT] + stats[i, cv2.CC_STAT_WIDTH] > 150: lit_vis |= lab == i
    lit_vis = cv2.morphologyEx(lit_vis.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)) > 0
    lit_vis[200:1402, 300:] |= ~hud[200:1402, 300:]          # stones cast dark shadows on open sand: that is still shelf

    # ---- the master's layout: lit shelf (True) against the dark side, from the drawn rim and the reference itself
    poly = np.array(RIM + [(4200, 1990), (4200, -2200), (-600, -2200)], np.float32) + (OX, OY)
    shelf = np.zeros((M, M), np.uint8); cv2.fillPoly(shelf, [np.round(poly).astype(np.int32)], 1)
    sd = signed_dist(shelf > 0)
    jag = (fbm((M, M), [70, 26], 11, [1.0, 0.55]) - 0.5) * 2
    lit = (sd + 34 * jag) > 0
    vis_m = np.zeros((M, M), bool); vis_m[R] = ~hud
    lit_ref_m = np.zeros((M, M), bool); lit_ref_m[R] = lit_vis
    lit = np.where(vis_m, lit_ref_m, lit)
    lit = cv2.morphologyEx(lit.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)) > 0
    lit = np.where(vis_m, lit_ref_m, lit)
    sdist = signed_dist(lit)
    s_t = np.clip(sdist, -S_CLIP, S_CLIP)

    # ---- lighting: the reference's low-pass colour, taken separately over sand and over the dark side
    refM = np.zeros((M, M, 3), np.float32); refM[R] = ref
    sandk = vis_m & (sdist > 15); darkk = vis_m & (sdist < -20)
    L3, wl = nconv(refM, sandk, 18); L3 = np.where(wl[..., None] > 0.02, L3, G_SAND)
    D3, wd = nconv(refM, darkk, 30); D3 = np.where(wd[..., None] > 0.02, D3, G_DEEP)
    # far from the reference the sand's lighting is a noise field: darker flats, brighter rippled swells
    n1 = fbm((M, M), [520, 210, 90], 21, [1.0, 0.6, 0.3]); n2 = fbm((M, M), [1300], 22)
    Tl = 60 + 58 * np.clip(0.72 * n1 + 0.28 * n2, 0, 1) ** 1.25
    yy, xx = np.mgrid[0:M, 0:M].astype(np.float32)
    wx, wy = xx * K + MX0, yy * K + MY0
    dz = np.clip((640 - np.hypot(wx - WORLD / 2, wy - WORLD / 2)) / 160, 0, 1)   # the Dead Zone is scoured flat and dark
    Tl = Tl * (1 - 0.75 * dz) + 62 * 0.75 * dz
    lumL = L3 @ np.array([0.114, 0.587, 0.299], np.float32)
    sel = sandk & (wl > 0.9)
    A = np.stack([lumL[sel], np.ones(int(sel.sum()), np.float32)], 1)
    lut = np.linalg.lstsq(A, L3[sel], rcond=None)[0]             # low-pass colour as a line in its own brightness
    far3 = Tl[..., None] * lut[0][None, None] + lut[1][None, None]
    T3 = extend(L3, sandk, far3)
    # The reference's light falls in a shaft from the upper right; where the interface cuts it off, carry its glow on
    # up the shaft (fading over about 300 px) instead of letting it stop on a straight edge.
    lowL = nconv(lumL, sandk, 90)[0]
    P = np.where(sandk, np.maximum(lumL - lowL, 0), 0).astype(np.float32)
    P_near = extend(P, sandk, np.zeros((M, M), np.float32))    # what the plain continuation already carries
    shift = np.float32([[1, 0, 2.56], [0, 1, -3.08]])
    for _ in range(80): P = np.maximum(P, 0.972 * cv2.warpAffine(P, shift, (M, M), flags=cv2.INTER_LINEAR))
    P = cv2.GaussianBlur(P, (0, 0), 9)
    add = np.maximum(P - P_near, 0) * (~sandk)
    add[OY + 420:] = 0                                        # only where the shaft leaves the view through the top
    T3 = T3 + cv2.GaussianBlur(add, (0, 0), 4)[..., None] * lut[0][None, None]
    haze = fbm((M, M), [260, 90], 31, [1.0, 0.5])
    fard = DEEP[None, None, :] * (0.84 + 0.42 * haze[..., None]) + np.array([9, 4, 0], np.float32) * haze[..., None]
    Td3 = extend(D3, darkk, fard, 40, 300)
    ws = sstep(20, 80, sdist)[..., None]; wdk = sstep(30, 110, -sdist)[..., None]
    # Equalise: sand is divided by its lighting, the dark side has its haze subtracted. Patches are matched in this
    # domain, so a patch can come from a bright or a dim part of the reference; lighting is put back afterwards.
    def to_eq(img, sand3, deep3): return img * ((1 - ws) + ws * G_SAND / np.maximum(sand3, 6)) + wdk * (G_DEEP - deep3)
    def from_eq(img, sand3, deep3): return (img - wdk * (G_DEEP - deep3)) / ((1 - ws) + ws * G_SAND / np.maximum(sand3, 6))
    refE = to_eq(refM, L3, D3)
    if work: cv2.imwrite(os.path.join(work, 'T3.png'), np.clip(T3, 0, 255).astype(np.uint8)); np.save(os.path.join(work, 'T3.npy'), T3.astype(np.float32))

    # ---- source maps (the reference rows that show seabed)
    rows = slice(OY + SY0, OY + SY1); cols = slice(OX, OX + REF_W)
    S = np.ascontiguousarray(refE[rows, cols]); Hs, Ws = S.shape[:2]
    valid = ~hud[SY0:SY1]
    s_src = np.ascontiguousarray(s_t[rows, cols])
    stone = np.zeros((Hs, Ws), bool)
    for x0, y0, x1, y1 in STONES: stone[max(0, y0 - SY0):max(0, y1 - SY0), x0:x1] = True
    lumS = S @ np.array([0.114, 0.587, 0.299], np.float32)
    hp = lumS - nconv(lumS, valid, 10)[0]
    Csrc = np.sqrt(np.maximum(nconv(hp * hp, valid, 16)[0], 0))   # local ripple strength
    lsrc = lumL[rows, cols]
    S2 = (S ** 2).sum(2)
    ok_any = boxsum(valid & ~stone, B) >= B * B - 0.5
    ok_sand = ok_any & (boxsum(valid & (s_src > 34) & ~stone, B) >= B * B - 0.5)
    Cblk = boxsum(Csrc, B) / (B * B)
    ss2 = boxsum(s_src ** 2, B)
    # ripple strength as a function of lighting, read off the reference's open sand
    sm = valid & (s_src > 60) & ~stone
    bins = np.linspace(55, 130, 16); mid = (bins[:-1] + bins[1:]) / 2
    cmed = np.array([np.median(Csrc[sm & (lsrc >= a) & (lsrc < b)]) if (sm & (lsrc >= a) & (lsrc < b)).sum() > 200 else np.nan for a, b in zip(bins[:-1], bins[1:])])
    good = ~np.isnan(cmed); cmed = np.maximum.accumulate(cmed[good]); mid = mid[good]
    T_lum = T3 @ np.array([0.114, 0.587, 0.299], np.float32)
    Ct = np.interp(T_lum, mid, cmed).astype(np.float32)
    CsM = np.zeros((M, M), np.float32); CsM[rows, cols] = Csrc
    openk = np.zeros((M, M), bool); openk[rows, cols] = sm
    Ct = extend(CsM, openk, Ct, 40, 380)                     # near the reference, ripples are as strong as their neighbours
    print(f'source {Ws}x{Hs}: {int(ok_any.sum())} block positions, {int(ok_sand.sum())} of them open sand; ripple strength {cmed.round(1)} at light {mid.round(0)}')

    # Reference pixels are fixed, except a narrow band along every cut edge (SEAM_BAND px): there the seam finder may
    # choose where old meets new, so the join follows the ripples instead of running along a straight mask edge.
    core = cv2.erode(vis_m.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * SEAM_BAND + 1, 2 * SEAM_BAND + 1))) > 0
    out = np.zeros((M, M, 3), np.float32); filled = vis_m.copy(); fixed = core.copy()
    out[vis_m] = refE[vis_m]

    # ---- block list, most-constrained first (grows outward from the reference)
    x0r, y0r, x1r, y1r = region or (0, 0, M, M)
    xs = list(range(x0r, x1r - B + 1, ST)); ys = list(range(y0r, y1r - B + 1, ST))
    if xs[-1] != x1r - B: xs.append(x1r - B)
    if ys[-1] != y1r - B: ys.append(y1r - B)
    fi = cv2.integral(filled.astype(np.uint8)).astype(np.int32)
    frac = np.zeros((len(ys), len(xs)), np.float32); todo = np.ones((len(ys), len(xs)), bool)
    s_min = np.zeros_like(frac); s_max = np.zeros_like(frac)
    for j, y in enumerate(ys):
        for i, x in enumerate(xs):
            frac[j, i] = (fi[y + B, x + B] - fi[y, x + B] - fi[y + B, x] + fi[y, x]) / (B * B)
            blk = s_t[y:y + B, x:x + B]; s_min[j, i], s_max[j, i] = blk.min(), blk.max()
    todo &= frac < 0.999
    todo &= s_max > -S_CLIP + 6          # far open water is painted, not synthesised
    hx, hy = OX + 420, OY + 870
    dist = np.hypot(np.array(xs)[None, :] + B / 2 - hx, np.array(ys)[:, None] + B / 2 - hy)
    total = int(todo.sum()); done = 0
    print(f'{total} blocks to synthesise')
    while True:
        cand = np.where(todo, frac - dist * 1e-5, -1)
        j, i = np.unravel_index(np.argmax(cand), cand.shape)
        if not todo[j, i]: break
        y, x = ys[j], xs[i]
        Mk = filled[y:y + B, x:x + B]; O = out[y:y + B, x:x + B]; Fx = fixed[y:y + B, x:x + B]
        sand = s_min[j, i] > 60
        mf = Mk.astype(np.float32)
        if Mk.any():
            c = cv2.matchTemplate(S2, mf, cv2.TM_CCORR) - 2 * cv2.matchTemplate(S, O * mf[..., None], cv2.TM_CCORR) + float((O ** 2 * mf[..., None]).sum())
            c = np.maximum(c, 0) / (mf.sum() * 3)
        else: c = np.zeros(ok_any.shape, np.float32)
        st = s_t[y:y + B, x:x + B]
        if s_max[j, i] > 60: c = c + W_RIPPLE * (Cblk - float(Ct[y:y + B, x:x + B][st > 40].mean())) ** 2
        if not sand:
            cs = (ss2 - 2 * cv2.matchTemplate(s_src, st, cv2.TM_CCORR) + float((st ** 2).sum())) / (B * B)
            c = c + W_RIM * np.maximum(cs, 0)
        c = np.where(ok_sand if sand else ok_any, c, np.inf)
        flat = c.ravel(); k = min(12, int(np.isfinite(flat).sum()) - 1)
        best = np.argpartition(flat, k)[:k + 1]; best = best[np.argsort(flat[best])]
        pick = best[flat[best] <= flat[best[0]] * 1.07 + 3.0]; pick = int(pick[rng.integers(len(pick))])
        py, px = divmod(pick, c.shape[1])
        N = S[py:py + B, px:px + B]
        # Lift the new block onto the reference pixels it touches (low frequencies only), so no step shows at their edge.
        if Fx.any() and not Fx.all():
            ff = Fx.astype(np.float32)
            dn = cv2.GaussianBlur((O - N) * ff[..., None], (0, 0), 8) / np.maximum(cv2.GaussianBlur(ff, (0, 0), 8), 1e-3)[..., None]
            N = N + dn * np.clip(cv2.GaussianBlur(ff, (0, 0), 12) * 2.4, 0, 1)[..., None]
        err = ((N - O) ** 2).sum(2) * Mk
        keep = seam(Mk, Fx, np.minimum(err, 60000)) if Mk.any() else np.zeros((B, B), bool)
        soft = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 1.2)
        soft = np.where(Fx, 1.0, np.where(Mk, soft, 0.0))[..., None]
        out[y:y + B, x:x + B] = O * soft + N * (1 - soft)
        filled[y:y + B, x:x + B] = True; todo[j, i] = False; done += 1
        for jj in range(max(0, j - 2), min(len(ys), j + 3)):
            for ii in range(max(0, i - 2), min(len(xs), i + 3)):
                if todo[jj, ii]: frac[jj, ii] = filled[ys[jj]:ys[jj] + B, xs[ii]:xs[ii] + B].mean()
        if done % 1000 == 0: print(f'  {done}/{total} blocks  {time.time() - t0:.0f}s', flush=True)
    print(f'synthesis done in {time.time() - t0:.0f}s')

    # ---- put the lighting back, paint the far open water, sink the outer margins into it
    out = from_eq(out, T3, Td3)
    wdeep = np.where(filled, sstep(150, 215, -sdist), 1.0)
    wdeep = cv2.GaussianBlur(wdeep.astype(np.float32), (0, 0), 5)[..., None]
    grain = (rng.standard_normal((M, M, 1)).astype(np.float32)) * 1.2
    out = out * (1 - wdeep) + (Td3 + grain) * wdeep
    # ---- a few small stones, copied from the reference with their shadows and relit for where they land
    sites = np.array([((sx - MX0) / K, (sy - MY0) / K) for sx, sy in site_positions()], np.float32)
    on_shelf = [bool(lit[int(round(q[1])), int(round(q[0]))]) and sdist[int(round(q[1])), int(round(q[0]))] > 20 for q in sites]
    print(f'{sum(on_shelf)} of {len(sites)} map locations stand on the shelf')
    placed = []; tries = 0
    while len(placed) < N_STONES and tries < 20000:
        tries += 1
        px, py = rng.uniform(40, WORLD - 40, 2); mx, my = (px - MX0) / K, (py - MY0) / K
        if sdist[int(my), int(mx)] < 150 or np.hypot(px - WORLD / 2, py - WORLD / 2) < 610: continue
        if OX - 160 < mx < OX + REF_W + 160 and OY - 80 < my < OY + REF_H + 80: continue
        if np.hypot(sites[:, 0] - mx, sites[:, 1] - my).min() < 125: continue
        if placed and min(np.hypot(mx - a, my - b) for a, b in placed) < 300: continue
        cx, cy, rx, ry = STONE_SPRITES[int(rng.integers(len(STONE_SPRITES)))]
        sc = float(rng.uniform(0.8, 1.1)); bw, bh = int(rx * 2.2), int(ry * 2.2)
        patch = refM[OY + cy - bh:OY + cy + bh, OX + cx - bw:OX + cx + bw]
        gain = T3[int(my), int(mx)] / np.maximum(L3[OY + cy, OX + cx], 6)
        al = np.zeros((2 * bh, 2 * bw), np.float32); cv2.ellipse(al, (bw, bh), (rx, ry), 0, 0, 360, 1.0, -1)
        al = cv2.GaussianBlur(al, (0, 0), 3.5)
        if sc != 1.0:
            patch = cv2.resize(patch, None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA); al = cv2.resize(al, (patch.shape[1], patch.shape[0]), interpolation=cv2.INTER_AREA)
        h2, w2 = patch.shape[0] // 2, patch.shape[1] // 2
        ys, xs = int(my) - h2, int(mx) - w2
        dst = out[ys:ys + patch.shape[0], xs:xs + patch.shape[1]]
        if dst.shape[:2] != patch.shape[:2] or fixed[ys:ys + patch.shape[0], xs:xs + patch.shape[1]].any(): continue
        dst[:] = dst * (1 - al[..., None]) + np.clip(patch * np.clip(gain, 0.7, 1.35), 0, 255) * al[..., None]
        placed.append((mx, my))
    print(f'set down {len(placed)} stones')
    e = np.maximum(np.maximum(-wy, wy - WORLD), np.maximum(wx - WORLD, -wx)) / K
    murk = sstep(60, 380, e + 70 * (fbm((M, M), [180, 60], 41, [1, 0.5]) - 0.5))[..., None]
    out = out * (1 - murk) + (fard + grain) * murk
    out = np.clip(out, 0, 255)
    out[core] = refM[core]                                    # the reference's visible seabed, pixel for pixel
    if work: np.save(os.path.join(work, 'core.npy'), core[R])
    if work: np.save(os.path.join(work, 'fixed.npy'), fixed)
    export(out, fixed, hud, out_dir, work, region)


LO_TILE, LO_STRIDE, LO_N = 976, 960, 2    # half-resolution quarters: 960 + 976 = MASTER / 2

def export(out, fixed, hud, out_dir, work, region=None):
    from PIL import Image
    os.makedirs(out_dir, exist_ok=True)
    rgb = np.ascontiguousarray(out[..., ::-1]).astype(np.uint8)
    if work:
        Image.fromarray(rgb).save(os.path.join(work, 'master.png'))
        x0, y0 = OX, OY + int(TOPBAR)
        Image.fromarray(rgb[y0:y0 + 1713, x0:x0 + REF_W]).save(os.path.join(work, 'ref_view.png'))
    if region: return
    write_tiles(rgb, out_dir)


def write_tiles(rgb, out_dir):
    from PIL import Image
    for f in os.listdir(out_dir):
        if f.endswith('.webp'): os.remove(os.path.join(out_dir, f))
    total = 0
    for j in range(NT):
        for i in range(NT):
            f = os.path.join(out_dir, f't{i}_{j}.webp')
            Image.fromarray(rgb[j * STRIDE:j * STRIDE + TILE, i * STRIDE:i * STRIDE + TILE]).save(f, quality=86, method=6); total += os.path.getsize(f)
    half = Image.fromarray(rgb).resize((MASTER // 2, MASTER // 2), Image.LANCZOS)
    for j in range(LO_N):
        for i in range(LO_N):
            f = os.path.join(out_dir, f'lo{i}_{j}.webp')
            half.crop((i * LO_STRIDE, j * LO_STRIDE, i * LO_STRIDE + LO_TILE, j * LO_STRIDE + LO_TILE)).save(f, quality=80, method=6); total += os.path.getsize(f)
    meta = {'unitsPerPixel': K, 'x0': MX0, 'y0': MY0, 'size': MASTER, 'tile': TILE, 'stride': STRIDE, 'count': NT,
            'loTile': LO_TILE, 'loStride': LO_STRIDE, 'loCount': LO_N, 'deep': DEEP_HEX}
    with open(os.path.join(out_dir, 'terrain.json'), 'w') as f: json.dump(meta, f, indent=1); f.write('\n')
    print(f'wrote {NT * NT} tiles and {LO_N * LO_N} quarters to {out_dir}: {total / 1e6:.2f} MB', meta)


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--tiles':     # re-cut tiles from a master image: --tiles master.png out_dir
        from PIL import Image
        write_tiles(np.asarray(Image.open(sys.argv[2]).convert('RGB')), sys.argv[3])
    else:
        main()
