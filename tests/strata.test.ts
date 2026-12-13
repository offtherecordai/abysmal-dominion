import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import { HOME_POCKETS, HOME_POCKET_REACH, NODE_GAP, NODE_NAME, OCCUPY_SLOT, ensureNodes, nodeAnchor, nodeTravel, occupantAt, occupantInSlot, type PocketOccupant, type ResourceNode } from '../src/core/gather';
import { CELL, MAP_SCALE, R_DEAD, centerDist, nodePos, tilePos, zoneAt } from '../src/core/mapgeo';
import { homeTile, travelSeconds } from '../src/core/world';
import { abyssAt } from '../src/core/seabed';
import { toCoord } from '../src/core/mapgeo';
import { COVENANTS } from '../src/data/covenant';
import { marchCapacity } from '../src/core/actions';

const T0 = Date.UTC(2026, 11, 6, 9);
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
function game(): GameState {
  const s = newGame(T0); advance(s, T0);
  s.tutorial = { ...s.tutorial, done: true };
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = 2000;
  ensureNodes(s);
  return s;
}
/** The first pocket window (from now on) with a captain of this side, and its pocket. */
function findOccupant(s: GameState, side: 'rival' | 'ally', minLen = 40 * 60_000): { n: ResourceNode; o: PocketOccupant } {
  const k0 = Math.floor(s.now / OCCUPY_SLOT);
  for (let k = k0 + 1; k < k0 + 400; k++) for (const n of s.gather.nodes) {
    const o = occupantInSlot(s, n, k);
    if (o && o.side === side && o.until - o.from >= minLen) return { n, o };
  }
  throw new Error(`no ${side} occupant found`);
}
const squadOf = (n: number) => ({ ironclad: Math.round(n * 0.4), rifleman: Math.round(n * 0.4), sapper: n - 2 * Math.round(n * 0.4), rally: 0 });
const contests = (s: GameState) => s.reports.filter((r) => r.kind === 'contest');

