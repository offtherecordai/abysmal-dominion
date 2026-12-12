import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import { COVENANTS } from '../src/data/covenant';
import { CHARTER_RESERVES, CLUSTER, LURE, PIN_MAX, STRUCTURE_COST, STRUCTURE_RADIUS } from '../src/data/territory';
import { bastionOf, clusterPct, covTier, covTitle, homeCoord, inCluster, inTerritory, isOfficer, lureOf, standing, terr } from '../src/core/accord';
import { spotCheck } from '../src/core/territory';
import { gatherBonus } from '../src/core/economy';
import { landingCheck } from '../src/core/citadel';
import { ensureNodes, occupantInSlot, OCCUPY_SLOT } from '../src/core/gather';
import { marchCapacity } from '../src/core/actions';
import { MAP_SCALE } from '../src/core/mapgeo';

const T0 = Date.UTC(2026, 11, 6, 9);
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
function game(): GameState {
  const s = newGame(T0); advance(s, T0);
  s.tutorial = { ...s.tutorial, done: true };
  advance(s, T0); // the allied domes that join once the tutorial is over are on the map before any spot is picked
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = 2000;
  return s;
}
function founded(): GameState {
  const s = game();
  s.crystals = 5000;
  expect(run(s, 'covfound', 'Deep Lantern', 'DLX').ok).toBe(true);
  return s;
}
/** A clear spot for a structure of this kind, searched outward from a point. */
function spotNear(s: GameState, kind: 'bastion' | 'pylon' | 'lure', from: { X: number; Y: number }, r0 = 0, r1 = 60 * MAP_SCALE) {
  for (let r = r0; r <= r1; r += 2) for (let a = 0; a < 24; a++) {
    const X = Math.round(from.X + Math.cos((a / 24) * Math.PI * 2) * r), Y = Math.round(from.Y + Math.sin((a / 24) * Math.PI * 2) * r);
    if (spotCheck(s, kind, X, Y).ok) return { X, Y };
  }
  throw new Error(`no spot for ${kind}`);
}

