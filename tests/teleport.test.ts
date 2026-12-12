import { describe, expect, it } from 'vitest';
import { MIN, newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import {
  DOME_GAP, STAGING_COST_CRYSTALS, TELEPORT_ITEMS, landingCheck, randomLanding, stagingSpot, teleportCheck, teleportCount,
} from '../src/core/citadel';
import { abyssAt, footprintOverAbyss } from '../src/core/seabed';
import { CENTER, GRID, R_CITADEL_CORE, centerDist, fromCoord, inDeadZone, nodePos, tilePos, toCoord } from '../src/core/mapgeo';
import { liveMonsters } from '../src/core/spawns';
import { homeTile } from '../src/core/world';
import * as Wd from '../src/core/warden';
import { applyGrant } from '../src/core/grants';
import { TRENCH_MASK_BLOCKED } from '../src/data/trenchMask';
import { seaMapHtml } from '../src/ui/seamap';
import { spotCard, teleportCard } from '../src/ui/citadel';
import { handleAct, handleLoad, setupLeaderboards } from '../server/src/game';
import { DOME_MOVED, readRegistry } from '../server/src/sectors';
import { domeMoves, socketUrl } from '../src/net/socket';
import { FakeNakama, ctxFor } from './fakeNakama';

const T0 = Date.UTC(2026, 0, 1);
const game = () => { const s = newGame(T0); advance(s, s.now); s.tutorial.done = true; advance(s, s.now + MIN); return s; };
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
const coord = (s: GameState) => { const h = tilePos(homeTile(s.world)); return toCoord(h.x, h.y); };
const mapOpts = { selectedTile: null as string | null, homeColor: '#19d3ff', ownerColor: () => undefined, ownerTag: () => '[BRT]' };
/** Clear seabed near (X, Y). */
const clearNear = (s: GameState, X: number, Y: number) => { for (let d = 0; d < 60; d++) for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d]]) if (landingCheck(s, X + dx, Y + dy).ok) return { X: X + dx, Y: Y + dy }; throw new Error('no clear seabed'); };
const march = (s: GameState) => s.marches.push({ id: 'm', target: { type: 'node', id: 'x' }, squad: { ironclad: 1, rifleman: 0, sapper: 0, rally: 0 }, heroId: null, departAt: s.now, arriveAt: s.now + MIN, returnAt: s.now + 2 * MIN } as never);

