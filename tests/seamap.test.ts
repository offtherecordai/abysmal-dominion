import { STATE_LAUNCH } from '../src/core/stateage';
import { describe, expect, it } from 'vitest';
import { createWorld } from '../src/core/world';
import { SCAN_RADIUS, SWEEP_RANGE, inCircle, monsterSpawns, tilePos, worldSize } from '../src/ui/seamap';
import { SEA_MONSTERS } from '../src/data/content';
import { deserialize, serialize } from '../src/core/save';
import { newGame, type March } from '../src/core/state';
import { runCommand } from '../src/core/commands';
import { advance } from '../src/core/tick';

describe('open-ocean map layout', () => {
  const w = createWorld(12345);
  it('places every location inside the seafloor, the same way every time', () => {
    const size = worldSize(w);
    for (const t of w.cells) {
      const p = tilePos(t);
      expect(p.x).toBeGreaterThan(0); expect(p.x).toBeLessThan(size);
      expect(p.y).toBeGreaterThan(0); expect(p.y).toBeLessThan(size);
      expect(tilePos(t)).toEqual(p);
    }
  });
  it('keeps neighbouring locations from piling on top of each other', () => {
    const placed = w.cells.filter((t) => t.kind !== 'trench').map(tilePos);
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
      expect(Math.hypot(placed[i].x - placed[j].x, placed[i].y - placed[j].y)).toBeGreaterThan(60);
    }
  });
});

describe('Leviathans and Krakens on the open ocean', () => {
  it('scatters the live monsters on their own open-water spots, every kind present the State Age allows', () => {
    // An early state: the starter Leviathans and the Abyssal Sentinel only.
    const early = newGame(STATE_LAUNCH + 3600_000); advance(early, early.now);
    const kinds = new Set(monsterSpawns(early).filter((s) => !s.def.storm).map((s) => s.def.id)); // launch day is a storm Saturday
    expect([...kinds].sort()).toEqual(['angler4', 'crab3', 'eel1', 'sentinel']);
    // and the only storm bosses up are the two the early state allows, at early-state levels
    const storm = monsterSpawns(early).filter((s) => s.def.storm);
    expect(new Set(storm.map((s) => s.def.id))).toEqual(new Set(['anemone', 'maw']));
    expect(Math.max(...monsterSpawns(early).map((s) => s.def.level))).toBeLessThanOrEqual(5);
    // Three weeks on: every kind.
    const g = newGame(STATE_LAUNCH + 20 * 86_400_000); advance(g, g.now);
    const spawns = monsterSpawns(g);
    for (const b of SEA_MONSTERS.filter((m) => !m.storm)) expect(spawns.some((s) => s.def.id === b.id), b.id).toBe(true);
    expect(spawns.every((s) => s.key.startsWith('monster:'))).toBe(true);
    expect(new Set(spawns.map((s) => `${Math.round(s.x)},${Math.round(s.y)}`)).size).toBe(spawns.length);
  });
});

describe('searchlight scan pulse', () => {
  it('lights everything within the circle in every direction, and nothing past its edge', () => {
    for (const a of [0, 1, 2, 3, 4, 5, 6]) {
      expect(inCircle(100, 100, 100 + Math.cos(a) * (SCAN_RADIUS - 1), 100 + Math.sin(a) * (SCAN_RADIUS - 1))).toBe(true);
      expect(inCircle(100, 100, 100 + Math.cos(a) * (SCAN_RADIUS + 1), 100 + Math.sin(a) * (SCAN_RADIUS + 1))).toBe(false);
    }
  });
  it('the SWEEP ping reaches farther than the SCAN light', () => {
    expect(SWEEP_RANGE).toBeGreaterThan(SCAN_RADIUS);
    expect(inCircle(0, 0, SCAN_RADIUS + 200, 0, SWEEP_RANGE)).toBe(true);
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

import { SUB_ART_TILT, hullTurn, subHeading } from '../src/ui/seamap';
describe('marching subs face their course', () => {
  it('turns the bow along the route without ever rolling the hull over', () => {
    const o = { x: 0, y: 0 };
    expect(subHeading(o, { x: 10, y: 0 })).toBeCloseTo(0); expect(subHeading(o, { x: -10, y: 0 })).toBeCloseTo(0);
    expect(subHeading(o, { x: 10, y: 10 })).toBeCloseTo(45); expect(subHeading(o, { x: 10, y: -10 })).toBeCloseTo(-45);
    // sailing left the sprite is mirrored, so the same slope turns the other way
    expect(subHeading(o, { x: -10, y: 10 })).toBeCloseTo(-45); expect(subHeading(o, { x: -10, y: -10 })).toBeCloseTo(45);
    expect(subHeading(o, { x: 0, y: -10 })).toBeCloseTo(-90); expect(subHeading(o, { x: 0, y: 10 })).toBeCloseTo(90);
    expect(subHeading(o, o)).toBe(0);
    for (let a = 0; a < 360; a += 7) expect(Math.abs(subHeading(o, { x: Math.cos(a), y: Math.sin(a) }))).toBeLessThanOrEqual(90.0001);
    // the way out and the way home lie on one line: the hull mirrors, the turn carries over
    const far = { x: 37, y: -80 };
    expect(subHeading(o, far)).toBeCloseTo(subHeading(far, o));
  });
});

describe('painted submarines point along their course', () => {
  const o = { x: 0, y: 0 };
  it('takes the tilt drawn into the art off the turn', () => {
    // the course diving at the art's own angle: no turn at all
    const r = (SUB_ART_TILT * Math.PI) / 180;
    expect(hullTurn(o, { x: Math.cos(r), y: Math.sin(r) })).toBeCloseTo(0);
    expect(hullTurn(o, { x: -Math.cos(r), y: Math.sin(r) })).toBeCloseTo(0); // mirrored, sailing left
    // sailing level: bow lifted by the art's tilt
    expect(hullTurn(o, { x: 10, y: 0 })).toBeCloseTo(-SUB_ART_TILT);
    expect(hullTurn(o, { x: -10, y: 0 })).toBeCloseTo(SUB_ART_TILT);
  });
  it('never turns a hull past the vertical', () => {
    for (let a = 0; a < 360; a += 5) expect(Math.abs(hullTurn(o, { x: Math.cos(a), y: Math.sin(a) }))).toBeLessThanOrEqual(72);
  });
});
