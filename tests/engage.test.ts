import { describe, expect, it } from 'vitest';
import { newGame, DAY } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { award, dailyPoints, loginBonusReady } from '../src/core/progress';
import { LIVE_BY_ID, LIVE_CYCLE_DAYS, liveEndsAt, livePoints, liveReady } from '../src/core/liveops';
import { INTEL_DAILY, intelBatchSize, intelDaily, claimIntelChest } from '../src/core/intel';
import { salvage, salvageGrants, salvageTagsPerMinute } from '../src/core/sublevel';
import { STATE_LAUNCH } from '../src/core/stateage';

const game = () => { const s = newGame(STATE_LAUNCH + 2 * 3600_000, 7); advance(s, s.now); return s; };
const run = (s: ReturnType<typeof game>, t: string, ...a: unknown[]) => runCommand(s, { t, a } as never);

describe('Always-live events', () => {
  it('score from builds, research, training, monsters and Dredging, and pay milestones', () => {
    const s = game();
    award(s, 'build', 2); award(s, 'research', 1); award(s, 'train', 50);
    expect(livePoints(s, 'mobilize')).toBe(20 * 2 + 25 + 10);
    award(s, 'monster', 3); award(s, 'rally', 1);
    expect(livePoints(s, 'hunt')).toBe(30 + 40);
    award(s, 'dredge', 2); award(s, 'haul', 5000);
    expect(livePoints(s, 'dredge')).toBe(40 + 5);
    expect(liveReady(s, 'mobilize')).toBe(1);
    const before = s.acceleratorMinutes;
    expect(run(s, 'liveclaim', 'mobilize', 0).ok).toBe(true);
    expect(s.acceleratorMinutes).toBe(before + 30);
    expect(run(s, 'liveclaim', 'mobilize', 0).ok).toBe(false);
    expect(run(s, 'liveclaim', 'mobilize', 5).ok).toBe(false);
  });

  it('are always on: a fresh round with fresh milestones every 3 days', () => {
    const s = game();
    award(s, 'build', 5);
    expect(liveEndsAt(s.now) - s.now).toBeLessThanOrEqual(LIVE_CYCLE_DAYS * DAY);
    s.now = liveEndsAt(s.now) + 1;
    expect(livePoints(s, 'mobilize')).toBe(0);
    expect(LIVE_BY_ID.dredge.tiers.length).toBeGreaterThanOrEqual(5);
  });
});

describe('7-Day sign-in: Earn It bonus', () => {
  it('opens after the day\'s sign-in once daily activity reaches 40 points', () => {
    const s = game();
    expect(loginBonusReady(s)).toBe(false);
    expect(run(s, 'claimlogin').ok).toBe(true);
    expect(run(s, 'claimloginbonus').ok).toBe(dailyPoints(s) >= 40);
  });
});

describe('Sonar Intel', () => {
  it('6 missions a batch, 7 from Radar Lv 5, 8 from Lv 10', () => {
    const s = game();
    expect(intelBatchSize(s)).toBe(6);
    s.intel.level = 5; expect(intelBatchSize(s)).toBe(7);
    s.intel.level = 10; expect(intelBatchSize(s)).toBe(8);
  });
  it('the daily Intel bar opens chests at 2, 4 and 6 missions claimed', () => {
    const s = game();
    expect(claimIntelChest(s, 0)).toBeNull();
    intelDaily(s).n = 2;
    expect(claimIntelChest(s, 0)).toEqual(INTEL_DAILY[0].grants);
    expect(claimIntelChest(s, 0)).toBeNull();
    expect(claimIntelChest(s, 1)).toBeNull();
  });
});

describe('AFK Salvage Chest', () => {
  it('fills with BioTags too: about one every 6 hours at the first stage', () => {
    expect(salvageTagsPerMinute(1) * 360).toBeCloseTo(1, 6);
    const s = game();
    s.sublevel.stage = 1; s.sublevel.idleSince = s.now - 12 * 3600_000;
    const g = salvageGrants(salvage(s).loot);
    expect(g.find((x) => x.type === 'blankTags')).toMatchObject({ type: 'blankTags', rarity: 'rare' });
  });
});

describe('Phase 2', () => {
  it('Covenant Tech donations run on charges: 20 held, one back every 20 minutes', async () => {
    const { donationCharges } = await import('../src/core/covenant');
    const s = game();
    expect(donationCharges(s).n).toBe(20);
    s.covenant.donations.charges = 5; s.covenant.donations.chargeAt = s.now;
    s.now += 41 * 60_000;
    expect(donationCharges(s).n).toBe(7);
  });
  it('Commander Rank: daily points grow with the streak, and a free chest once a day', async () => {
    const Cr = await import('../src/core/cmdrank');
    const s = game(), p0 = s.prestigePoints;
    expect(run(s, 'cmdpoints').ok).toBe(true);
    expect(s.prestigePoints).toBe(p0 + Cr.cmdPointsFor(1));
    expect(run(s, 'cmdpoints').ok).toBe(false);
    s.now += DAY;
    expect(Cr.cmdStreakNext(s)).toBe(2);
    expect(run(s, 'cmdchest').ok).toBe(true);
    expect(run(s, 'cmdchest').ok).toBe(false);
  });
  it('the Free Daily Gift is free for everyone, once a day', async () => {
    const s = game();
    expect(run(s, 'buy', 'daily_free_gift').ok).toBe(true);
    expect(run(s, 'buy', 'daily_free_gift').ok).toBe(false);
  });
});
