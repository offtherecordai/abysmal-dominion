import { describe, expect, it } from 'vitest';
import { newGame, PERMANENT, HOUR } from '../src/core/state';
import { StoreService } from '../src/monetization/store';
import { MockPaymentProvider } from '../src/monetization/payments';
import { builderSlots, claimCard, startBuild } from '../src/core/actions';
import { PRESTIGE_TIERS, prestigeLevel, prestigePerks } from '../src/monetization/prestige';
import { PRICE_LADDER, QUIET_TRIGGERS, maybeTrigger, ladderIndex } from '../src/monetization/offers';
import { valuePct } from '../src/monetization/valuation';
import { SKU_BY_ID } from '../src/monetization/catalog';
import { PASS_TRACK } from '../src/monetization/seasonPass';
import { advance } from '../src/core/tick';

const T0 = 1_700_000_000_000;

describe('builder drone & Prestige', () => {
  it('permanent Builder Drone adds a slot, grants Prestige points and is one-time', async () => {
    const s = newGame(T0), shop = new StoreService();
    expect(SKU_BY_ID.builder_drone.price).toMatchObject({ usd: 4.99 });
    expect((await shop.purchase(s, 'builder_drone')).ok).toBe(true);
    expect(s.builderDroneUntil).toBe(PERMANENT);
    expect(builderSlots(s)).toBe(2);
    expect(s.prestigePoints).toBeGreaterThanOrEqual(499);
    expect(await shop.purchase(s, 'builder_drone')).toMatchObject({ ok: false, reason: 'limit_reached' });
  });
  it('Prestige has 12 tiers with monotonic perks, extra marches and auto-gather', () => {
    expect(PRESTIGE_TIERS.at(-1)!.level).toBe(12);
    for (let i = 1; i < PRESTIGE_TIERS.length; i++) {
      expect(PRESTIGE_TIERS[i].pointsRequired).toBeGreaterThan(PRESTIGE_TIERS[i - 1].pointsRequired);
      expect(PRESTIGE_TIERS[i].buildSpeedPct).toBeGreaterThanOrEqual(PRESTIGE_TIERS[i - 1].buildSpeedPct);
    }
    expect(PRESTIGE_TIERS[12].extraMarches).toBeGreaterThan(0);
    expect(PRESTIGE_TIERS[5].autoGatherPerHour).toBeGreaterThan(0);
    const s = newGame(T0); s.prestigePoints = PRESTIGE_TIERS[5].pointsRequired;
    expect(prestigeLevel(s.prestigePoints)).toBe(5);
    expect(prestigePerks(s).autoGatherPerHour).toBeGreaterThan(0);
  });
  it('declined payments grant nothing', async () => {
    const s = newGame(T0), shop = new StoreService(new MockPaymentProvider('decline'));
    const crystals = s.crystals;
    expect((await shop.purchase(s, 'crystals_small')).ok).toBe(false);
    expect(s.crystals).toBe(crystals);
    expect(s.prestigePoints).toBe(0);
  });
});

describe('headline packs', () => {
  it('$0.99 First Top-Up requires the tutorial, then grants a Mythic hero + weapon', async () => {
    const s = newGame(T0), shop = new StoreService();
    expect(SKU_BY_ID.first_topup.price).toMatchObject({ usd: 0.99 });
    expect(await shop.purchase(s, 'first_topup')).toMatchObject({ ok: false, reason: 'locked' });
    s.tutorial.done = true;
    expect((await shop.purchase(s, 'first_topup')).ok).toBe(true);
    expect(s.heroes.korrath?.stars).toBeGreaterThan(0);
    expect(s.heroes.korrath?.gear.harpoon).toEqual({ level: 75, stars: 1 });
  });
  it('monthly supply cards pay out once per day', async () => {
    const s = newGame(T0), shop = new StoreService();
    expect(SKU_BY_ID.card_basic.price).toMatchObject({ usd: 4.99 });
    expect(SKU_BY_ID.card_elite.price).toMatchObject({ usd: 9.99 });
    await shop.purchase(s, 'card_elite');
    const g = s.crystals;
    expect(claimCard(s, 'elite').ok).toBe(true);
    expect(s.crystals).toBeGreaterThan(g);
    expect(claimCard(s, 'elite').ok).toBe(false);
    advance(s, s.now + 24 * HOUR);
    expect(claimCard(s, 'elite').ok).toBe(true);
  });
  it('$19.99 Season Relic Pass contains exclusive Magma Core/Dome skins', () => {
    expect(SKU_BY_ID.relic_pass.price).toMatchObject({ usd: 19.99 });
    const skins = PASS_TRACK.flatMap((p) => p.premium).filter((g) => g.type === 'skin');
    expect(skins.length).toBeGreaterThanOrEqual(2);
  });
});

