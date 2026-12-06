import { describe, expect, it } from 'vitest';
import { DOME_TIERS, PLOTS, domeTierFor, plotsForTier } from '../src/data/dome';
import { buildCheck, startBuild, tierPreview, unlockedPlots, builderSlots } from '../src/core/actions';
import { buildingTime, domeTier, magmaCoreLevel, magmaCoreSeconds, surgeAt, thermal, integrityMult, staminaCap } from '../src/core/economy';
import { newGame, HOUR, MIN } from '../src/core/state';
import { advance } from '../src/core/tick';
import { serialize, deserialize } from '../src/core/save';

const T0 = 1_700_000_000_000;
const rich = (s: ReturnType<typeof newGame>) => { for (const r of ['obsidian', 'ventgas', 'rations', 'orichalcum'] as const) s.resources[r] = 1e9; };

describe('first-session pacing curve', () => {
  it('Magma Core upgrade times follow 10s → 1m → 5m → 15m → 1h+', () => {
    expect([2, 3, 4, 5, 6].map(magmaCoreSeconds)).toEqual([10, 60, 300, 900, 3600]);
    for (let l = 7; l <= 30; l++) expect(magmaCoreSeconds(l)).toBeGreaterThan(magmaCoreSeconds(l - 1));
  });
  it('mid-tier upgrades become multi-hour bottlenecks', () => {
    expect(magmaCoreSeconds(11)).toBeGreaterThan(6 * HOUR / 1000);
    expect(magmaCoreSeconds(16)).toBeGreaterThan(12 * HOUR / 1000);
  });
  it('a fresh player can upgrade the Magma Core to Lv 2 in 10 seconds', () => {
    const s = newGame(T0);
    expect(magmaCoreLevel(s)).toBe(1);
    expect(buildingTime(s, 'magmacore', 2)).toBe(10);
    expect(startBuild(s, 'p_magmacore').ok).toBe(true);
    advance(s, s.now + 10_000);
    expect(magmaCoreLevel(s)).toBe(2);
  });
  it('the Magma Core is gated on the Thermal Exchanger (bottleneck pacing)', () => {
    const s = newGame(T0); rich(s);
    s.plots.p_magmacore.level = 4;
    const r = buildCheck(s, 'p_magmacore');
    expect(r.ok).toBe(false);
    expect(r.ok ? '' : r.reason).toMatch(/Thermal Exchanger/);
  });
});

describe('expanding dome tiers', () => {
  it('maps Magma Core levels to the five named tiers', () => {
    expect([1, 5, 6, 10, 11, 15, 16, 20, 21, 30].map((l) => domeTierFor(l).tier)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    expect(DOME_TIERS.map((t) => t.name)).toEqual(['Salvage Pressure Dome', 'Pressurized Brass Habitat', 'Sunken Vault Sanctuary', 'Cobalt Spire Citadel', 'Sovereign Abyssal Metropolis']);
  });
  it('each tier grows the dome and unlocks new plots', () => {
    for (let t = 2; t <= 5; t++) {
      expect(DOME_TIERS[t - 1].radius).toBeGreaterThan(DOME_TIERS[t - 2].radius);
      expect(plotsForTier(t).length).toBeGreaterThan(plotsForTier(t - 1).length);
    }
    expect(PLOTS.find((p) => p.fixed === 'temple')?.tier).toBe(3);
    expect(PLOTS.find((p) => p.fixed === 'subdock')?.tier).toBe(3);
    expect(PLOTS.find((p) => p.fixed === 'mirror')?.tier).toBe(4);
  });
  it('plots outside the current tier are locked', () => {
    const s = newGame(T0); rich(s);
    expect(unlockedPlots(s).some((p) => p.id === 'p_temple')).toBe(false);
    expect(buildCheck(s, 'p_temple').ok).toBe(false);
  });
  it('tier preview reports the next tier, new plots and levels to go', () => {
    const s = newGame(T0);
    const pv = tierPreview(s);
    expect(pv.current.tier).toBe(1);
    expect(pv.next?.name).toBe('Pressurized Brass Habitat');
    expect(pv.levelsToGo).toBe(5);
    expect(pv.newPlots).toBeGreaterThan(0);
  });
  it('reaching a new tier fires the tier-up offer', () => {
    const s = newGame(T0); rich(s);
    s.plots.p_magmacore.level = 5; s.plots.p_exchanger.level = 5;
    expect(startBuild(s, 'p_magmacore').ok).toBe(true);
    advance(s, s.queues.build[0].endAt);
    expect(domeTier(s).tier).toBe(2);
    expect(s.offers.some((o) => o.trigger === 'magmacore_tier')).toBe(true);
  });
});

describe('thermal survival', () => {
  it('surges warn ahead, then raise demand while active', () => {
    const s = newGame(T0);
    expect(surgeAt(s)).toBeNull();
    const warn = surgeAt(s, T0 + 10 * MIN);
    expect(warn && !warn.active).toBe(true);
    s.now = warn!.startAt + 1000;
    const calm = { ...thermal({ ...s, now: warn!.startAt - 30 * MIN } as typeof s) };
    expect(thermal(s).demand).toBeGreaterThan(calm.demand);
  });
  it('a cold dome loses integrity and production slows', () => {
    const s = newGame(T0);
    s.plots.p_exchanger.level = 0;
    s.plots.p_magmacore.level = 1;
    const first = surgeAt(s, T0 + 10 * MIN)!;
    advance(s, first.endAt);
    expect(s.thermal.integrity).toBeLessThan(100);
    expect(integrityMult(40)).toBeLessThan(1);
  });
  it('running out of Vent-Gas is flagged', () => {
    const s = newGame(T0);
    s.resources.ventgas = 0;
    s.plots.o2.level = 0;
    advance(s, s.now + 2 * HOUR);
    expect(s.thermal.gasOut).toBe(true);
  });
});

describe('stamina & persistence', () => {
  it('stamina regenerates 1 per 3 minutes up to the cap', () => {
    const s = newGame(T0); s.stamina = 0;
    advance(s, s.now + 30 * MIN);
    expect(Math.floor(s.stamina)).toBe(10);
    advance(s, s.now + 48 * HOUR);
    expect(s.stamina).toBe(staminaCap(s));
  });
  it('save round-trips', () => {
    const s = newGame(T0); startBuild(s, 'p_magmacore');
    const back = deserialize(serialize(s))!;
    expect(back.plots).toEqual(s.plots);
    expect(builderSlots(back)).toBe(1);
  });
});
