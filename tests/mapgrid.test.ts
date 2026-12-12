import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { advance } from '../src/core/tick';
import { deserialize, serialize } from '../src/core/save';
import { CELL, CENTER, GRID, MAP_SCALE, OLD_GRID, centerDist, nodePos, tilePos, toCoord } from '../src/core/mapgeo';
import { homeTile, travelTo } from '../src/core/world';
import { TERR_SCALE } from '../src/data/territory';
import { regridDomes } from '../server/src/sectors';

const T0 = Date.UTC(2026, 11, 12, 12);

// The Trench Map grew from 300 × 300 to 600 × 600 about the Citadel.
describe('600 × 600 Trench Map', () => {
  it('is twice the old grid, with the Citadel in the middle and every reach grown with it', () => {
    expect(GRID).toBe(600); expect(OLD_GRID * MAP_SCALE).toBe(GRID);
    expect(toCoord(CENTER, CENTER)).toEqual({ X: 300, Y: 300 });
    expect(TERR_SCALE).toBe(MAP_SCALE); // Covenant reaches (data/territory.ts) grew by the same factor
  });
  it('keeps every trip as long as it was: sailing time counts cells, and cells grew with the map', () => {
    const s = newGame(T0, 7); advance(s, T0);
    const h = tilePos(homeTile(s.world));
    // A spot three cells from home takes 20 s + 15 s a cell, on any size of map.
    expect(travelTo(s.world, { x: h.x + 3 * CELL, y: h.y })).toBeCloseTo(65);
  });
  it('a new game is stamped with the grid, so it is never grown twice', () => {
    const s = newGame(T0, 3);
    expect(s.mapGrid).toBe(GRID);
    const again = deserialize(serialize(s))!;
    expect(again.mapGrid).toBe(GRID);
    expect(again.gather.nodes.map((n) => n.at)).toEqual(s.gather.nodes.map((n) => n.at));
  });
  it('grows an old save once: places double about the origin, so each keeps its spot relative to the Citadel', () => {
    const s = newGame(T0, 5); advance(s, T0 + 60_000);
    // Make it a save from the 300 × 300 map: every place at half its new position.
    const half = <T extends { x: number; y: number }>(p: T) => ({ ...p, x: p.x / 2, y: p.y / 2 });
    const old = JSON.parse(serialize(s));
    delete old.mapGrid;
    old.gather.nodes = old.gather.nodes.map((n: { at?: { x: number; y: number } }) => (n.at ? { ...n, at: half(n.at) } : n));
    old.monsters.spawns = old.monsters.spawns.map(half);
    old.world.cells = old.world.cells.map((c: { kind: string; at?: unknown }) => (c.kind === 'home' ? { ...c, at: { x: 700, y: 2300 } } : c));
    old.territory.structures = [{ id: 'b', kind: 'bastion', X: 60, Y: 230, builtAt: T0, by: 'me' }];
    old.territory.pins = [{ id: 'p', kind: 'anchor', X: 299, Y: 0, label: '', by: 'me', at: T0 }];
    old.warden.domes = [{ id: 'w', name: 'x', tag: 'T', power: 1, X: 120, Y: 40, role: 'small', nextRaidAt: 0, strikes: 0, hull: 100, safeUntil: 0 }];
    old.sector = { at: T0, domes: [{ id: 'd', name: 'y', tag: 'U', X: 10, Y: 20 }], taken: [[10, 20]] };
    const g = deserialize(JSON.stringify(old))!;
    expect(g.mapGrid).toBe(GRID);
    expect(g.gather.nodes.map((n) => nodePos(g.world, n))).toEqual(s.gather.nodes.map((n) => nodePos(s.world, n)));
    expect(g.monsters!.spawns.map((m) => [m.x, m.y])).toEqual(s.monsters!.spawns.map((m) => [m.x, m.y]));
    const home = tilePos(homeTile(g.world));
    expect(home).toEqual({ x: 1400, y: 4600 });
    expect(centerDist(home.x, home.y)).toBeCloseTo(2 * Math.hypot(700 - 1500, 2300 - 1500));
    expect(g.territory.structures[0]).toMatchObject({ X: 120, Y: 460 });
    expect(g.territory.pins[0]).toMatchObject({ X: 598, Y: 0 });
    expect(g.warden.domes[0]).toMatchObject({ X: 240, Y: 80 });
    expect(g.sector!.domes[0]).toMatchObject({ X: 20, Y: 40 }); expect(g.sector!.taken).toEqual([[20, 40]]);
    // Loading it again changes nothing.
    const g2 = deserialize(serialize(g))!;
    expect(tilePos(homeTile(g2.world))).toEqual(home);
    expect(g2.territory.structures[0]).toMatchObject({ X: 120, Y: 460 });
  });
  it('the server reads its old dome list at the new coordinates, once', () => {
    const old = { a: { X: 51, Y: 244, name: 'A', tag: 'T', at: 1 }, b: { X: 299, Y: 299, name: 'B', tag: '', at: 2 } };
    const now = regridDomes(old, OLD_GRID);
    expect(now.a).toMatchObject({ X: 102, Y: 488, name: 'A' });
    expect(now.b).toMatchObject({ X: 598, Y: 598 });
    expect(regridDomes(now, GRID)).toBe(now);
  });
});
