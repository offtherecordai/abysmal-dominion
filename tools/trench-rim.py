"""
The Trench Map's rim: the seabed plateau steps down through two darker shelves and dissolves into the abyss.

Writes public/terrain/rim.webp, one image with alpha that the map lays over the painted seabed (src/ui/terrain.ts,
RIM). It is clear over the playable grid, dims the ground just inside the lip, darkens in two uneven steps past the
grid's edge and is solid deep water well before the painting ends, so the painting's straight border never shows.
It reaches far past the painting, so the camera never sees the image's own edge either.

    python3 tools/trench-rim.py
"""
import numpy as np
from PIL import Image

GRID_UNITS = 3000.0          # the 300 x 300 grid in world units
REACH = 1400.0               # world units the image extends past the grid on every side (src/ui/terrain.ts RIM.reach)
N = 2048                     # pixels per side
CORNER = 210.0               # the plateau's corners are rounded by this radius
rng = np.random.default_rng(20261205)


def noise(period_units: float) -> np.ndarray:
    """Smooth value noise in [-1, 1] with features about `period_units` across."""
    cells = max(2, int(round((GRID_UNITS + 2 * REACH) / period_units)))
    small = Image.fromarray((rng.random((cells, cells)) * 255).astype(np.uint8))
    return np.asarray(small.resize((N, N), Image.BICUBIC), dtype=np.float32) / 127.5 - 1.0


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


span = GRID_UNITS + 2 * REACH
ax = (np.arange(N, dtype=np.float32) + 0.5) / N * span - REACH
x, y = np.meshgrid(ax, ax)
# Signed distance to the rounded square of the grid: negative inside, positive out in the water.
half = GRID_UNITS / 2
qx, qy = np.abs(x - half) - (half - CORNER), np.abs(y - half) - (half - CORNER)
sd = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - CORNER
# An uneven coastline: broad bays and headlands plus fine chipping.
s = sd + noise(700) * 62 + noise(190) * 20 + noise(60) * 6

lip = -40.0                                   # where the plateau breaks
step1 = lip + 82 + noise(520) * 28            # the first shelf ends here
step2 = step1 + 78 + noise(430) * 26          # the second shelf ends here; past it the ground is gone

alpha = smooth(-190, lip, s) * 0.2                                   # the ground dips toward the edge
alpha = np.where(s > lip, 0.5, alpha)                                # first shelf
alpha = np.where(s > step1, 0.76, alpha)                             # second shelf
alpha = np.where(s > step2, 0.76 + 0.24 * smooth(step2, step2 + 68, s), alpha)
# A short shadow under each lip gives the steps their depth; soft edges keep them from looking cut out.
for edge in (lip, step1):
    alpha = alpha + np.where(s > edge, (1 - smooth(edge, edge + 34, s)) * 0.13, 0)
alpha = np.clip(alpha, 0, 1)
alpha = np.asarray(Image.fromarray((alpha * 255).astype(np.uint8)).resize((N, N)).filter(__import__('PIL.ImageFilter', fromlist=['x']).GaussianBlur(1.1)), dtype=np.float32) / 255

# Colour: cool navy near the shelves, sinking to near-black blue far out. A faint violet drift keeps it from being flat.
far = smooth(120, 1100, s)[..., None]
near_c, far_c = np.array([7, 30, 66], np.float32), np.array([2, 8, 26], np.float32)
rgb = near_c * (1 - far) + far_c * far
rgb += (noise(900)[..., None] * np.array([3, 1, 7], np.float32)) * (1 - far * 0.5)
out = np.dstack([np.clip(rgb, 0, 255), alpha[..., None] * 255]).astype(np.uint8)
Image.fromarray(out, 'RGBA').save('public/terrain/rim.webp', quality=82, alpha_quality=92, method=6)
r, g, b = out[..., 0].astype(int), out[..., 1].astype(int), out[..., 2].astype(int)
assert (b >= r).all() and (b >= g).all(), 'the rim must stay in the cool palette'
print('rim.webp', N, 'px;', 'clear over', round(float((alpha[(sd < -200)]).max()), 3), 'max alpha inside the grid;', 'solid by sd', round(float(sd[alpha < 0.985].max()), 1))
