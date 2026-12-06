import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../src/core/state';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import { armyMods, totalPower } from '../src/core/actions';
import { unitStats } from '../src/core/combat';
import { marchTravel } from '../src/core/economy';
import * as Rg from '../src/core/systems/pressureRig';
import { RIG_SLOTS } from '../src/core/systems/state';

const T0 = Date.UTC(2026, 11, 6, 9);
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
function rich(): GameState { const s = newGame(T0); Object.assign(s.materials, { rigPlating: 100000, schematics: 10000, isotopeSlivers: 10000 }); return s; }
const raise = (s: GameState, slot: string, mark: number) => { while (Rg.rig(s).pieces[slot as 'mantle'].mark < mark || Rg.rig(s).pieces[slot as 'mantle'].lv < 1) if (!run(s, 'rigup', slot).ok) break; };

describe('Commander Pressure Rig', () => {
  it('fabricate, ten levels per Mark with Rig Plating, then a Mark step with Schematics, up to Mark V', () => {
    const s = rich();
    expect(newGame(T0).systems.rig.pieces.mantle.mark).toBe(0);
    expect(run(newGame(T0), 'rigup', 'mantle').reason).toMatch(/Plating/);
    run(s, 'rigup', 'mantle');
    expect(Rg.rig(s).pieces.mantle).toMatchObject({ mark: 1, lv: 1 });
    for (let i = 0; i < 9; i++) run(s, 'rigup', 'mantle');
    expect(Rg.rig(s).pieces.mantle.lv).toBe(10);
    const sch = s.materials.schematics!;
    run(s, 'rigup', 'mantle');
    expect(Rg.rig(s).pieces.mantle).toMatchObject({ mark: 2, lv: 1 });
    expect(sch - s.materials.schematics!).toBe(Rg.MARK_SCHEMATICS[1]);
    for (let i = 0; i < 60; i++) run(s, 'rigup', 'mantle');
    expect(Rg.rig(s).pieces.mantle).toMatchObject({ mark: 5, lv: 10 });
    expect(run(s, 'rigup', 'mantle').reason).toMatch(/fully forged/);
  });

  it('buffs every fleet whichever heroes sail: the Mantle thickens Hullguards, the Gauntlets sharpen Spearheads and Goliaths', () => {
    const s = rich();
    const hp0 = unitStats('ironclad', armyMods(s, [])).hp, atk0 = unitStats('rally', armyMods(s, [])).attack;
    const p0 = totalPower(s);
    run(s, 'rigup', 'mantle'); run(s, 'rigup', 'gauntlets');
    expect(unitStats('ironclad', armyMods(s, [])).hp / hp0).toBeCloseTo(1 + Rg.pieceBonus({ mark: 1, lv: 1, sockets: [] }) / 100, 3);
    expect(unitStats('rally', armyMods(s, [])).attack).toBeGreaterThan(atk0);
    expect(unitStats('sapper', armyMods(s, [])).attack).toBeCloseTo(unitStats('sapper', armyMods(newGame(T0), [])).attack);
    expect(totalPower(s)).toBeGreaterThanOrEqual(p0);
  });

  it('three pieces at one Mark wake the Resonance (+hull); six add cruise speed', () => {
    const s = rich();
    for (const k of RIG_SLOTS.slice(0, 2)) raise(s, k, 4);
    expect(Rg.resonance(s).three).toBe(0);
    raise(s, RIG_SLOTS[2], 4);
    expect(Rg.resonance(s).three).toBe(4);
    expect(Rg.classPct(s).sapper!.hp).toBe(8); // +8% All Unit Hull HP at Mark IV
    const slow = marchTravel(s, 1000);
    for (const k of RIG_SLOTS.slice(3)) raise(s, k, 4);
    expect(Rg.resonance(s).six).toBe(4);
    expect(Rg.marchPct(s)).toBe(5);
    expect(marchTravel(s, 1000)).toBeLessThan(slow);
  });

  it('Lattice sockets open at Mark II-IV; isotopes refine 1-10 with Slivers and move between sockets', () => {
    const s = rich();
    run(s, 'rigup', 'mantle');
    const r = run(s, 'isoforge', 'violet'); expect(r.ok).toBe(true);
    const id = Number(r.name);
    expect(run(s, 'isosock', 'mantle', 0, id).reason).toMatch(/Mark II/);
    raise(s, 'mantle', 2);
    const before = Rg.classPct(s).ironclad!.hp;
    expect(run(s, 'isosock', 'mantle', 0, id).ok).toBe(true);
    expect(Rg.classPct(s).ironclad!.hp - before).toBeCloseTo(Rg.isoBonus(1));
    for (let i = 0; i < 12; i++) run(s, 'isorefine', id);
    expect(Rg.rig(s).isotopes[0].lv).toBe(10);
    raise(s, 'manifold', 2);
    run(s, 'isosock', 'manifold', 0, id);
    expect(Rg.rig(s).pieces.mantle.sockets[0]).toBeNull();
    expect(Rg.rig(s).pieces.manifold.sockets[0]).toBe(id);
    const c = deserialize(serialize(s))!;
    expect(Rg.rig(c)).toEqual(Rg.rig(s));
  });
});
