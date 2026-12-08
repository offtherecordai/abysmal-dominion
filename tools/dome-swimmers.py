"""Draws the Dominion's ambient sea life: two shark silhouettes and a whale.

Each one is a small picture with its soft teal light already painted in, so the game never has to blur or
shadow anything while they swim (see src/ui/domeswim.ts). All of them face right.

    python3 tools/dome-swimmers.py [out_dir]          (default: public/sprites/ambient)
"""
import sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter

SS = 5  # drawn this many times larger, then scaled down, for smooth edges


def path(points, steps=18):
    """A closed outline. Each entry is (x, y) for a straight run or (cx, cy, x, y) for a curve to (x, y)."""
    out = [points[0][-2:]]
    for p in points[1:]:
        x0, y0 = out[-1]
        if len(p) == 2:
            out.append(p)
        else:
            cx, cy, x1, y1 = p
            for i in range(1, steps + 1):
                t = i / steps
                out.append(((1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y1))
    return out


def mask_of(size, shapes, pad, soften=1.6):
    w, h = size
    m = Image.new('L', ((w + pad * 2) * SS, (h + pad * 2) * SS), 0)
    d = ImageDraw.Draw(m)
    for pts in shapes:
        d.polygon([((x + pad) * SS, (y + pad) * SS) for x, y in path(pts)], fill=255)
    # Blur, then tighten again: rounds the fin tips and joins without thinning the body.
    m = m.filter(ImageFilter.GaussianBlur(soften * SS))
    return m.point(lambda v: max(0, min(255, int((v - 128) * 3.2 + 128))))


def tint(mask, rgb, strength):
    """A flat colour whose alpha is the mask times `strength`."""
    return Image.merge('RGBA', (*[Image.new('L', mask.size, c) for c in rgb], mask.point(lambda v: int(v * strength))))


def lit(size, shapes, pad, out_w, halo=0.30, rim=0.4, body=0.93):
    """A dark silhouette with light from the surface on its back and a soft teal halo around it."""
    m = mask_of(size, shapes, pad)
    W, H = m.size
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    # Halo: the shape, widened and faded.
    wide = m.filter(ImageFilter.GaussianBlur(size[1] * 0.085 * SS))
    img.alpha_composite(tint(wide, (64, 208, 240), halo))
    # Body: deep navy, a little lighter toward the back.
    grad = Image.new('RGBA', (1, H))
    top, bot = (26, 78, 104), (5, 20, 34)
    y0, y1 = pad * SS, (pad + size[1]) * SS
    for y in range(H):
        t = min(1, max(0, (y - y0) / max(1, y1 - y0)))
        t = t ** 0.7
        grad.putpixel((0, y), tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)) + (255,))
    fill = grad.resize((W, H))
    fill.putalpha(m.point(lambda v: int(v * body)))
    img.alpha_composite(fill)
    # Rim light along the upper edges: the shape minus itself moved down a touch.
    edge = ImageChops.subtract(m, ImageChops.offset(m, 0, int(size[1] * 0.03 * SS)))
    edge = ImageChops.multiply(edge, m).filter(ImageFilter.GaussianBlur(1.1 * SS))
    img.alpha_composite(tint(edge, (150, 236, 255), rim))
    out_h = round(out_w * H / W)
    return img.resize((out_w, out_h), Image.LANCZOS)


SHARK_A = [[
    (290, 58), (262, 40, 225, 36), (200, 33, 182, 32),
    (176, 14, 150, 4), (158, 22, 146, 34),                      # dorsal fin
    (120, 38, 98, 43), (90, 36), (92, 42, 84, 45), (72, 47, 62, 49),
    (44, 36, 22, 6), (32, 30, 36, 50), (30, 62, 24, 84), (46, 70, 62, 60),   # tail
    (80, 62, 96, 64), (88, 72), (98, 68, 106, 66), (120, 70, 132, 72), (124, 82), (136, 77, 146, 75),
    (170, 80, 190, 79), (180, 92, 160, 114), (200, 100, 222, 76),            # pectoral fin
    (250, 76, 272, 68), (286, 64, 290, 58),
]]
SHARK_B = [[  # a thresher: the long scythe of a tail
    (350, 66), (328, 50, 300, 46), (280, 43, 262, 42),
    (256, 26, 236, 16), (242, 34, 230, 44),
    (200, 48, 176, 54), (160, 57, 150, 59),
    (96, 22, 14, 12), (90, 44, 136, 64), (128, 76, 122, 88), (140, 78, 152, 70),
    (180, 74, 200, 76), (192, 88), (204, 82, 214, 80), (236, 84, 252, 83),
    (240, 104, 216, 124), (262, 108, 284, 80),
    (312, 80, 334, 74), (347, 71, 350, 66),
]]
WHALE = [[  # a sperm whale: the blunt head, the low hump, the flukes
    (446, 52), (400, 38, 340, 40), (280, 41, 236, 48), (214, 51, 204, 50),
    (194, 40, 184, 44), (178, 52, 164, 58),
    (120, 68, 92, 76),
    (64, 76, 24, 48), (44, 64, 46, 82), (42, 98, 22, 114), (66, 92, 92, 90),
    (150, 108, 220, 118), (300, 128, 372, 122), (410, 120), (430, 117), (432, 110), (450, 108),
    (464, 104, 464, 80), (464, 56, 446, 52),
], [  # the flipper
    (354, 118), (342, 144, 312, 150), (328, 134, 328, 118),
]]
SPRITES = {
    'shark_a': lambda: lit((300, 120), SHARK_A, 16, 232),
    'shark_b': lambda: lit((360, 132), SHARK_B, 16, 272),
    'whale': lambda: lit((470, 170), WHALE, 22, 520, halo=0.26, rim=0.34),
}

if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else 'public/sprites/ambient'
    import os
    os.makedirs(out, exist_ok=True)
    for name, make in SPRITES.items():
        im = make()
        im.save(f'{out}/{name}.webp', 'WEBP', quality=90, method=6, alpha_quality=92)
        print(name, im.size, im.size[0] / im.size[1], os.path.getsize(f'{out}/{name}.webp'))
