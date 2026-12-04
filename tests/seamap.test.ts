import { describe, expect, it } from 'vitest';
import { createWorld } from '../src/core/world';
import { BEAM_HALF, BEAM_RANGE, inCone, monsterSpawns, tilePos, worldSize } from '../src/ui/seamap';
import { SEA_MONSTERS } from '../src/data/content';
import { deserialize, serialize } from '../src/core/save';
import { newGame, type March } from '../src/core/state';
import { runCommand } from '../src/core/commands';

describe('open-ocean map layout', () => {
  const w = createWorld(12345);
  it('places every location inside the seafloor, the same way every time', () => {
    const size = worldSize(w);
    for (const t of w.tiles) {
      const p = tilePos(t);
      expect(p.x).toBeGreaterThan(0); expect(p.x).toBeLessThan(size);
      expect(p.y).toBeGreaterThan(0); expect(p.y).toBeLessThan(size);
      expect(tilePos(t)).toEqual(p);
    }
  });
  it('keeps neighbouring locations from piling on top of each other', () => {
    const placed = w.tiles.filter((t) => t.kind !== 'trench').map(tilePos);
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
      expect(Math.hypot(placed[i].x - placed[j].x, placed[i].y - placed[j].y)).toBeGreaterThan(60);
    }
  });
});

describe('Leviathans and Krakens on the open ocean', () => {
  it('scatters every Leviathan and Kraken on its own open-water spot', () => {
    const w = createWorld(777);
    const spawns = monsterSpawns(w);
    for (const b of SEA_MONSTERS) expect(spawns.some((s) => s.def.id === b.id), b.id).toBe(true);
    expect(spawns.every((s) => s.key.startsWith('monster:'))).toBe(true);
    expect(new Set(spawns.map((s) => `${Math.round(s.x)},${Math.round(s.y)}`)).size).toBe(spawns.length);
  });
});

describe('searchlight cone', () => {
  it('lights what is ahead of the beam and within range, and nothing behind or beside it', () => {
    expect(inCone(0, 0, 0, 300, 0)).toBe(true);
    expect(inCone(0, 0, 0, 300, Math.tan(BEAM_HALF * 0.9) * 300)).toBe(true);
    expect(inCone(0, 0, 0, 300, Math.tan(BEAM_HALF * 1.2) * 300)).toBe(false);
    expect(inCone(0, 0, 0, -300, 0)).toBe(false);
    expect(inCone(0, 0, 0, BEAM_RANGE + 1, 0)).toBe(false);
  });
  it('handles beams pointing across the ±180° seam', () => {
    expect(inCone(0, 0, Math.PI - 0.05, -300, -10)).toBe(true);
    expect(inCone(0, 0, -Math.PI + 0.05, -300, 10)).toBe(true);
  });
});

describe('Beasts → Sea Monsters save migration', () => {
  it('moves the old kill stat, daily quest and march targets over', () => {
    const s = newGame(1_000);
    const old = JSON.parse(serialize(s));
    old.stats.beastsKilled = 7; delete old.stats.monstersKilled;
    old.daily.base.beastsKilled = 5; delete old.daily.base.monstersKilled;
    old.daily.claimed = ['d_beast'];
    old.marches = [{ id: 'm1', target: { type: 'beast', id: 'eel1' }, squad: { ironclad: 1, rifleman: 0, sapper: 0, rally: 0 }, heroId: null, departAt: 0, arriveAt: 1, returnAt: 2, resolved: false } as unknown as March];
    const back = deserialize(JSON.stringify(old))!;
    expect(back.stats.monstersKilled).toBe(7);
    expect('beastsKilled' in back.stats).toBe(false);
    expect(back.daily.base.monstersKilled).toBe(5);
    expect(back.daily.claimed).toEqual(['d_monster']);
    expect(back.marches[0].target.type).toBe('monster');
  });
  it("still accepts the old 'beast' march command from cached clients", () => {
    const s = newGame(1_000);
    const res = runCommand(s, { t: 'march', a: ['beast', 'eel1', { ironclad: 5, rifleman: 5, sapper: 5, rally: 0 }, ''] });
    expect(res).not.toMatchObject({ reason: 'Invalid request' });
  });
});
