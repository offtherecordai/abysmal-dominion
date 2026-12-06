import { describe, expect, it } from 'vitest';
import { PLOTS, plotsForTier } from '../src/data/dome';
import { deserialize, serialize } from '../src/core/save';
import { newGame } from '../src/core/state';

describe('Dominion plot layout', () => {
  it('has 21 slots: 14 painted structures and 7 floor pads, each tier adding at least one', () => {
    expect(PLOTS.length).toBe(21);
    expect(PLOTS.filter((p) => !p.fixed).length).toBe(10);
    for (let t = 2; t <= 5; t++) expect(plotsForTier(t).length).toBeGreaterThan(plotsForTier(t - 1).length);
  });

  it('moves buildings off retired pads into free plots and refunds what does not fit', () => {
    const s = newGame(0);
    s.plots.p_magmacore.level = 22; // tier 5: every kept plot is unlocked
    const kept = PLOTS.filter((p) => !p.fixed).map((p) => p.id);
    for (const id of kept) if (!s.plots[id].building) s.plots[id] = { building: 'quarry', level: 2 };
    s.plots.o9 = { building: null, level: 0 }; // one free slot
    const legacy = s.plots as Record<string, { building: string | null; level: number }>;
    legacy.o14 = { building: 'smeltery', level: 4 };
    legacy.o15 = { building: 'kelpfarm', level: 3 };
    s.queues.build.push({ id: 'q1', kind: 'build', target: 'o14', building: 'smeltery', amount: 5, startAt: 0, endAt: 1e12 });
    const before = s.resources.obsidian;
    const m = deserialize(serialize(s))!;
    expect(m.plots.o14).toBeUndefined();
    expect(m.plots.o15).toBeUndefined();
    expect(m.plots.o9).toEqual({ building: 'smeltery', level: 4 });
    expect(m.queues.build[0].target).toBe('o9');
    expect(m.resources.obsidian).toBeGreaterThan(before); // the kelp farm had nowhere to go
    expect(Object.keys(m.plots).sort()).toEqual(PLOTS.map((p) => p.id).sort());
  });

  it('pulls a building off a pad that now unlocks at a later tier', () => {
    const s = newGame(0);
    s.plots.p_magmacore.level = 7; // tier 2
    s.plots.o4 = { building: null, level: 0 };
    s.plots.o7 = { building: 'quarry', level: 5 }; // o7 used to be a tier 2 pad; now tier 3
    const m = deserialize(serialize(s))!;
    expect(m.plots.o7).toEqual({ building: null, level: 0 });
    expect(Object.values(m.plots).some((p) => p.building === 'quarry' && p.level === 5)).toBe(true);
  });
});
