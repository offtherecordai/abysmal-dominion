"""The walkers' sprite sheets, cleaned up for the game (src/ui/paintedlife.ts reads them).

Reads the art pack's sheets (assets/art/crew_original/crew-<role>.webp: 9 frames in a row, of differing widths per
role) and writes public/sprites/dome/painted/life/crew-<role>.<hash>.webp with every frame in a cell of the same size
(CELL x 128), registered so the body never jumps between frames:

  - each frame is placed so its torso's middle (rows 40-60 of 128) sits at the cell's middle, so the walk cycle no
    longer twitches sideways (it moved up to 11 px between frames in the art pack's sheets)
  - the feet stay on the cell's bottom row (they already were)
  - the walk-away frames are all turned the same way (up and to the right): in the art pack some were drawn turned
    the other way, so the walker flipped back and forth while walking away

Frame order (unchanged): 0 standing facing the camera, 1-4 walking right, 5 standing seen from behind, 6-8 walking away.
Names carry a hash of the contents so phones fetch a changed sheet (src/ui/crewfiles.json lists them).

Run: python3 tools/crew-sheets.py
"""
import glob
import hashlib
import json
import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets/art/crew_original')
OUT = os.path.join(ROOT, 'public/sprites/dome/painted/life')
CELL, H = 88, 128
WIDTH = {'engineer': 70, 'medic': 70, 'diver': 70, 'guard': 70, 'scientist': 74, 'worker': 76}
# walk-away frames 6, 7, 8 drawn turned to the left in the art pack (mirrored here so all turn up-right)
AWAY_MIRROR = {'engineer': (False, True, False), 'medic': (False, True, False), 'diver': (False, True, False),
               'guard': (False, True, False), 'scientist': (True, True, False), 'worker': (False, True, True)}


def torso_x(a):
    xs = [np.nonzero(a[y] > 100)[0].mean() for y in range(40, 60) if (a[y] > 100).any()]
    return float(np.mean(xs))


def main():
    files = {}
    # only the game's copies (crew-<role>.<hash>.webp); the art pack's sheets stay (the crew screen shows faces from them)
    for f in glob.glob(os.path.join(OUT, 'crew-*.*.webp')):
        os.remove(f)
    for role, w in WIDTH.items():
        src = Image.open(os.path.join(SRC, f'crew-{role}.webp')).convert('RGBA')
        sheet = Image.new('RGBA', (CELL * 9, H), (0, 0, 0, 0))
        for i in range(9):
            fr = src.crop((i * w, 0, (i + 1) * w, H))
            if i >= 6 and AWAY_MIRROR[role][i - 6]:
                fr = fr.transpose(Image.FLIP_LEFT_RIGHT)
            cx = torso_x(np.asarray(fr)[..., 3])
            sheet.alpha_composite(fr, (int(round(i * CELL + CELL / 2 - cx)), 0))
        tmp = os.path.join(OUT, f'crew-{role}.tmp.webp')
        sheet.save(tmp, 'WEBP', lossless=True)
        h = hashlib.sha256(open(tmp, 'rb').read()).hexdigest()[:10]
        os.rename(tmp, os.path.join(OUT, f'crew-{role}.{h}.webp'))
        files[role] = f'dome/painted/life/crew-{role}.{h}.webp'
    with open(os.path.join(ROOT, 'src/ui/crewfiles.json'), 'w') as f:
        json.dump(files, f, indent=1)


if __name__ == '__main__':
    main()
