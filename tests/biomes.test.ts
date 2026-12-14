import { describe, expect, it } from 'vitest';
import { BIOMES, BIOME_FIELDS, biomeAt, pocketBiome } from '../src/core/biomes';
import { CENTER, R_DEAD, nodePos } from '../src/core/mapgeo';
import { ensureNodes } from '../src/core/gather';
import { newGame } from '../src/core/state';

describe('Trench Map biomes', () => {
  it('six biomes, three fields each, none overlapping and none over the Dead Zone centre', () => {
    expect(BIOMES).toHaveLength(6);
    expect(BIOME_FIELDS).toHaveLength(18);
    for (let i = 0; i < BIOME_FIELDS.length; i++) for (let j = i + 1; j < BIOME_FIELDS.length; j++) {
      const a = BIOME_FIELDS[i], b = BIOME_FIELDS[j];
      expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.id} / ${b.id}`).toBeGreaterThan(a.r + b.r);
    }
    for (const f of BIOME_FIELDS) expect(Math.hypot(f.x - CENTER, f.y - CENTER)).toBeGreaterThan(R_DEAD);
  });
  it('a field is found from inside it, and only signature pockets wear its deposit art', () => {
    const f = BIOME_FIELDS.find((x) => x.biome === 'volcanic')!;
    expect(biomeAt(f.x, f.y)?.id).toBe(f.id);
    expect(biomeAt(CENTER, CENTER)).toBeNull();
    expect(pocketBiome('gas', f.x, f.y)).toBe('volcanic');
    expect(pocketBiome('kelp', f.x, f.y)).toBeNull();
  });
  it('the real pocket layout puts biome deposits on the map', () => {
    const s = newGame(Date.UTC(2026, 11, 13));
    ensureNodes(s);
    const dressed = (s.gather?.nodes ?? []).filter((n) => { const p = nodePos(s.world, n); return p && pocketBiome(n.kind, p.x, p.y); });
    expect(dressed.length).toBeGreaterThan(10);
  });
});
