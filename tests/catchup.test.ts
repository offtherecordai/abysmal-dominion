import { describe, expect, it } from 'vitest';
import { DAY, HOUR, newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import { DAILY_MILESTONES, DAILY_QUESTS } from '../src/data/content';
import { dailyPoints, dailyProgress } from '../src/core/progress';
import { AWAY_MS, MILESTONES, milestoneReady, milestonesReady } from '../src/core/catchup';
import { veiled, veilCount } from '../src/core/veil';
import { exp } from '../src/core/expstate';

const T0 = Date.UTC(2026, 11, 6, 9);
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
function game(): GameState {
  const s = newGame(T0); advance(s, T0);
  s.tutorial = { ...s.tutorial, done: true };
  return s;
}

describe('Daily Trench Directives', () => {
  it('ten tasks, 200 points reachable, Activity chests at 40 / 80 / 120 / 160 / 200', () => {
    expect(DAILY_QUESTS).toHaveLength(10);
    expect(DAILY_QUESTS.reduce((a, q) => a + q.points, 0)).toBeGreaterThanOrEqual(200);
    expect(DAILY_MILESTONES.map((m) => m.points)).toEqual([40, 80, 120, 160, 200]);
    const kinds = new Set<string>(DAILY_MILESTONES.flatMap((m) => m.reward.map((g) => g.type)));
    for (const k of ['batteryCells', 'tagDraw', 'crystals', 'acceleratorMinutes']) expect(kinds.has(k)).toBe(true);
    for (const id of ['d_salvage', 'd_depths', 'd_dredge', 'd_monster', 'd_tech', 'd_train', 'd_research', 'd_intel']) expect(DAILY_QUESTS.some((q) => q.id === id)).toBe(true);
  });

  it('a Depths win counts, and the count resets at 00:00 UTC', () => {
    const s = game();
    expect(run(s, 'xfight', 1, 'manual', []).ok).toBe(true);
    expect(dailyProgress(s, 'd_depths')).toBe(1);
    run(s, 'xfight', 1, 'manual', []);
    expect(dailyProgress(s, 'd_depths')).toBe(2);
    expect(run(s, 'claimdaily', 'd_depths').ok).toBe(true);
    expect(dailyPoints(s)).toBe(30);
    advance(s, (Math.floor(s.now / DAY) + 1) * DAY + 1000);
    expect(dailyProgress(s, 'd_depths')).toBe(0);
    expect(dailyPoints(s)).toBe(0);
  });

  it('a save from before the new stats counts them from today, not from zero-day', () => {
    const s = game();
    run(s, 'xfight', 1, 'manual', []);
    const old = JSON.parse(serialize(s));
    delete old.stats.depthsWins; delete old.daily.base.depthsWins;
    const back = deserialize(JSON.stringify(old))!;
    advance(back, back.now + 1000);
    expect(dailyProgress(back, 'd_depths')).toBe(0);
    run(back, 'xfight', 1, 'manual', []);
    expect(dailyProgress(back, 'd_depths')).toBe(1);
  });
});

describe('Stratum & Dome Milestones', () => {
  it('claim once each, when reached', () => {
    const s = game();
    const mc5 = MILESTONES.find((m) => m.id === 'mc5')!;
    expect(milestoneReady(s, mc5)).toBe(false);
    expect(run(s, 'milestoneclaim', 'mc5').reason).toMatch(/Not reached/);
    s.plots.p_magmacore.level = 5;
    expect(milestoneReady(s, mc5)).toBe(true);
    const plating = s.materials.rigPlating ?? 0;
    expect(run(s, 'milestoneclaim', 'mc5').ok).toBe(true);
    expect(run(s, 'milestoneclaim', 'mc5').reason).toMatch(/Already/);
    exp(s).stage = 35;
    expect(milestonesReady(s)).toBe(2);
    expect(run(s, 'milestoneclaim', 'st30').ok).toBe(true);
    expect(s.materials.rigPlating).toBeGreaterThan(plating);
    expect(run(s, 'covjoin', 'brt').ok).toBe(true);
    expect(run(s, 'milestoneclaim', 'cv_join').ok).toBe(true);
    const back = deserialize(serialize(s))!;
    expect(back.milestones?.claimed).toEqual(['mc5', 'st30', 'cv_join']);
  });
});

describe('Re-Supply Catch-Up Crate', () => {
  it('no crate after a short break; one after 24 hours, sized up by raids taken while away', () => {
    const s = game();
    run(s, 'resupplycheck');
    s.now += 20 * HOUR;
    run(s, 'resupplycheck');
    expect(s.resupply ?? null).toBeNull();
    s.now += AWAY_MS + HOUR;
    s.pvp.history.unshift({ at: s.now - HOUR, dir: 'in', name: 'Maren Pike', won: false, loot: {} });
    run(s, 'resupplycheck');
    const c = s.resupply!;
    expect(c).toBeTruthy();
    expect(c.raids).toBe(1);
    const ha = c.grants.find((g) => g.type === 'acceleratorMinutes') as { amount: number };
    expect(ha.amount).toBeGreaterThanOrEqual(120);
    expect(c.grants.some((g) => g.type === 'tagDraw' && g.rarity === 'epic')).toBe(true);
    // A second check does not pack another.
    s.now += 2 * DAY; run(s, 'resupplycheck');
    expect(s.resupply).toBe(c);
  });

  it('claiming grants the pack and raises the 8-hour Ghost Veil when asked', () => {
    const s = game();
    s.pvp.veilUntil = 0; s.pvp.veilCooldownUntil = 0;
    s.now += 3 * DAY; run(s, 'resupplycheck');
    const before = s.acceleratorMinutes;
    expect(run(s, 'resupplyclaim', true).ok).toBe(true);
    expect(s.acceleratorMinutes).toBeGreaterThan(before);
    expect(veiled(s)).toBe(true);
    expect(s.resupply).toBeNull();
    expect(run(s, 'resupplyclaim', true).reason).toMatch(/No crate/);
  });

  it('or keeps the Ghost Veil in the inventory', () => {
    const s = game();
    s.pvp.veilUntil = 0;
    const veils = veilCount(s, '8h');
    s.now += 2 * DAY; run(s, 'resupplycheck');
    expect(run(s, 'resupplyclaim', false).ok).toBe(true);
    expect(veiled(s)).toBe(false);
    expect(veilCount(s, '8h')).toBe(veils + 1);
  });
});
