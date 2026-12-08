import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import * as A from '../src/core/actions';
import * as P from '../src/core/progress';
import { applyGrants } from '../src/core/grants';
import type { ScanResult } from '../src/core/heroes';
import { bumpPurchase, bumpVisit, emptyCohort, noteActiveDay, summarize } from '../src/core/metrics';
import { DAILY_MILESTONES, LOGIN_REWARDS } from '../src/data/content';
import { BADGE_BY_ID } from '../src/data/cosmetics';
import { DOME_SKINS } from '../src/data/dome';
import { PITY } from '../src/data/heroes';
import { SKU_BY_ID } from '../src/monetization/catalog';
import { comingUp } from '../src/platform/notify';
import { bestOf, bigPull, revealLength, REVEAL_SWEEP_MS } from '../src/ui/relay';

const T0 = Date.UTC(2026, 11, 7, 12);
const DAY = 86_400_000;

describe('the Relay reveal', () => {
  const tags = (rarity: 'rare' | 'epic' | 'mythic'): ScanResult => ({ kind: 'tags', rarity, heroId: 'orin', amount: 2, pity: false });
  it('colours the blip by the best thing in the scan and saves the big moment for Apex and recruits', () => {
    expect(bestOf([tags('rare'), { kind: 'manuals', amount: 10, pity: false }])).toBe('rare');
    expect(bestOf([tags('rare'), tags('epic')])).toBe('epic');
    expect(bestOf([tags('mythic')])).toBe('mythic');
    expect(bestOf([{ kind: 'hero', rarity: 'rare', heroId: 'orin', amount: 1, pity: false }])).toBe('recruit');
    // A recruit that turned into BioTags (already owned) is not a new hero.
    expect(bestOf([{ kind: 'hero', rarity: 'rare', heroId: 'orin', amount: 10, pity: false, converted: true }])).toBe('rare');
    expect(bigPull([tags('epic')])).toBe(false);
    expect(bigPull([tags('mythic')])).toBe(true);
  });
  it('stays short: under 2 s for one scan, under 3.5 s for ten', () => {
    expect(revealLength([tags('rare')])).toBeLessThan(2000);
    expect(revealLength(Array.from({ length: 10 }, () => tags('mythic')))).toBeLessThan(3500);
    expect(revealLength([tags('rare')])).toBeGreaterThan(REVEAL_SWEEP_MS);
  });
});

describe('Supply Card running total', () => {
  it('counts the up-front Crystals and each daily claim', () => {
    const s = newGame(T0);
    applyGrants(s, SKU_BY_ID.card_basic.grants);
    expect(A.cardCollected(s, 'basic')).toBe(A.CARD_UPFRONT.basic);
    expect(A.claimCard(s, 'basic').ok).toBe(true);
    s.now += DAY;
    expect(A.claimCard(s, 'basic').ok).toBe(true);
    expect(A.cardCollected(s, 'basic')).toBe(A.CARD_UPFRONT.basic + 2 * A.CARD_DAILY.basic);
  });
});

describe('login streak forgiveness', () => {
  it('keeps the streak over one missed day, once a week; two missed days reset it', () => {
    const s = newGame(T0);
    for (let d = 0; d < 3; d++) { expect(P.claimLogin(s)).not.toBeNull(); s.now += DAY; }
    expect(s.login.streak).toBe(3);
    s.now += DAY; // one day missed
    expect(P.loginGraceUsed(s)).toBe(true);
    P.claimLogin(s);
    expect(s.login.streak).toBe(4);
    s.now += 2 * DAY; // a second miss inside the week
    expect(P.loginGraceUsed(s)).toBe(false);
    P.claimLogin(s);
    expect(s.login.streak).toBe(1);
    s.now += 3 * DAY; // two days missed
    P.claimLogin(s);
    expect(s.login.streak).toBe(1);
  });
});

describe('coming up', () => {
  it('lists the next reasons to come back, soonest first, without alarms', () => {
    const s = newGame(T0);
    P.claimLogin(s);
    const list = comingUp(s);
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < list.length; i++) expect(list[i].at).toBeGreaterThanOrEqual(list[i - 1].at);
    expect(list.some((r) => r.tag === 'raid' || r.tag === 'surge')).toBe(false);
    expect(list.every((r) => r.at > s.now)).toBe(true);
  });
});

describe('cosmetics and the free Apex route', () => {
  it('the Tidecaller Pack is looks only', () => {
    const sku = SKU_BY_ID.cosmetic_tidecaller;
    expect(sku.grants.map((g) => g.type).sort()).toEqual(['frame', 'skin']);
    expect(DOME_SKINS.find((k) => k.id === 'glacier_tide')?.bonus).toBeUndefined();
    expect(BADGE_BY_ID.tidecaller).toBeTruthy();
    const s = newGame(T0);
    applyGrants(s, sku.grants);
    expect(s.skins.owned).toContain('glacier_tide');
    expect(s.badges?.owned).toContain('tidecaller');
  });
  it('free play reaches the Apex guarantee in about a month or less', () => {
    const count = (list: { type: string; amount?: number }[]) => list.filter((g) => g.type === 'goldKeys').reduce((a, g) => a + (g.amount ?? 0), 0);
    const perWeek = 7 * count(DAILY_MILESTONES.flatMap((m) => m.reward)) + count(LOGIN_REWARDS.flat());
    expect(perWeek).toBeGreaterThanOrEqual(7);
    expect(PITY.goldMythic / perWeek).toBeLessThanOrEqual(4.5);
  });
});

describe('retention and spend numbers', () => {
  it('a save records each day played once, as days since sign-up', () => {
    const s = newGame(T0);
    expect(noteActiveDay(s)).toBe(0);
    expect(noteActiveDay(s)).toBeNull();
    s.now += DAY;
    expect(noteActiveDay(s)).toBe(1);
    expect(s.activeDays).toEqual([0, 1]);
  });
  it('summarises only cohorts old enough to know', () => {
    const today = 1000;
    const old = emptyCohort(), fresh = emptyCohort();
    for (let i = 0; i < 10; i++) bumpVisit(old, 0);
    for (let i = 0; i < 4; i++) bumpVisit(old, 1);
    for (let i = 0; i < 2; i++) bumpVisit(old, 7);
    for (let i = 0; i < 10; i++) bumpVisit(fresh, 0);
    bumpPurchase(old, 0.99, true); bumpPurchase(old, 4.99, false); bumpPurchase(fresh, 0.99, true);
    const m = summarize({ [today - 10]: old, [today]: fresh }, today);
    expect(m.players).toBe(20);
    expect(m.d1).toBe(40);   // only the old cohort has had a next day
    expect(m.d7).toBe(20);
    expect(m.d30).toBeNull();
    expect(m.conversion).toBe(10);
    expect(m.revenue).toBeCloseTo(6.97, 2);
    expect(m.arppu).toBeCloseTo(3.49, 1);
    expect(summarize({}, today).d1).toBeNull();
  });
});
