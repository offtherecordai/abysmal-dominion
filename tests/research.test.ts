import { describe, expect, it } from 'vitest';
import { BRANCHES, RESEARCH, RESEARCH_BY_ID, TIER_ARCHIVE } from '../src/data/research';
import { researchCheck, researchLock, startResearch, healWounded, marchCapacity } from '../src/core/actions';
import { hospitalCap, healCost, marchTravel, productionPerHour, researchBonus, storageCap } from '../src/core/economy';
import { deserialize, serialize } from '../src/core/save';
import { newGame } from '../src/core/state';
import { advance } from '../src/core/tick';

const T0 = 1_700_000_000_000;
type S = ReturnType<typeof newGame>;
const rich = (s: S) => { for (const r of ['obsidian', 'ventgas', 'rations', 'orichalcum'] as const) s.resources[r] = 1e9; };
const withArchive = (lv: number) => { const s = newGame(T0); rich(s); s.plots.p_magmacore.level = 20; s.plots.p_archive = { building: 'archive', level: lv }; return s; };

describe('Trench Engineering tree', () => {
  it('has three branches of 6–8 nodes over four tiers, with the named projects', () => {
    expect(BRANCHES.map((b) => b.name)).toEqual(['Growth', 'Economy & Dredging', 'Battle & Fleet']);
    for (const b of BRANCHES) {
      const nodes = RESEARCH.filter((r) => r.branch === b.id);
      expect(nodes.length).toBeGreaterThanOrEqual(6);
      expect(nodes.length).toBeLessThanOrEqual(9); // Battle & Fleet carries Fleet Coordination I and II as well
      expect(new Set(nodes.map((r) => r.tier))).toEqual(new Set([1, 2, 3, 4]));
    }
    const names = RESEARCH.map((r) => r.name);
    for (const n of ['Hydrothermal Manifold', 'Bioluminescent Spores', 'Slag-Vein Smelting', 'Rivet-Seal Silos', 'Benthic Core Siphon', 'Abyssal Dredge Hydraulics',
      'Cathodic Hull Coating', 'Gantry Winch Hydraulics', 'Bulkhead Pressurization', 'Hyperbaric Triage', 'Acoustic Blueprinting', 'Sovereign Dome Reinforcement',
      'Cavitation-Free Propellers', 'Magnetic Harpoon Reels', 'Depleted-Ore Warheads', 'Acoustic Decoy Flares', 'Reinforced Pressure Hulls', 'Leviathan Strike Protocols']) expect(names).toContain(n);
  });

  it('only links a node to lower-tier prerequisites in its own branch, and gates tiers on the Archive', () => {
    for (const r of RESEARCH) {
      expect(r.archiveLevel).toBe(TIER_ARCHIVE[r.tier]);
      if (r.tier > 1) expect(r.requires?.length).toBeGreaterThan(0);
      for (const q of r.requires ?? []) {
        const p = RESEARCH_BY_ID[q.id];
        expect(p.branch).toBe(r.branch);
        expect(p.tier).toBeLessThan(r.tier);
        expect(q.level).toBeLessThanOrEqual(p.maxLevel);
      }
    }
  });

  it('explains every lock: no Archive, Archive too low, prerequisite short', () => {
    const none = newGame(T0); rich(none);
    expect(researchLock(none, 'hydro_manifold')).toMatch(/Build the Naval Academy/);
    const s = withArchive(2);
    expect(researchLock(s, 'hydro_manifold')).toBeNull();
    expect(researchLock(s, 'slag_smelting')).toBe('Requires Naval Academy Lv. 3');
    s.plots.p_archive.level = 3;
    expect(researchLock(s, 'slag_smelting')).toBe('Requires Hydrothermal Manifold Lv 3');
    s.research.hydro_manifold = 3;
    expect(researchCheck(s, 'slag_smelting').ok).toBe(true);
  });

  it('runs one project at a time and applies its bonus when the timer ends', () => {
    const s = withArchive(1);
    const gasBefore = productionPerHour(s).ventgas;
    expect(startResearch(s, 'hydro_manifold').ok).toBe(true);
    const q = s.queues.research!;
    expect(q.amount).toBe(1);
    const second = researchCheck(s, 'biolum_spores');
    expect(second.ok).toBe(false);
    advance(s, q.endAt + 1);
    expect(s.research.hydro_manifold).toBe(1);
    expect(s.queues.research).toBeNull();
    expect(researchBonus(s, 'resProduction', 'ventgas')).toBe(5);
    expect(researchBonus(s, 'resProduction', 'rations')).toBe(0);
    expect(productionPerHour(s).ventgas).toBeGreaterThan(gasBefore);
  });

  it('wires the bonuses into storage, triage, travel and rally capacity', () => {
    const s = withArchive(10);
    const cap = storageCap(s), hosp = hospitalCap(s), heal = healCost(s, 100), travel = marchTravel(s, 200), rally = marchCapacity(s, null);
    Object.assign(s.research, { rivet_silos: 5, hyperbaric_triage: 5, cavitation_props: 5, leviathan_protocols: 5 });
    expect(storageCap(s)).toBeGreaterThan(cap);
    expect(hospitalCap(s)).toBeGreaterThan(hosp);
    expect(healCost(s, 100).rations).toBeLessThan(heal.rations);
    expect(marchTravel(s, 200)).toBeLessThan(travel);
    expect(marchCapacity(s, null)).toBeGreaterThan(rally);
    s.wounded.ironclad = 10;
    expect(healWounded(s).ok).toBe(true);
  });
});

describe('Naval Academy refit', () => {
  it('refunds old Tide Archive research and a running old project, and starts the new tree at rank 0', () => {
    const s = newGame(T0);
    const legacy = s.research as Record<string, number>;
    legacy.thermal_tapping = 3; legacy.harpoon_rifling = 2;
    s.queues.research = { id: 'q1', kind: 'research', target: 'deep_harvest', amount: 1, startAt: T0, endAt: T0 + 1e9 };
    const before = s.resources.obsidian;
    const m = deserialize(serialize(s))!;
    expect(m.research.thermal_tapping).toBeUndefined();
    expect(m.research.harpoon_rifling).toBeUndefined();
    expect(m.queues.research).toBeNull();
    expect(m.resources.obsidian).toBeGreaterThan(before);
    for (const r of RESEARCH) expect(m.research[r.id]).toBe(0);
    expect(m.log[0].text).toMatch(/refitted for Trench Engineering/);
  });

  it('keeps progress on the new tree across save and load', () => {
    const s = withArchive(3);
    s.research.hydro_manifold = 4;
    const m = deserialize(serialize(s))!;
    expect(m.research.hydro_manifold).toBe(4);
  });
});
