# Usage: python3 tools/painted-footprints.py . src/ui/paintedfoot.json   (re-run after new building art)
# Each painted building's ground footprint, from its picture: for 24 slices across the picture, how far in front of
# the pad middle its base reaches (the lowest solid pixel). The back edge is assumed to mirror the front (the deck is
# seen at an angle, so a base looks like a squashed shape about its pad middle). Fractions of the picture's width.
import json, re, sys
from PIL import Image
import numpy as np
repo = sys.argv[1]
ts = open(f'{repo}/src/ui/painted.ts').read()
pads = {}
for b, body in re.findall(r"^  (\w+): \{ (2: [0-9.]+, 3: [0-9.]+) \},", ts, re.M):
    for st, v in re.findall(r"(\d): ([0-9.]+)", body): pads[f'{b}-s{st}'] = float(v)
N = 24
out = {}
import glob, os
for f in sorted(glob.glob(f'{repo}/public/sprites/buildings/painted/*.webp')):
    key = os.path.basename(f)[:-5]
    pad = pads.get(key, 0.74)
    a = np.array(Image.open(f).convert('RGBA'))[:, :, 3] > 110
    H, W = a.shape; pr = pad * H
    rows = np.arange(H)[:, None]
    low = np.where(a.any(0), (a * rows).max(0), -1)  # lowest solid row per column
    prof = []
    for i in range(N):
        seg = low[int(i * W / N):int((i + 1) * W / N)]
        d = (seg.max() - pr) / W
        # a slice of roof or crane that overhangs the deck (solid but ending above the pad middle) still keeps
        # walkers out from under it
        if seg.max() >= 0.55 * H: d = max(d, 0.03)
        prof.append(round(float(d), 3) if d > 0.004 else 0)
    out[key] = prof
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
print(len(out), 'pictures'); print('magmacore', out['magmacore']); print('subdock', out['subdock']); print('sickbay', out['sickbay'])
