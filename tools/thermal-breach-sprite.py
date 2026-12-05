"""
Thermal-Breach dome sprite: cuts the painted artwork (dome + plasma jets on a dark seabed) out to a transparent map
sprite, and moves the few warm tones (rust plating, olive kelp) into the game's cool palette.

  python3 tools/thermal-breach-sprite.py assets/art/2118.jpg public/sprites/map/thermal_breach.webp

Alpha is built from three parts:
  structure  GrabCut inside a hand-placed outline of the dome and its machinery (opaque)
  plasma     how far a pixel rises above the dark seabed (bright = opaque), un-mixed from the seabed colour
  plumes     the dark teal vent smoke, keyed more gently inside two hand-placed regions
Everything but the structure fades out radially so the jets end softly inside the sprite's box.
"""
import sys
import numpy as np
import cv2
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
SIZE = int(sys.argv[3]) if len(sys.argv) > 3 else 792
DEBUG = sys.argv[4] if len(sys.argv) > 4 else ''

img = np.asarray(Image.open(SRC).convert('RGB'))
N = img.shape[0]
K = N / 1000.0  # outlines below are in a 1000-px frame
rgb = img.astype(np.float32) / 255.0
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N

def smooth(lo, hi, v):
    t = np.clip((v - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)
def poly(points, feather=0):
    m = np.zeros((N, N), np.uint8)
    cv2.fillPoly(m, [np.round(np.array(points, np.float32) * K).astype(np.int32)], 255)
    if feather: m = cv2.GaussianBlur(m, (0, 0), feather * K)
    return m.astype(np.float32) / 255
def ellipse(cx, cy, rx, ry):
    return np.sqrt(((xx - cx / 1000) / (rx / 1000)) ** 2 + ((yy - cy / 1000) / (ry / 1000)) ** 2)

# ---- 1. structure: outline -> GrabCut ----
OUTLINE = [(304, 186), (312, 250), (395, 232), (440, 196), (478, 172), (518, 172), (560, 198), (640, 218), (688, 190), (705, 196), (712, 236),
           (752, 250), (770, 246), (800, 290), (818, 330), (820, 420), (842, 440), (846, 600), (838, 700), (800, 726), (700, 730), (640, 712),
           (575, 712), (540, 730), (470, 740), (400, 726), (300, 728), (236, 700), (180, 640), (176, 520), (196, 468), (206, 432), (268, 420),
           (286, 380), (300, 300), (298, 190)]
outline = poly(OUTLINE)
sure_fg = cv2.erode((outline * 255).astype(np.uint8), np.ones((int(46 * K), int(46 * K)), np.uint8))
sure_bg = 255 - cv2.dilate((outline * 255).astype(np.uint8), np.ones((int(30 * K), int(30 * K)), np.uint8))
gc = np.full((N, N), cv2.GC_PR_BGD, np.uint8)
gc[outline > 0.5] = cv2.GC_PR_FGD
gc[sure_fg > 0] = cv2.GC_FGD
gc[sure_bg > 0] = cv2.GC_BGD
small = cv2.resize(img, (N // 2, N // 2), interpolation=cv2.INTER_AREA)
gcs = cv2.resize(gc, (N // 2, N // 2), interpolation=cv2.INTER_NEAREST)
bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
cv2.grabCut(cv2.cvtColor(small, cv2.COLOR_RGB2BGR), gcs, None, bgd, fgd, 6, cv2.GC_INIT_WITH_MASK)
struct = ((gcs == cv2.GC_FGD) | (gcs == cv2.GC_PR_FGD)).astype(np.uint8) * 255
struct = cv2.morphologyEx(struct, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
struct = cv2.morphologyEx(struct, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
struct = cv2.resize(struct, (N, N), interpolation=cv2.INTER_LINEAR)
struct = cv2.GaussianBlur(struct, (0, 0), 1.6 * K).astype(np.float32) / 255
struct = smooth(0.35, 0.75, struct)

# ---- 2. plasma: brightness above the seabed ----
V = rgb.max(axis=2)
sat = (V - rgb.min(axis=2)) / np.maximum(V, 1e-4)
plasma = smooth(0.34, 0.74, V)
# rock highlights are grey-blue and dull; plasma is vivid or near white
plasma *= np.clip(smooth(0.28, 0.5, sat) + smooth(0.8, 0.95, V), 0, 1) * 0.35 + 0.65

# ---- 3. plumes ----
PLUME_L = [(238, 350), (300, 300), (296, 180), (250, 60), (230, 0), (40, 0), (60, 120), (130, 240), (170, 330)]
PLUME_R = [(590, 0), (600, 80), (640, 150), (700, 150), (740, 60), (730, 0)]
PLUME_M = [(370, 0), (380, 70), (430, 110), (480, 80), (490, 0)]
plume_region = np.clip(poly(PLUME_L, 22) + poly(PLUME_R, 18) + poly(PLUME_M, 16), 0, 1)
plume = smooth(0.2, 0.46, V) * plume_region * 0.9

# ---- 4. where things may show ----
r = np.sqrt((xx - 0.5) ** 2 + ((yy - 0.47) * 1.04) ** 2)
fall = (1 - smooth(0.30, 0.497, r)) ** 1.25
ground = 1 - smooth(0.745, 0.83, yy)                     # nothing spills across the seabed under the dome
sub = smooth(0.8, 1.7, ellipse(150, 706, 80, 64))        # the attacking sub at lower left is not part of the dome
soft = np.maximum(plasma, plume) * fall * ground * sub
# seabed the dome stands on: a soft contact patch, so the cut-out does not float
base = (1 - smooth(0.45, 1.0, ellipse(520, 712, 330, 70))) * 0.8 * sub
alpha = np.clip(np.maximum(np.maximum(struct * sub + (1 - sub) * 0, soft), base * (1 - smooth(0.80, 0.86, yy))), 0, 1)

# ---- 5. glow colour: alpha carries the intensity, so lift the colour itself (no dark seabed left in the jets) ----
lift = np.maximum(V, 0.66) / np.maximum(V, 0.05)
bright = np.clip(rgb * lift[..., None], 0, 1)
solid = np.maximum(struct * sub, base)[..., None]
plumeish = (plume_region * (1 - plasma))[..., None]            # vent smoke stays dark teal
glowcol = bright * (1 - plumeish * 0.55) + rgb * (plumeish * 0.55)
col = rgb * solid + glowcol * (1 - solid)

# ---- 6. warm tones -> cool palette ----
hsv = cv2.cvtColor(col.astype(np.float32), cv2.COLOR_RGB2HSV)  # H 0-360, S 0-1, V 0-1
h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
# rust, copper, red and olive: every hue from 338 round to 140 moves to steel blue or emerald
h2 = np.interp(h, [0, 45, 70, 140, 338, 360], [218, 218, 160, 140, 338, 218]).astype(np.float32)
moved = np.clip(np.abs(h2 - h) / 90.0, 0, 1)
rust = ((h < 60) | (h > 338)).astype(np.float32)
s2 = s * (1 - 0.45 * moved * rust)            # rust reads as cold steel, not as saturated blue paint
# dull rose and mauve plating (what rust looks like in shadow) also goes to steel; vivid magenta plasma is left alone
dull = (1 - smooth(0.5, 0.72, v)) * (1 - smooth(0.55, 0.8, s)) * smooth(282, 300, h2) * (h2 <= 338.5)
dull = np.maximum(dull, (1 - smooth(0.42, 0.6, v)) * smooth(296, 312, h2) * (h2 <= 338.5))
h3 = h2 + (222 - h2) * dull
s3 = s2 * (1 - 0.3 * dull)
col = cv2.cvtColor(np.dstack([h3, s3, v]).astype(np.float32), cv2.COLOR_HSV2RGB)

out = np.dstack([np.clip(col, 0, 1), alpha])
big = Image.fromarray((out * 255 + 0.5).astype(np.uint8), 'RGBA')
res = big.resize((SIZE, SIZE), Image.LANCZOS)
if OUT.endswith('.webp'): res.save(OUT, 'WEBP', quality=88, method=6, alpha_quality=92)
else: res.save(OUT)
if DEBUG:
    Image.fromarray((struct * 255).astype(np.uint8)).resize((1000, 1000)).save(DEBUG + '/struct.png')
    Image.fromarray((alpha * 255).astype(np.uint8)).resize((1000, 1000)).save(DEBUG + '/alpha.png')
    for name, bgc in (('navy', (9, 20, 38)), ('light', (40, 70, 110))):
        bgi = Image.new('RGBA', (1000, 1000), bgc + (255,))
        bgi.alpha_composite(big.resize((1000, 1000), Image.LANCZOS))
        bgi.convert('RGB').save(f'{DEBUG}/comp_{name}.png')
    hs = cv2.cvtColor(np.asarray(res.convert('RGB')).astype(np.float32) / 255, cv2.COLOR_RGB2HSV)
    a = np.asarray(res)[..., 3] > 40
    warm = ((hs[..., 0] < 75) | (hs[..., 0] > 340)) & (hs[..., 1] > 0.12) & (hs[..., 2] > 0.12) & a
    print('warm px after recolour:', int(warm.sum()), 'of', int(a.sum()))