describe('Covenant territory: Abyssal Bastion and Sonar Pylons', () => {
  it('a founder is the Warlord with charter reserves; a member who joined starts as a Recruit and earns Admiral with Honor', () => {
    const s = founded();
    expect(covTier(s)).toBe(5);
    expect(covTitle(s)).toBe('Warlord');
    expect(terr(s)!.reserves).toEqual({ ...CHARTER_RESERVES });
    const j = game();
    run(j, 'covjoin', COVENANTS[0].id);
    expect(covTier(j)).toBe(1);
    expect(covTitle(j)).toBe('Recruit');
    expect(isOfficer(j)).toBe(false);
    j.covenant.honor = 600;
    expect(covTier(j)).toBe(4);
    expect(covTitle(j)).toBe('Admiral');
  });

  it('officers raise the Bastion from the reserves; Pylons must chain to the grid', () => {
    const s = founded(), h = homeCoord(s);
    const far = spotNear(s, 'bastion', h, 20 * MAP_SCALE);
    expect(run(s, 'tbuild', 'pylon', far.X, far.Y).reason).toBe('Raise the Abyssal Bastion first');
    { const r = run(s, 'tbuild', 'bastion', far.X, far.Y); expect(r.ok, r.reason).toBe(true); }
    const t = terr(s)!;
    expect(t.reserves.orichalcum).toBe(CHARTER_RESERVES.orichalcum - STRUCTURE_COST.bastion.orichalcum);
    expect(inTerritory(s, far.X, far.Y)).toBe(true);
    // A Pylon far from the grid is refused; one beside the Bastion is accepted and widens the territory.
    let lonely = { X: -1, Y: -1 };
    for (let r = 80 * MAP_SCALE; r < 160 * MAP_SCALE && lonely.X < 0; r += 4) for (let a = 0; a < 24; a++) { const X = Math.round(far.X + Math.cos(a) * r), Y = Math.round(far.Y + Math.sin(a) * r); if (landingCheck(s, X, Y).ok) { lonely = { X, Y }; break; } }
    expect(spotCheck(s, 'pylon', lonely.X, lonely.Y).ok).toBe(false);
    const p = spotNear(s, 'pylon', far, STRUCTURE_RADIUS.bastion, 40 * MAP_SCALE);
    expect(run(s, 'tbuild', 'pylon', p.X, p.Y).ok).toBe(true);
    expect(t.structures.filter((x) => x.kind === 'pylon')).toHaveLength(1);
    // A second Bastion is never allowed, and the reserves run dry.
    expect(run(s, 'tbuild', 'bastion', lonely.X, lonely.Y).ok).toBe(false);
  });

  it('a member below Admiral cannot build, set Accords or drop pins', () => {
    const j = game();
    run(j, 'covjoin', COVENANTS[0].id);
    const h = homeCoord(j);
    expect(run(j, 'tbuild', 'pylon', h.X + 30 * MAP_SCALE, h.Y).reason).toMatch(/Admirals and the Warlord/);
    expect(run(j, 'accord', 'ASH', 'allied').reason).toMatch(/Admirals and the Warlord/);
    expect(run(j, 'pindrop', 'anchor', 100, 100, '').reason).toMatch(/Admirals and the Warlord/);
  });

  it('a Covenant you joined already has its Bastion, two Pylons, a Cluster Anchor and standing Accords', () => {
    const j = game();
    run(j, 'covjoin', COVENANTS[1].id);
    const t = terr(j)!;
    expect(bastionOf(j)).toBeTruthy();
    expect(t.structures.filter((x) => x.kind === 'pylon').length).toBe(2);
    expect(t.pins.some((p) => p.kind === 'anchor')).toBe(true);
    expect(standing(j, j.world.pacts[0].tag)).toBe('hostile');
    expect(standing(j, j.world.pacts[1].tag)).toBe('truce');
    // Domes cannot land on the structures.
    const b = bastionOf(j)!;
    expect(landingCheck(j, b.X, b.Y).ok).toBe(false);
    // Leaving clears it all.
    run(j, 'covleave');
    expect(terr(j)).toBeNull();
  });
});

describe('Dome Cluster', () => {
  it('a Home Dome inside the grid gets +15% dredging, +20% garrison speed and +10% dome defense', () => {
    const s = founded(), h = homeCoord(s);
    const before = gatherBonus(s);
    const b = spotNear(s, 'bastion', h, 16 * MAP_SCALE, 20 * MAP_SCALE);
    expect(run(s, 'tbuild', 'bastion', b.X, b.Y).ok).toBe(true);
    expect(inCluster(s)).toBe(true);
    expect(gatherBonus(s)).toBe(before + CLUSTER.dredgePct);
    expect(clusterPct(s, 'garrisonPct')).toBe(20);
    expect(clusterPct(s, 'defensePct')).toBe(10);
  });
  it('no cluster when the dome is outside the grid', () => {
    const s = founded(), h = homeCoord(s);
    const b = spotNear(s, 'bastion', h, 40 * MAP_SCALE, 70 * MAP_SCALE);
    run(s, 'tbuild', 'bastion', b.X, b.Y);
    expect(inCluster(s)).toBe(false);
    expect(clusterPct(s, 'dredgePct')).toBe(0);
  });
});

