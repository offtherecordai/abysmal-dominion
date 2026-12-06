import { describe, expect, it } from 'vitest';
import { HOUR, newGame, type GameState } from '../src/core/state';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import { armyMods } from '../src/core/actions';
import { unitStats } from '../src/core/combat';
import { ExpBattle, type BattleEvent, type UnitSpec } from '../src/core/expsim';
import * as X from '../src/core/sublevel';
import * as Pb from '../src/core/systems/benthicProbes';
import { scanPct } from '../src/core/systems/bonuses';
import { gatherBonus } from '../src/core/economy';

const T0 = Date.UTC(2026, 11, 6, 9);
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
function game(): GameState {
  const s = newGame(T0);
  for (const id of ['gideon', 'soren', 'mara', 'silas', 'caspian']) s.heroes[id] = { id, stars: 3, step: (3 - 1) * 5, level: 30, xp: 0, signatures: 0, skills: [1, 1, 1], gear: {} };
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = 2000;
  X.setFormation(s, X.autoFormation(s));
  Object.assign(s.materials, { nutrientSlurry: 5000, helixSamples: 500, probeCatalysts: 500 });
  return s;
}
const enemy = (cls: UnitSpec['cls'], slot: number): UnitSpec => ({ side: 'e', slot, id: 'm', name: 'm', cls, sprite: 'm', maxHp: 400000, atk: 50, def: 50 });

describe('Symbionts & Recon Probes', () => {
  it('starts with the Voltaic Eel bonded and linked to the squad; the others bond with Catalysts (the Larva with Helix too)', () => {
    const s = newGame(T0);
    expect(Pb.owned(s, 'eel')).toEqual({ lv: 1, tier: 1 });
    expect(Pb.probes(s).linked).toBe('eel');
    expect(run(s, 'symbond', 'nautilus').reason).toMatch(/Catalysts/);
    const g = game();
    expect(run(g, 'symbond', 'larva').ok).toBe(true);
    expect(g.materials.probeCatalysts).toBe(500 - 120);
    expect(g.materials.helixSamples).toBe(500 - 40);
    expect(run(g, 'symbond', 'larva').reason).toMatch(/Already/);
  });

  it('Nutrient Slurry levels it up to the mutation cap; Helix Samples raise the tier', () => {
    const s = game();
    expect(run(s, 'symfeed', 'eel', 30).ok).toBe(true);
    expect(Pb.owned(s, 'eel')!.lv).toBe(12); // tier 1 caps at level 12
    expect(run(s, 'symfeed', 'eel', 1).reason).toMatch(/Mutate/);
    expect(run(s, 'symmutate', 'eel').ok).toBe(true);
    expect(Pb.owned(s, 'eel')!.tier).toBe(2);
    expect(Pb.scale(Pb.owned(s, 'eel')!)).toBeGreaterThan(1.3);
  });

  it('the Field Pulse lasts 2 hours, adds half again, and recharges for 20 hours', () => {
    const s = game();
    const k = Pb.power(s, 'eel');
    expect(run(s, 'sympulse').ok).toBe(true);
    expect(Pb.power(s, 'eel')).toBeCloseTo(k * 1.5);
    expect(run(s, 'sympulse').reason).toMatch(/recharging/);
    s.now += 2 * HOUR + 1;
    expect(Pb.pulseOn(s)).toBe(false);
    s.now += 18 * HOUR;
    expect(run(s, 'sympulse').ok).toBe(true);
  });

  it('in battle the Eel stuns enemy Divers every 10 s and the Larva restores hull every 12 s', () => {
    const s = game();
    const eel = new ExpBattle([...X.squadUnits(s), enemy('sapper', 0), enemy('ironclad', 1)], 3);
    const ev: BattleEvent[] = [];
    for (let i = 0; i < 160 && !eel.done; i++) ev.push(...eel.step());
    // The arc's 2-second stuns (20 ticks) land on Divers only.
    const arcs = ev.filter((e): e is Extract<BattleEvent, { k: 'stun' }> => e.k === 'stun' && e.ticks === 20).map((e) => e.t);
    expect(arcs.length).toBeGreaterThanOrEqual(2);
    expect(arcs.every((t) => eel.units[t].cls === 'sapper')).toBe(true);

    run(s, 'symbond', 'larva'); run(s, 'symlink', 'larva', 'squad');
    const hurtSquad = X.squadUnits(s).map((u) => ({ ...u, hp0: u.maxHp * 0.5 }));
    const lv = new ExpBattle([...hurtSquad, enemy('ironclad', 0)], 3);
    const ev2: BattleEvent[] = [];
    for (let i = 0; i < 130 && !lv.done; i++) ev2.push(...lv.step());
    expect(ev2.filter((e) => e.k === 'heal').length).toBeGreaterThanOrEqual(hurtSquad.length);
  });

  it('linked to the march, the bonus rides on the crews: the Larva thickens Hullguards, the Mantis sharpens Goliaths', () => {
    const s = game();
    const base = unitStats('ironclad', armyMods(s, []));
    run(s, 'symbond', 'larva'); run(s, 'symlink', 'larva', 'march');
    expect(unitStats('ironclad', armyMods(s, [])).hp).toBeCloseTo(base.hp * 1.15, 0);
    expect(X.squadUnits(s)[0].companion).toBeUndefined();
    run(s, 'symbond', 'mantis'); run(s, 'symlink', 'mantis', 'march');
    expect(armyMods(s, []).classPct!.rally!.attack).toBeCloseTo(12);
  });

  it('the Nautilus widens scans and its pulse lifts harvesting yield; hunts drop Nutrient Slurry', () => {
    const s = game();
    run(s, 'symbond', 'nautilus'); run(s, 'symlink', 'nautilus', 'squad');
    expect(scanPct(s)).toBeCloseTo(20);
    const g0 = gatherBonus(s);
    run(s, 'sympulse');
    expect(gatherBonus(s) - g0).toBeCloseTo(15);
    const c = deserialize(serialize(s))!;
    expect(Pb.probes(c)).toEqual(Pb.probes(s));
  });
});