describe('placement rules (shared by the client preview and the server)', () => {
  it('refuses out-of-bounds coordinates and the map border', () => {
    const s = game();
    for (const [X, Y] of [[-1, 10], [10, -1], [GRID, 10], [10, GRID], [1.5, 10]]) expect(landingCheck(s, X, Y).reason, `${X},${Y}`).toMatch(/Out of bounds/);
    expect(landingCheck(s, 2, 300).reason).toMatch(/edge of the trench/);
    expect(run(s, 'teleport', 999, 5).ok).toBe(false); expect(run(s, 'teleport', 'x', 5).ok).toBe(false);
  });

  it('refuses The Sunken Citadel and its core ring', () => {
    const s = game();
    expect(landingCheck(s, 300, 300).reason).toMatch(/core ring/);
    const edge = toCoord(CENTER + R_CITADEL_CORE - 30, CENTER);
    expect(landingCheck(s, edge.X, edge.Y).reason).toMatch(/core ring/);
  });

  it('refuses every dome, vent and outpost, resource node and live sea monster', () => {
    const s = game(), home = homeTile(s.world);
    const blockedAt = (x: number, y: number) => { const c = toCoord(x, y); return landingCheck(s, c.X, c.Y); };
    for (const t of s.world.cells.filter((x) => x !== home && ['rival', 'vent', 'ruin'].includes(x.kind)).slice(0, 12)) { const p = tilePos(t); expect(blockedAt(p.x, p.y).ok, t.name).toBe(false); }
    for (const n of (s.gather?.nodes ?? []).slice(0, 12)) { const p = nodePos(s.world, n)!; expect(blockedAt(p.x, p.y).ok, n.id).toBe(false); }
    const ms = liveMonsters(s); expect(ms.length).toBeGreaterThan(20);
    for (const m of ms.slice(0, 20)) expect(blockedAt(m.x, m.y).ok, m.def).toBe(false);
    for (const d of s.warden.domes) expect(landingCheck(s, d.X, d.Y).reason).toMatch(/Too close to \[/);
    expect(landingCheck(s, coord(s).X, coord(s).Y).reason).toMatch(/already stands here/);
  });

  it('refuses the abyss drop-off: impassable seabed from the terrain mask', () => {
    const s = game();
    expect(TRENCH_MASK_BLOCKED).toBeGreaterThan(1000);
    let cell: [number, number] | null = null;
    for (let Y = 20; Y < GRID - 20 && !cell; Y++) for (let X = 20; X < GRID - 20; X++) if (abyssAt(X, Y) && centerDist(fromCoord(X, Y).x, fromCoord(X, Y).y) > R_CITADEL_CORE) { cell = [X, Y]; break; }
    expect(cell).toBeTruthy();
    expect(footprintOverAbyss(cell![0], cell![1])).toBe(true);
    expect(landingCheck(s, cell![0], cell![1]).ok).toBe(false);
    // the starting dome stands on solid seabed
    expect(footprintOverAbyss(coord(s).X, coord(s).Y)).toBe(false);
  });

  it("refuses other commanders' domes the server stamped", () => {
    const s = game(), at = clearNear(s, 240, 120);
    s.sector = { at: s.now, domes: [{ id: 'u2', name: 'Vex', tag: 'ABC', X: at.X, Y: at.Y }] };
    expect(landingCheck(s, at.X, at.Y).reason).toMatch(/Commander Vex's dome stands here/);
    expect(landingCheck(s, at.X + 3, at.Y).ok).toBe(false);
    s.sector = { at: s.now, domes: [], taken: [[at.X, at.Y]] };
    expect(landingCheck(s, at.X, at.Y).reason).toMatch(/Another commander's dome/);
    s.sector = undefined;
    expect(landingCheck(s, at.X, at.Y).ok).toBe(true);
  });
});

describe('Exact Teleport', () => {
  it('moves the dome to the chosen coordinate and spends the item only then', () => {
    const s = game(), at = clearNear(s, 400, 160), crystals = s.crystals;
    expect(teleportCount(s, 'exact')).toBe(1);
    // a blocked spot spends nothing
    expect(run(s, 'teleport', 300, 300).ok).toBe(false);
    expect(teleportCount(s, 'exact')).toBe(1); expect(coord(s)).not.toEqual({ X: 300, Y: 300 });
    const r = run(s, 'teleport', at.X, at.Y);
    expect(r.ok, r.reason).toBe(true);
    expect(coord(s)).toEqual(at); expect(teleportCount(s, 'exact')).toBe(0); expect(s.crystals).toBe(crystals);
    // no item left: refused, and one can be bought for Crystals
    const next = clearNear(s, 120, 120);
    expect(run(s, 'teleport', next.X, next.Y).reason).toMatch(/no Exact Teleport/);
    s.crystals = TELEPORT_ITEMS.exact.crystals - 1; expect(run(s, 'tpbuy', 'exact').ok).toBe(false);
    s.crystals = TELEPORT_ITEMS.exact.crystals; expect(run(s, 'tpbuy', 'exact').ok).toBe(true); expect(s.crystals).toBe(0);
    expect(run(s, 'teleport', next.X, next.Y).ok).toBe(true);
    expect(run(s, 'tpbuy', 'nonsense').ok).toBe(false);
  });

  it('is blocked while any fleet is at sea, and the item is kept', () => {
    const s = game(), at = clearNear(s, 400, 160);
    march(s);
    expect(teleportCheck(s, at.X, at.Y).reason).toMatch(/Recall your fleets/);
    expect(run(s, 'teleport', at.X, at.Y).ok).toBe(false); expect(run(s, 'relocate').reason).toMatch(/Recall your fleets/);
    expect(teleportCount(s, 'exact')).toBe(1); expect(teleportCount(s, 'random')).toBe(2);
    expect(teleportCard(s, false)).toContain('at sea');
  });

  it('a staging jump onto the Dead Zone costs Crystals, not the item', () => {
    const s = game(), spot = stagingSpot(s)!; s.crystals = 500;
    expect(run(s, 'teleport', spot.X, spot.Y).ok).toBe(true);
    expect(s.crystals).toBe(500 - STAGING_COST_CRYSTALS); expect(teleportCount(s, 'exact')).toBe(1);
  });

  it('previews the footprint: cyan and clear where it fits, red with the reason where it does not', () => {
    const s = game(), ok = clearNear(s, 400, 160);
    const good = seaMapHtml(s, { ...mapOpts, selectedTile: `spot:${ok.X},${ok.Y}`, relocating: true });
    expect(good).toContain('sea-spot clear placing'); expect(good).toContain('ss-ghost'); expect(good).not.toContain('ss-why');
    const bad = seaMapHtml(s, { ...mapOpts, selectedTile: 'spot:300,300', relocating: true });
    expect(bad).toContain('sea-spot blocked placing'); expect(bad).toMatch(/ss-why">The Citadel&#39;s core ring|ss-why">The Citadel's core ring/);
    expect(spotCard(s, ok.X, ok.Y, true)).toContain('Clear seabed'); expect(spotCard(s, ok.X, ok.Y, true)).toContain('Exact Teleport ×1');
    const card = spotCard(s, 300, 300, true);
    expect(card).toContain('tp-verdict bad'); expect(card).toContain('core ring'); expect(card).toContain('disabled');
    for (const html of [good, bad, card, teleportCard(s, true)]) { expect(html).not.toContain('undefined'); expect(html).not.toContain('NaN'); }
  });
});

describe('Random Teleport', () => {
  it('lands on clear seabed, clear of every object, and spends one item', () => {
    for (const seed of [T0, T0 + 7, T0 + 99]) {
      const s = newGame(seed); advance(s, s.now); s.tutorial.done = true; advance(s, s.now + MIN);
      const from = coord(s), crystals = s.crystals;
      const r = run(s, 'relocate');
      expect(r.ok, r.reason).toBe(true);
      const to = coord(s);
      expect(to).not.toEqual(from); expect({ X: r.X, Y: r.Y }).toEqual(to); expect(teleportCount(s, 'random')).toBe(1); expect(s.crystals).toBe(crystals);
      const p = fromCoord(to.X, to.Y);
      expect(inDeadZone(p.x, p.y)).toBe(false); expect(centerDist(p.x, p.y)).toBeGreaterThan(R_CITADEL_CORE); expect(footprintOverAbyss(to.X, to.Y)).toBe(false);
      for (const t of s.world.cells.filter((x) => x !== homeTile(s.world) && ['rival', 'vent', 'ruin'].includes(x.kind))) { const q = tilePos(t); expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeGreaterThan(80); }
      for (const d of s.warden.domes) { const q = Wd.domePos(d); expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeGreaterThanOrEqual(DOME_GAP); }
    }
  });

  it('refuses without an item, and never lands on a spot the rule refuses', () => {
    const s = game(); s.teleports.random = 0;
    expect(run(s, 'relocate').reason).toMatch(/no Random Teleport/);
    for (let i = 0; i < 40; i++) { const at = randomLanding(s)!; expect(landingCheck(s, at.X, at.Y).ok).toBe(true); }
    applyGrant(s, { type: 'teleport', kind: 'random', amount: 3 });
    expect(teleportCount(s, 'random')).toBe(3);
    const back = deserialize(serialize(s))!;
    expect(back.teleports).toEqual(s.teleports);
  });

  it('old saves get the starter items', () => {
    const s = game(), raw = JSON.parse(serialize(s)); delete raw.teleports;
    expect(deserialize(JSON.stringify(raw))!.teleports).toEqual({ random: 2, exact: 1 });
  });
});

describe('server: validation, registry and broadcast', () => {
  const setup = () => { const nk = new FakeNakama(); setupLeaderboards(nk, { info() {}, warn() {}, error() {}, debug() {} }); return nk; };
  const act = (nk: FakeNakama, user: string, t: string, ...a: unknown[]) => handleAct(ctxFor(user), nk, JSON.stringify({ cmds: [{ t, a }] }), () => T0 + 5 * MIN);
  const cells = (a: { X: number; Y: number }, b: { X: number; Y: number }) => Math.hypot(a.X - b.X, a.Y - b.Y) * 10;

  it('gives every commander their own coordinate: a newcomer never starts on top of another dome', () => {
    const nk = setup();
    const a = handleLoad(ctxFor('user-a'), nk, () => T0), b = handleLoad(ctxFor('user-b'), nk, () => T0), c = handleLoad(ctxFor('user-c'), nk, () => T0);
    const reg = readRegistry(nk).domes;
    expect(Object.keys(reg).sort()).toEqual(['user-a', 'user-b', 'user-c']);
    expect(coord(a.state)).toEqual({ X: reg['user-a'].X, Y: reg['user-a'].Y });
    for (const [x, y] of [['user-a', 'user-b'], ['user-a', 'user-c'], ['user-b', 'user-c']]) expect(cells(reg[x], reg[y])).toBeGreaterThanOrEqual(DOME_GAP);
    expect(b.state.teleports).toEqual({ random: 2, exact: 1 }); expect(c.state.log.map((l) => l.text).join(' ')).toContain('anchored at');
  });

  it("refuses a tampered Exact Teleport onto another commander's dome, the Citadel or a blocked tile", () => {
    const nk = setup();
    handleLoad(ctxFor('user-a'), nk, () => T0); handleLoad(ctxFor('user-b'), nk, () => T0);
    const a = readRegistry(nk).domes['user-a'];
    // user-b's client knows nothing of user-a (its own sector stamp is ignored: the server builds it)
    for (const [X, Y] of [[a.X, a.Y], [a.X + 2, a.Y + 1], [300, 300], [-5, 3], [3, 300]]) {
      const r = act(nk, 'user-b', 'teleport', X, Y);
      expect(r.results![0].ok, `${X},${Y}`).toBe(false);
      expect(r.state.teleports.exact).toBe(1);
    }
    expect(act(nk, 'user-b', 'teleport', a.X, a.Y).results![0].reason).toMatch(/dome stands here/);
    expect(readRegistry(nk).domes['user-b']).toMatchObject({ X: expect.any(Number) });
    // the registry is not something a client can write: it has no command
    expect(act(nk, 'user-b', 'sector', [[1, 1]]).results![0].reason).toBe('Unknown command');
  });

  it('moves the dome in the registry and tells the commanders in the old and new sectors', () => {
    const nk = setup();
    handleLoad(ctxFor('user-a'), nk, () => T0); handleLoad(ctxFor('user-b'), nk, () => T0);
    const reg0 = readRegistry(nk).domes, a = reg0['user-a'], b0 = { ...reg0['user-b'] };
    nk.notifications.length = 0;
    // user-b teleports next to user-a
    const sA = handleLoad(ctxFor('user-a'), nk, () => T0 + MIN).state, sB = handleLoad(ctxFor('user-b'), nk, () => T0 + MIN).state;
    let dest: { X: number; Y: number } | null = null;
    // A spot clear in both commanders' trenches (each world lays out its own vents and Strata Pockets).
    for (let d = 20; d < 60 && !dest; d++) for (let k = 0; k < 16; k++) { const X = a.X + Math.round(Math.cos((k / 16) * Math.PI * 2) * d), Y = a.Y + Math.round(Math.sin((k / 16) * Math.PI * 2) * d); if (landingCheck(sA, X, Y).ok && landingCheck(sB, X, Y).ok) { dest = { X, Y }; break; } }
    let r = act(nk, 'user-b', 'teleport', dest!.X, dest!.Y);
    for (let i = 0; !r.results![0].ok && i < 20; i++) { dest = { X: dest!.X + 3, Y: dest!.Y + 2 }; r = act(nk, 'user-b', 'teleport', dest.X, dest.Y); }
    expect(r.results![0].ok, r.results![0].reason).toBe(true);
    expect(r.state.teleports.exact).toBe(0);
    expect(readRegistry(nk).domes['user-b']).toMatchObject(dest!);
    const note = nk.notifications.find((n) => n.userId === 'user-a' && n.code === DOME_MOVED)!;
    expect(note).toBeTruthy();
    expect(note.content).toMatchObject({ id: 'user-b', from: { X: b0.X, Y: b0.Y }, to: dest });
    expect(nk.notifications.some((n) => n.userId === 'user-b')).toBe(false);
    // user-a's next sync shows the dome on its new coordinate, and user-b sees user-a
    const seen = handleLoad(ctxFor('user-a'), nk, () => T0 + 6 * MIN).state.sector!.domes;
    expect(seen).toEqual([expect.objectContaining({ id: 'user-b', X: dest!.X, Y: dest!.Y })]);
    expect(r.state.sector!.domes.map((d) => d.id)).toEqual(['user-a']);
    expect(seaMapHtml(handleLoad(ctxFor('user-a'), nk, () => T0 + 6 * MIN).state, mapOpts)).toContain('rd:user-b');
  });

  it('a Random Teleport on the server avoids every other dome and spends one item', () => {
    const nk = setup();
    for (const u of ['user-a', 'user-b', 'user-c', 'user-d']) handleLoad(ctxFor(u), nk, () => T0);
    const r = act(nk, 'user-d', 'relocate');
    expect(r.results![0].ok, r.results![0].reason).toBe(true);
    expect(r.state.teleports.random).toBe(1);
    const reg = readRegistry(nk).domes, d = reg['user-d'];
    expect({ X: r.results![0].X, Y: r.results![0].Y }).toEqual({ X: d.X, Y: d.Y });
    for (const u of ['user-a', 'user-b', 'user-c']) expect(cells(d, reg[u])).toBeGreaterThanOrEqual(DOME_GAP);
    expect(r.state.sector!.taken).toBeUndefined();
  });

  it('reads dome moves from a socket message', () => {
    const msg = JSON.stringify({ notifications: { notifications: [{ code: DOME_MOVED, content: JSON.stringify({ id: 'u', name: 'Vex', tag: 'ABC', from: { X: 1, Y: 2 }, to: { X: 30, Y: 40 } }) }, { code: 7, content: '{}' }] } });
    expect(domeMoves(msg)).toEqual([{ id: 'u', name: 'Vex', tag: 'ABC', from: { X: 1, Y: 2 }, to: { X: 30, Y: 40 }, renamed: false }]);
    expect(domeMoves('not json')).toEqual([]); expect(domeMoves('{"notifications":{"notifications":[{"code":101,"content":"{}"}]}}')).toEqual([]);
    expect(socketUrl('https://game.example', 'a b')).toBe('wss://game.example/ws?lang=en&status=false&format=json&token=a%20b');
    expect(socketUrl('', 't', 'http://localhost:7350')).toBe('ws://localhost:7350/ws?lang=en&status=false&format=json&token=t');
  });
});