describe('Diplomacy & Accords', () => {
  it('Allied blocks attacks on their outposts and turns their pocket captains into allies', () => {
    const s = founded();
    ensureNodes(s);
    const ash = s.world.pacts[0];
    const outpost = s.world.cells.find((c) => c.owner === ash.id && (c.kind === 'vent' || c.kind === 'ruin'));
    expect(run(s, 'accord', ash.tag, 'allied').ok).toBe(true);
    expect(standing(s, ash.tag)).toBe('allied');
    if (outpost) expect(run(s, 'march', 'tile', outpost.id, { ironclad: 50, rifleman: 50, sapper: 0, rally: 0 }, []).reason).toMatch(/Allied/);
    const k0 = Math.floor(s.now / OCCUPY_SLOT);
    for (let k = k0; k < k0 + 100; k++) for (const n of s.gather.nodes) { const o = occupantInSlot(s, n, k); if (o?.tag === ash.tag) expect(o.side).toBe('ally'); }
    expect(run(s, 'accord', ash.tag, 'neutral').ok).toBe(true);
    expect(standing(s, ash.tag)).toBe('neutral');
  });
  it('only real Covenants can be tagged, never your own', () => {
    const s = founded();
    expect(run(s, 'accord', 'ZZZ', 'hostile').ok).toBe(false);
    expect(run(s, 'accord', 'DLX', 'hostile').ok).toBe(false);
  });
  it('a one-tap rally needs a Hostile Accord', () => {
    const s = founded();
    const ash = s.world.pacts[0];
    const outpost = s.world.cells.find((c) => c.owner === ash.id && (c.kind === 'vent' || c.kind === 'ruin'));
    if (!outpost) return;
    const sq = { ironclad: 60, rifleman: 60, sapper: 0, rally: 0 };
    expect(run(s, 'rallyhostile', outpost.id, sq, []).reason).toMatch(/Hostile/);
    run(s, 'accord', ash.tag, 'hostile');
    expect(run(s, 'rallyhostile', outpost.id, sq, []).ok).toBe(true);
    const m = s.marches[s.marches.length - 1];
    expect(m.rally?.you).toBe(true);
    expect(m.departAt - s.now).toBe(LURE.rallyMs);
  });
});

describe('Tactical Pins', () => {
  it('officers drop up to five pins; each can be cleared', () => {
    const s = founded();
    for (let i = 0; i < PIN_MAX; i++) expect(run(s, 'pindrop', ['anchor', 'target', 'defend'][i % 3], 100 + i, 120, `Pin ${i}`).ok).toBe(true);
    expect(run(s, 'pindrop', 'target', 50, 50, '').reason).toMatch(/At most 5/);
    const id = terr(s)!.pins[0].id;
    expect(run(s, 'pinclear', id).ok).toBe(true);
    expect(terr(s)!.pins).toHaveLength(PIN_MAX - 1);
    expect(run(s, 'pindrop', 'anchor', 10, 10, '<b>Here</b>').ok).toBe(true);
    expect(terr(s)!.pins.at(-1)!.label).not.toMatch(/</);
  });
});