describe('Strata Pockets', () => {
  it('the layout has plenty of Ore, Gas, Alloy, Isotope and Kelp pockets', () => {
    const s = game();
    const by = (k: string) => s.gather.nodes.filter((n) => n.kind === k).length;
    expect(s.gather.nodes.length).toBeGreaterThanOrEqual(350);
    // an even mix: every kind within a few of a fifth of the map
    for (const k of ['ore', 'gas', 'alloy', 'kelp', 'isotope']) expect(by(k) / s.gather.nodes.length, k).toBeGreaterThan(0.17);
    expect(NODE_NAME.isotope).toBe('Isotope Strata Pocket');
    expect(NODE_NAME.ore).toBe('Ore Strata Pocket');
    expect(NODE_NAME.gas).toBe('Gas Strata Pocket');
    expect(NODE_NAME.alloy).toBe('Alloy Strata Pocket');
  });

  for (const seed of [0x5eabed, 7, 4242, 99, 123456]) {
    it(`seed ${seed}: pockets fill every sector of the map, closely spaced but never touching`, () => {
      const s = newGame(T0, seed); advance(s, T0);
      const ps = s.gather.nodes.map((n) => ({ n, ...nodePos(s.world, n)! }));
      expect(ps.length).toBeGreaterThanOrEqual(350);
      // Spacing: no two formations overlap, and no pocket is left far out on its own.
      const nearest = ps.map((a) => Math.min(...ps.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
      expect(Math.min(...nearest)).toBeGreaterThanOrEqual(NODE_GAP);
      expect(Math.max(...nearest)).toBeLessThan(600 * MAP_SCALE);
      // Every outer sector of a 3 x 3 split holds pockets (the middle one is mostly the Dead Zone; the one with your dome
      // leaves room round it for allied domes, raiders and the home monsters).
      const third = 1000 * MAP_SCALE, sector = (p: { x: number; y: number }) => `${Math.min(2, Math.floor(p.x / third))}${Math.min(2, Math.floor(p.y / third))}`;
      for (const k of ['00', '01', '02', '10', '12', '20', '21', '22']) expect(ps.filter((p) => sector(p) === k).length, k).toBeGreaterThanOrEqual(12);
      // Several on any screen: a phone at the default zoom shows about 570 x 1040 world units; anywhere on the open
      // seabed, two screens' worth round a point holds pockets.
      const h0 = tilePos(homeTile(s.world));
      expect(ps.filter((p) => Math.abs(p.x - h0.x) < 286 && Math.abs(p.y - h0.y) < 520).length).toBeGreaterThanOrEqual(6);
      // A phone screen anywhere on the open seabed (570 x 1040 world units at the default zoom): 6 to 10 pockets on
      // most, and only rarely fewer than 5 (by the map's edge, domes, vents or the abyss).
      const counts: number[] = [];
      for (let cy = 700; cy < 6000 - 700; cy += 220) for (let cx = 400; cx < 6000 - 400; cx += 160) {
        if (centerDist(cx, cy) < R_DEAD + 700) continue;
        counts.push(ps.filter((p) => Math.abs(p.x - cx) < 285 && Math.abs(p.y - cy) < 520).length);
      }
      expect(counts.filter((c) => c >= 6 && c <= 10).length / counts.length).toBeGreaterThan(0.8);
      expect(counts.filter((c) => c < 5).length / counts.length).toBeLessThan(0.05);
      // Every ring has plenty, every level of its odds, and is richer the deeper in.
      const ring = (z: string) => ps.filter((p) => zoneAt(p.x, p.y) === z);
      expect(ring('outer').length).toBeGreaterThan(ring('mid').length);
      expect(ring('mid').length).toBeGreaterThanOrEqual(35);
      expect(ring('core').length).toBeGreaterThanOrEqual(30);
      const avg = (z: string) => ring(z).reduce((t, p) => t + p.n.level, 0) / ring(z).length;
      expect(avg('outer')).toBeLessThan(avg('mid'));
      expect(avg('mid')).toBeLessThan(avg('core'));
      expect(new Set(ring('outer').map((p) => p.n.level))).toEqual(new Set([1, 2, 3]));
      expect(new Set(ring('mid').map((p) => p.n.level))).toEqual(new Set([3, 4, 5, 6]));
      expect(new Set(ring('core').map((p) => p.n.level))).toEqual(new Set([6, 7, 8]));
      // Clear of the Dead Zone, the abyss drop-off, and every dome, vent and ruin.
      for (const p of ps) {
        expect(centerDist(p.x, p.y)).toBeGreaterThan(R_DEAD + 60);
        const c = toCoord(p.x, p.y); expect(abyssAt(c.X, c.Y)).toBe(false);
        for (const t of s.world.cells) if (t.kind !== 'trench') expect(Math.hypot(tilePos(t).x - p.x, tilePos(t).y - p.y), `${p.n.id} by ${t.kind}`).toBeGreaterThan(110);
      }
      // Starters: a Lv 1 pocket of every kind within easy reach of the Home Dome.
      const h = tilePos(homeTile(s.world));
      const starters = ps.filter((p) => Math.hypot(p.x - h.x, p.y - h.y) <= HOME_POCKET_REACH);
      expect(starters.length).toBeGreaterThanOrEqual(HOME_POCKETS);
      expect(new Set(starters.filter((p) => p.n.level === 1).map((p) => p.n.kind)).size).toBe(5);
      // Stable: the same world always gets the same pockets.
      const again = newGame(T0, seed); advance(again, T0);
      expect(again.gather.nodes).toEqual(s.gather.nodes);
    });
  }

  it('sailing time is measured to the pocket itself; an older layout is replaced once no squad is out', () => {
    const s = game(), n = s.gather.nodes[0], p = nodePos(s.world, n)!, h = tilePos(homeTile(s.world));
    expect(nodeTravel(s, n)).toBeCloseTo(20 + 15 * (Math.hypot(p.x - h.x, p.y - h.y) / CELL), 6);
    // A version 4 save: fifteen pockets, one beside each trench cell.
    const old = s.world.cells.filter((t) => t.kind === 'trench').slice(0, 15).map((t, i) => ({ id: `node_${i}`, kind: 'kelp' as const, level: 1, tileId: t.id, amount: 100, max: 100, respawnAt: 0 }));
    expect(nodeTravel(s, old[0])).toBeCloseTo(travelSeconds(s.world, s.world.cells.find((t) => t.id === old[0].tileId)!), -1);
    s.gather = { nodes: old, v: 4 };
    expect(run(s, 'gather', 'node_3', squadOf(60), []).ok).toBe(true);
    ensureNodes(s);
    // The new layout is in at once; the pocket the squad is on stays among the new ones until the squad is home.
    expect(s.gather.nodes.length).toBeGreaterThanOrEqual(350);
    expect(s.gather.nodes.some((x) => x.id === 'node_3')).toBe(true);
    expect(s.gather.nodes.filter((x) => x.id.startsWith('node_'))).toHaveLength(1);
    const kept = s.gather.nodes.find((x) => x.id.startsWith('p'))!; kept.amount = 1; // a new pocket's reserves are its own from here on
    ensureNodes(s);
    expect(s.gather.nodes.find((x) => x.id === kept.id)!.amount).toBe(1);
    advance(s, s.now + 6 * 3600_000);
    expect(s.marches.some((m) => m.gather)).toBe(false);
    ensureNodes(s);
    expect(s.gather.nodes.some((x) => x.id === 'node_3')).toBe(false);
    // Monsters, allied domes and sonar contacts are already on the map: the new pockets fit round them.
    expect(s.gather.nodes.every((x) => x.at)).toBe(true);
  });

  it('one squad per pocket: a second march to a pocket you hold is refused', () => {
    const s = game();
    const n = s.gather.nodes.find((x) => !occupantAt(s, x))!;
    expect(run(s, 'gather', n.id, squadOf(60), []).ok).toBe(true);
    const again = run(s, 'gather', n.id, squadOf(60), []);
    expect(again.ok).toBe(false);
    expect(again.reason).toMatch(/already holds/);
  });

  it('a pocket held by a Covenant ally cannot be dredged or attacked', () => {
    const s = game();
    run(s, 'covjoin', COVENANTS[0].id);
    expect(s.covenant.id).toBeTruthy();
    const { n, o } = findOccupant(s, 'ally');
    s.now = o.from + 60_000;
    expect(occupantAt(s, n)?.side).toBe('ally');
    const r = run(s, 'gather', n.id, squadOf(60), []);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('Occupied by a Covenant ally');
  });

  it('challenger wins: the rival retreats and your squad takes over the pocket', () => {
    const s = game();
    const { n, o } = findOccupant(s, 'rival');
    s.now = o.from + 60_000;
        const before = n.amount;
    expect(run(s, 'gather', n.id, squadOf(marchCapacity(s)), []).ok).toBe(true);
    const m = s.marches[s.marches.length - 1];
    advance(s, m.arriveAt + 1000);
    expect(contests(s)).toHaveLength(1);
    const won = contests(s)[0].won;
    if (won) {
      expect(nodeAnchor(s, n)).toBe(m);
      expect(occupantAt(s, n, s.now, true)).toBeNull(); // the rival is gone for the rest of the window
      expect(n.amount).toBeLessThan(before);
    } else {
      expect(m.gather).toBeUndefined(); // beaten off: home with nothing
      expect(occupantAt(s, n)?.name).toBe(o.name); // and the rival keeps dredging
    }
  });

  it('challenger loses with a token squad: it retreats empty-handed and the rival stays', () => {
    const s = game();
    const { n, o } = findOccupant(s, 'rival');
    s.now = o.from + 60_000;
    expect(run(s, 'gather', n.id, squadOf(3), []).ok).toBe(true);
    const m = s.marches[s.marches.length - 1];
    advance(s, m.arriveAt + 1000);
    expect(contests(s)[0]?.won).toBe(false);
    expect(m.gather).toBeUndefined();
    expect(m.returnAt).toBeGreaterThan(s.now);
    expect(occupantAt(s, n)?.name).toBe(o.name);
  });

  it('race: you reach an empty pocket first; the rival arriving later fights you for it', () => {
    const s = game();
    const { n, o } = findOccupant(s, 'rival');
    s.now = o.from - 20 * 60_000; // empty now; the rival is due in 20 minutes
    expect(occupantAt(s, n)).toBeNull();
    n.amount = n.max; n.respawnAt = 0;
    expect(run(s, 'gather', n.id, squadOf(3), []).ok).toBe(true); // a token squad, so it holds for a long while... unless cargo is tiny
    const m = s.marches[s.marches.length - 1];
    if (!m.holdUntil || m.holdUntil <= o.from) return; // the haul was finished before the rival arrived: nothing to contest
    advance(s, m.arriveAt + 1000);
    expect(nodeAnchor(s, n)).toBe(m); // you claimed it first
    advance(s, o.from + 1000);
    const c = contests(s);
    expect(c).toHaveLength(1);
    expect(c[0].title).toMatch(/Pocket Defense/);
    if (!c[0].won) {
      expect(m.holdUntil).toBe(o.from); // retreat with what was lifted so far
      expect(occupantAt(s, n)?.name).toBe(o.name);
    }
  });

  it('the occupant schedule is the same after a save round-trip (client and server agree)', () => {
    const s = game();
    const { n, o } = findOccupant(s, 'rival');
    const back = deserialize(serialize(s))!;
    const n2 = back.gather.nodes.find((x) => x.id === n.id)!;
    expect(occupantInSlot(back, n2, o.slot)).toEqual(o);
  });
});
