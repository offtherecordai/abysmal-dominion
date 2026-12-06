"""
Make the iOS and Android app icons and launch screens from the game's art.
Run from the repository root after changing the art:   python3 tools/app-icons.py   (needs Pillow)

  assets/app-icon.png        1024 x 1024 icon source (the same crop of the key art as the web icon)
  assets/art/abysmal_dominion_key_art.png   the launch-screen picture (with the title)

Every output keeps the size of the file Capacitor created, so the native projects need no other change.
"""
import glob
import os
from PIL import Image, ImageDraw

BG = (3, 10, 20)  # #030a14, the loading screen's colour (index.html)
ICON = Image.open('assets/app-icon.png').convert('RGB')
KEY = Image.open('assets/art/abysmal_dominion_key_art.png').convert('RGB')


def icon(size):
    return ICON.resize((size, size), Image.LANCZOS)


def round_icon(size):
    im = icon(size).convert('RGBA')
    mask = Image.new('L', (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
    im.putalpha(mask)
    return im


def splash(w, h):
    out = Image.new('RGB', (w, h), BG)
    side = int(min(w, h) * 0.72)
    art = KEY.resize((side, side), Image.LANCZOS)
    # Fade the square art's edges into the background so it does not read as a pasted box.
    fade = Image.new('L', (side, side), 0)
    d = ImageDraw.Draw(fade)
    steps = max(1, side // 10)
    for i in range(steps):
        d.rectangle((i, i, side - 1 - i, side - 1 - i), outline=int(255 * (i + 1) / steps))
    d.rectangle((steps, steps, side - 1 - steps, side - 1 - steps), fill=255)
    out.paste(art, ((w - side) // 2, (h - side) // 2), fade)
    return out


def replace(path, make, palette=False):
    w, h = Image.open(path).size
    im = make(w, h)
    # Launch screens are mostly flat background: a 256-colour palette keeps them a fraction of the size.
    if palette:
        im = im.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
    im.save(path, optimize=True)


for p in glob.glob('ios/App/App/Assets.xcassets/AppIcon.appiconset/*.png'):
    replace(p, lambda w, h: icon(w))
for p in glob.glob('ios/App/App/Assets.xcassets/Splash.imageset/*.png'):
    replace(p, splash, palette=True)

res = 'android/app/src/main/res'
for p in glob.glob(f'{res}/mipmap-*/ic_launcher.png'):
    replace(p, lambda w, h: icon(w))
for p in glob.glob(f'{res}/mipmap-*/ic_launcher_round.png'):
    replace(p, lambda w, h: round_icon(w))
# Adaptive icon foreground: full bleed; the launcher's mask shows the middle two thirds.
for p in glob.glob(f'{res}/mipmap-*/ic_launcher_foreground.png'):
    replace(p, lambda w, h: icon(w))
for p in glob.glob(f'{res}/drawable*/splash.png'):
    replace(p, splash, palette=True)
print('icons and launch screens written')