describe('Leviathan Lure and the Abyssal Hunt', () => {
  function withLure() {
    const s = founded(), h = homeCoord(s);
    const b = spotNear(s, 'bastion', h, 16 * MAP_SCALE, 30 * MAP_SCALE);
    run(s, 'tbuild', 'bastion', b.X, b.Y);
    terr(s)!.reserves = { orichalcum: 50000, isotope: 20000 };
    const l = spotNear(s, 'lure', b, 12 * MAP_SCALE, 18 * MAP_SCALE);
    expect(run(s, 'tbuild', 'lure', l.X, l.Y).ok).toBe(true);
    expect(lureOf(s)).toBeTruthy();
    return s;
  }
  it('Bio-Cores charge the Lure; leadership calls the Hunt at 100%', () => {
    const s = withLure();
    expect(run(s, 'huntstart').reason).toMatch(/fully charged/);
    s.materials.bioCores = 500;
    expect(run(s, 'lurefeed', 300).ok).toBe(true);
    // One member feeds at most 120 a day (60%); the rest of the Covenant charges it 2% an hour.
    expect(terr(s)!.lure.charge).toBe(LURE.coresPerDay * LURE.perCore);
    expect(s.materials.bioCores).toBe(500 - LURE.coresPerDay);
    advance(s, s.now + 20 * 3600_000);
    expect(terr(s)!.lure.charge).toBe(100);
    expect(run(s, 'lurefeed', 5).reason).toMatch(/fully charged/);
    expect(run(s, 'huntstart').ok).toBe(true);
    const h = terr(s)!.lure.hunt!;
    expect(h.endAt - h.startAt).toBe(LURE.huntMs);
  });
  it('a Behemoth rally strikes the hull, brings spoils home, and the Hunt ends after 30 minutes', () => {
    const s = withLure();
    terr(s)!.lure.charge = 100;
    expect(run(s, 'huntstart').ok).toBe(true);
    const cap = marchCapacity(s);
    const sq = { ironclad: Math.round(cap * 0.4), rifleman: Math.round(cap * 0.4), sapper: cap - 2 * Math.round(cap * 0.4), rally: 0 };
    expect(run(s, 'behemoth', sq, []).ok).toBe(true);
    expect(run(s, 'behemoth', sq, []).reason).toMatch(/already/);
    const m = s.marches.find((x) => x.target.type === 'lure')!;
    const pearls = s.ops.dive.pearls, plating = s.materials.rigPlating ?? 0;
    advance(s, m.returnAt + 1000);
    const h = terr(s)!.lure.hunt!;
    expect(h.strikes).toBe(1);
    expect(h.hp).toBeLessThan(h.maxHp);
    expect((s.materials.rigPlating ?? 0)).toBeGreaterThan(plating);
    expect(s.ops.dive.pearls).toBeGreaterThan(pearls);
    advance(s, h.startAt + LURE.huntMs + 1000);
    expect(terr(s)!.lure.hunt?.over).toBe(true);
  });
  it('sea monsters yield Bio-Cores, more from Kraken rallies', async () => {
    const { bioCoresFor } = await import('../src/core/territory');
    const { SEA_MONSTERS } = await import('../src/data/content');
    const small = SEA_MONSTERS.find((b) => !b.rally)!, kraken = SEA_MONSTERS.find((b) => b.rally)!;
    expect(bioCoresFor(small.id)).toBeGreaterThan(0);
    expect(bioCoresFor(kraken.id)).toBeGreaterThan(bioCoresFor(small.id));
  });
});

describe('Covenant Shop and reserves', () => {
  it('contributions add to the reserves for Honor; the Vault spends Honor', () => {
    const s = founded();
    s.resources.isotope = 1000;
    const before = terr(s)!.reserves.isotope, honor = s.covenant.honor;
    expect(run(s, 'tcontrib', 'isotope').ok).toBe(true);
    expect(terr(s)!.reserves.isotope).toBe(before + 120);
    expect(s.covenant.honor).toBe(honor + 30);
    s.covenant.honor = 1000;
    const tp = s.teleports.exact;
    expect(run(s, 'qmbuy', 'exact_tp').ok).toBe(true);
    expect(s.teleports.exact).toBe(tp + 1);
    expect(run(s, 'qmbuy', 'exact_tp').reason).toMatch(/Sold out/);
  });
  it('the territory survives a save round-trip', () => {
    const s = founded(), h = homeCoord(s);
    const b = spotNear(s, 'bastion', h, 20 * MAP_SCALE);
    run(s, 'tbuild', 'bastion', b.X, b.Y);
    run(s, 'accord', s.world.pacts[0].tag, 'hostile');
    const back = deserialize(serialize(s))!;
    expect(terr(back)!.structures).toEqual(terr(s)!.structures);
    expect(standing(back, s.world.pacts[0].tag)).toBe('hostile');
  });
  it('the other members fill the reserves over time', () => {
    const s = founded();
    const before = terr(s)!.reserves.orichalcum;
    advance(s, s.now + 2 * 3600_000);
    expect(terr(s)!.reserves.orichalcum).toBeGreaterThan(before);
  });
});
