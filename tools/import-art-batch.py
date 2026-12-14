#!/usr/bin/env python3
"""
Bring an art-team delivery (the cumulative "Art Batch" zip, unpacked) into the game: every picture is resized to what
the game draws, converted to WebP and written where the code looks for it.

    python3 -I tools/import-art-batch.py /path/to/unpacked/batch

Folders in the delivery follow docs/ART_TEAM_PROMPT.md (priority_1_biomes … priority_9_hadal). Pictures held back
for revision (the alternate hero outfits) are not imported. Needs Pillow.
"""
import os, sys
from PIL import Image

SRC = sys.argv[1]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, 'public')
done = []


def load(rel):
    return Image.open(os.path.join(SRC, rel))


def save(im, dst, q=88, max_w=None, max_h=None):
    if max_w and im.width > max_w:
        im = im.resize((max_w, round(im.height * max_w / im.width)), Image.LANCZOS)
    if max_h and im.height > max_h:
        im = im.resize((round(im.width * max_h / im.height), max_h), Image.LANCZOS)
    alpha = im.mode in ('RGBA', 'LA', 'P') and ('A' in im.mode or 'transparency' in im.info)
    im = im.convert('RGBA' if alpha else 'RGB')
    path = os.path.join(PUB, dst)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, 'WEBP', quality=q, alpha_quality=100, method=6)
    done.append((dst, im.size, os.path.getsize(path)))


def fit_to(im, w, h):
    """Trim to the visible pixels and centre in a w x h canvas (a fleet skin over its class's own frame)."""
    im = im.convert('RGBA')
    im = im.crop(im.split()[-1].getbbox())
    k = min(w * 0.94 / im.width, h * 0.94 / im.height)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    out = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    out.paste(im, ((w - im.width) // 2, (h - im.height) // 2), im)
    return out


BIOMES = ['forest', 'volcanic', 'graveyard', 'rift', 'empire', 'depths']
for b in BIOMES:
    p = f'priority_1_biomes/biome_{b}'
    save(load(f'{p}_tile.png'), f'terrain/biome_{b}.webp', q=84)
    for k in ('prop1', 'prop2', 'prop3', 'node', 'creature'):
        save(load(f'{p}_{k}.png'), f'sprites/biomes/{b}_{k}.webp', q=88)
    save(load(f'{p}_header.png'), f'sprites/biomes/{b}_header.webp', q=82)

for a in ('salvo', 'flare', 'deflector', 'beacon'):
    save(load(f'priority_2_abilities/fx_{a}.png'), f'sprites/fx/{a}.webp', q=86, max_w=2048)
    save(load(f'priority_2_abilities/icon_{a}.png'), f'sprites/fx/icon_{a}.webp', q=90, max_w=128)

for r in ('magmacore', 'academy', 'sickbay', 'drydock', 'messhall', 'quarters'):
    save(load(f'priority_3_interiors/interior_{r}.png'), f'sprites/interiors/{r}.webp', q=80, max_w=1600)

# The four faction heroes: art id -> hero id in data/heroes.ts.
HERO_ID = {'brass': 'brandt', 'drowned': 'asher', 'tideborn': 'marisol', 'rift': 'sable'}
for f, hid in HERO_ID.items():
    save(load(f'priority_4_heroes/hero_{f}.png'), f'sprites/heroes/{hid}.webp', q=86)
    for i in (1, 2, 3):
        save(load(f'priority_4_heroes/hero_{f}_idle{i}.png'), f'sprites/heroes/{hid}_idle{i}.webp', q=84)
    save(load(f'priority_4_heroes/crest_{f}.png'), f'sprites/crests/{f}.webp', q=90, max_w=160)

for i in range(1, 9):
    save(load(f'priority_5_intro/intro_0{i}.png'), f'sprites/intro/intro_0{i}.webp', q=78, max_w=810)

SUB_BASE = {'scout': (1024, 344), 'striker': (1024, 423), 'dreadnought': (1024, 375), 'rally': (1024, 432)}
for sk in ('ember', 'glacier', 'sovereign'):
    for sub, (w, h) in SUB_BASE.items():
        save(fit_to(load(f'priority_6_cosmetics/skin_{sk}_{sub}.png'), w, h), f'sprites/fleet/{sk}_{sub}.webp', q=88, max_w=640)
    save(load(f'priority_6_cosmetics/skin_{sk}_thumb.png'), f'sprites/fleet/{sk}_thumb.webp', q=88)
for t in ('bubbles_gold', 'spark_violet', 'ink_shadow'):
    save(load(f'priority_6_cosmetics/trail_{t}.png'), f'sprites/trails/{t}.webp', q=88)
for d in ('lantern_post', 'coral_garden', 'anchor_monument', 'kelp_arch', 'pearl_fountain', 'brass_statue'):
    save(load(f'priority_6_cosmetics/deco_{d}.png'), f'sprites/decos/{d}.webp', q=88)

for sp in ('glass_squid', 'jelly_bloom', 'gulper_eel', 'tube_worms', 'ghost_shark', 'sea_angels'):
    save(load(f'priority_7_species/species_{sp}.png'), f'sprites/species/{sp}.webp', q=88)

for r in ('antechamber', 'glyphhall', 'vault'):
    save(load(f'priority_8_puzzles/ruin_{r}.png'), f'sprites/ruins/{r}.webp', q=78, max_w=810)
for i in range(1, 9):
    save(load(f'priority_8_puzzles/glyph_{i}.png'), f'sprites/ruins/glyph_{i}.webp', q=88, max_w=128)
save(load('priority_8_puzzles/ruin_mechanism.png'), 'sprites/ruins/mechanism.webp', q=88, max_w=480)

save(load('priority_9_hadal/hadal_field.png'), 'sprites/hadal/field.webp', q=78, max_w=810)
for k in ('base_west', 'base_east', 'point', 'station', 'junction'):
    save(load(f'priority_9_hadal/hadal_{k}.png'), f'sprites/hadal/{k}.webp', q=88, max_w=192)

total = sum(x[2] for x in done)
for dst, size, n in done:
    print(f'{dst:44s} {size[0]:>5}x{size[1]:<5} {n / 1024:7.1f} KB')
print(f'{len(done)} files, {total / 1e6:.2f} MB')
