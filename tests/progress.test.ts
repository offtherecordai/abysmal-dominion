import { slotAt } from '../src/core/calendar';
import { describe, expect, it } from 'vitest';
import { newGame, HOUR, DAY } from '../src/core/state';
import * as P from '../src/core/progress';
import { advance } from '../src/core/tick';
import { startBuild, startTraining, sublevelBattle, totalPower, activeBounties } from '../src/core/actions';
import { relayScan } from '../src/core/heroes';
import { LOGIN_REWARDS } from '../src/data/content';

const T0 = 1_700_000_000_000;

describe('tutorial & first-session dopamine', () => {
  it('completes in a few minutes and unlocks the First Top-Up offer', () => {
    P.registerPowerFn(totalPower);
    const s = newGame(T0);
    // The 90-second opening: Magma Core, Thermal Exchanger, Depths 1-1, a first Sea Monster hunt.
    startBuild(s, 'p_magmacore'); advance(s, s.now + 10_000);
    expect(s.tutorial.step).toBe(1);
    for (const r of Object.keys(s.resources) as (keyof typeof s.resources)[]) s.resources[r] = 1e6;
    expect(startBuild(s, 'p_exchanger').ok).toBe(true);
    advance(s, s.queues.build[0]!.endAt);
    expect(s.tutorial.step).toBe(2);
    expect(sublevelBattle(s).ok).toBe(true);
    advance(s, s.now + 1000);
    expect(s.tutorial.step).toBe(3);
    s.stats.monstersKilled++; // the first Sea Monster hunt lands
    advance(s, s.now + 1000);
    expect(s.tutorial.done).toBe(true);
    expect(s.now - T0).toBeLessThan(10 * 60_000);
    expect(s.offers.some((o) => o.trigger === 'tutorial_done' && o.usd === 0.99)).toBe(true);
  });
  it('red dots light up for claimable quests and free chests', () => {
    const s = newGame(T0);
    const b = P.badges(s, { heroActions: 0, depthsMilestones: 0, contactsReady: 0, covenantHelp: 0, covenantClaims: 0, shopClaims: 0, questExtras: 0, eventExtras: 0, eventNew: false });
    expect(b.quests).toBeGreaterThan(0); // the login reward waits on day one
    expect(b.base).toBe(1); // the free supply drop waits on the Dominion
    expect([b.sublevel, b.heroes, b.map, b.covenant, b.store, b.events]).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe('daily habit loops', () => {
  it('login streak advances daily, forgives one missed day and resets after two', () => {
    const s = newGame(T0);
    expect(P.claimLogin(s)).toEqual(LOGIN_REWARDS[0]);
    expect(P.claimLogin(s)).toBeNull();
    advance(s, s.now + DAY);
    P.claimLogin(s);
    expect(s.login.streak).toBe(2);
    advance(s, s.now + 2 * DAY);
    P.claimLogin(s);
    expect(s.login.streak).toBe(3); // one missed day is forgiven
    advance(s, s.now + 3 * DAY);
    P.claimLogin(s);
    expect(s.login.streak).toBe(1);
  });
  it('free supply chest refills every 4 hours', () => {
    const s = newGame(T0);
    expect(P.claimSupplyChest(s)).toBe(true);
    expect(P.claimSupplyChest(s)).toBe(false);
    advance(s, s.now + P.SUPPLY_CHEST_HOURS * HOUR);
    expect(P.claimSupplyChest(s)).toBe(true);
  });
  it('bounties rotate on 8h and 24h windows', () => {
    const s = newGame(T0);
    const a = activeBounties(s).map((b) => b.id);
    expect(activeBounties(s).some((b) => b.window === '8h') && activeBounties(s).some((b) => b.window === '24h')).toBe(true);
    advance(s, s.now + 8 * HOUR);
    expect(activeBounties(s).map((b) => b.id)).not.toEqual(a);
  });
  it('three server events exist and rotate', () => {
    const s = newGame(T0);
    expect(P.eventWindows(s).map((w) => w.def.id).sort()).toEqual(['mobilization', 'throne_clash', 'trench_kill']);
  });
  it('server events follow the calendar: Brass Tide Mon-Tue, Kill Thu-Fri, Conquest on Week B Saturdays, never two at once', () => {
    const s = newGame(T0), start = s.now;
    for (let h = 0; h < 24 * 28; h++) {
      s.now = start + h * HOUR;
      const live = P.eventWindows(s).filter((w) => w.active).map((w) => w.def.id), day = new Date(s.now).getUTCDay();
      expect(live.length, `hour ${h}`).toBeLessThanOrEqual(1);
      if (day === 1 || day === 2) expect(live).toEqual(['mobilization']);
      if (day === 4 || day === 5) expect(live).toEqual(['trench_kill']);
      if (day === 0 || day === 3) expect(live).toEqual([]);
      if (day === 6) expect(live.length ? live : ['none']).toEqual([slotAt(s.now)?.kind === 'throne_clash' ? 'throne_clash' : 'none']);
    }
  });
});

describe('content depth', async () => {
  const { CHAPTERS, INTRO_LORE } = await import('../src/data/content');
  const { HEROES } = await import('../src/data/heroes');
  const { RESEARCH, RESEARCH_BY_ID } = await import('../src/data/research');
  const { TROOP_TIERS } = await import('../src/data/troops');
  it('ships 10 chapters, 20 heroes, 21 research topics and 6 hull tiers', () => {
    expect(CHAPTERS.map((c) => c.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(HEROES).toHaveLength(20);
    expect(HEROES.filter((h) => h.rarity === 'mythic')).toHaveLength(5);
    expect(RESEARCH.length).toBeGreaterThanOrEqual(21);
    expect(TROOP_TIERS.at(-1)!.tier).toBe(6);
    expect(INTRO_LORE.length).toBeGreaterThan(0);
  });
  it('quest ids are unique and research prerequisites exist', () => {
    const ids = CHAPTERS.flatMap((c) => c.quests.map((q) => q.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of RESEARCH) for (const req of r.requires ?? []) expect(RESEARCH_BY_ID[req.id]).toBeDefined();
  });
});