describe('context-triggered offers', () => {
  it('price ladder is $0.99 → $4.99 → $19.99 → $49.99 → $99.99', () => {
    expect([...PRICE_LADDER]).toEqual([0.99, 4.99, 19.99, 49.99, 99.99]);
  });
  it('a resource shortfall makes a $0.99 offer for non-payers, valued at 600%+, that waits on the Offer chip', () => {
    const s = newGame(T0);
    s.tutorial.done = true; s.createdAt = T0 - HOUR;
    for (const r of ['obsidian', 'ventgas', 'rations', 'orichalcum'] as const) s.resources[r] = 0;
    startBuild(s, 'p_magmacore');
    const o = s.offers.find((x) => x.trigger === 'resource_shortfall')!;
    expect(o.usd).toBe(0.99);
    expect(o.valuePct).toBeGreaterThanOrEqual(600);
    expect(s.popups.queue).not.toContain(o.id);
  });
  it('only happy moments pop a sale: a closed chapter and a fallen Leviathan do, setbacks never', () => {
    for (const trig of QUIET_TRIGGERS) {
      const s = newGame(T0); s.tutorial.done = true; s.createdAt = T0 - HOUR;
      maybeTrigger(s, trig, { seconds: 4 * HOUR / 1000, short: { orichalcum: 100 } });
      expect(s.popups.queue.length, trig).toBe(0);
    }
    for (const trig of ['chapter_done', 'leviathan_down'] as const) {
      const s = newGame(T0); s.tutorial.done = true; s.createdAt = T0 - HOUR;
      const o = maybeTrigger(s, trig, {})!;
      expect(o.usd).toBe(0.99);
      expect(o.valuePct).toBeGreaterThanOrEqual(600);
      expect(s.popups.queue).toContain(o.id);
    }
  });
  it('spenders are offered the next rung up', async () => {
    const s = newGame(T0), shop = new StoreService();
    await shop.purchase(s, 'card_basic');
    expect(PRICE_LADDER[ladderIndex(s, 'battle_lost', {})]).toBe(19.99);
  });
  it('pop-ups respect the cooldown and daily cap', () => {
    const s = newGame(T0);
    s.tutorial.done = true; s.createdAt = T0 - HOUR;
    expect(maybeTrigger(s, 'leviathan_down', {})).not.toBeNull();
    expect(maybeTrigger(s, 'chapter_done', {})).toBeNull();
    for (let i = 0; i < 10; i++) { s.now += 3 * HOUR; maybeTrigger(s, (['leviathan_down', 'chapter_done', 'long_timer'] as const)[i % 3], { seconds: 4 * HOUR / 1000 }); }
    expect(s.popups.count).toBeLessThanOrEqual(s.compliance.popupDailyCap);
  });
  it('a new commander’s first 20 minutes never pop a sale: the offer waits on the Offer chip', () => {
    const s = newGame(T0);
    s.tutorial.done = true;
    for (const r of ['obsidian', 'ventgas', 'rations', 'orichalcum'] as const) s.resources[r] = 0;
    startBuild(s, 'p_magmacore');
    const o = s.offers.find((x) => x.trigger === 'resource_shortfall')!;
    expect(o).toBeTruthy();
    expect(s.popups.queue).not.toContain(o.id);
    expect(s.popups.count).toBe(0);
    s.now = T0 + 21 * 60_000;
    s.offerLog = {};
    maybeTrigger(s, 'leviathan_down', {});
    expect(s.popups.queue.length).toBe(1);
  });
  it('a lost battle never pops a sale: the offer only stocks the Offer chip', () => {
    const s = newGame(T0);
    s.tutorial.done = true; s.createdAt = T0 - HOUR;
    const o = maybeTrigger(s, 'battle_lost', {});
    expect(o).not.toBeNull();
    expect(s.popups.queue).not.toContain(o!.id);
    expect(s.popups.count).toBe(0);
  });
  it('value% is computed from contents, not marketing copy', () => {
    expect(valuePct([{ type: 'crystals', amount: 100 }], 0.99)).toBeLessThan(200);
    expect(valuePct([{ type: 'crystals', amount: 600 }], 0.99)).toBeGreaterThanOrEqual(600);
  });
  it('paid random items are blocked where restricted', async () => {
    const s = newGame(T0), shop = new StoreService();
    s.compliance.region = 'BE';
    const sku = Object.values(SKU_BY_ID).find((x) => x.random && x.price.kind === 'real')!;
    expect(await shop.purchase(s, sku.sku)).toMatchObject({ ok: false, reason: 'region_restricted' });
  });
});

describe('value badge cap', () => {
  it('never displays more than 1000%', async () => {
    const { valuePct: vp, VALUE_PCT_DISPLAY_CAP } = await import('../src/monetization/valuation');
    expect(vp([{ type: 'heroUnlock', heroId: 'korrath' }], 0.99)).toBe(VALUE_PCT_DISPLAY_CAP);
  });
});
