import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { joinCovenant } from '../src/core/covenant';
import { COVENANTS } from '../src/data/covenant';
import * as Lp from '../src/core/loops';
import { loops } from '../src/core/loopstate';
import { SKU_BY_ID } from '../src/monetization/catalog';
import { claimFree, purchaseBlock, purchaseSoft, deliverPaid, planPaid } from '../src/monetization/store';
import { maybeTrigger } from '../src/monetization/offers';
import { STORE_PRODUCT_IDS } from '../src/monetization/storeids';
import { plotYield } from '../src/core/economy';

const HOUR = 3_600_000, DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 6, 9);
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a } as never);
function game(t = T0): GameState {
  const s = newGame(t); advance(s, t);
  s.tutorial = { ...s.tutorial, done: true };
  s.plots.o1 = { building: 'kelpfarm', level: 6 };
  advance(s, t);
  return s;
}

describe('Harvest Caches', () => {
  it('a producer fills a bonus cache; the bubble shows after 15 minutes and a tap empties it into the stores', () => {
    const s = game();
    loops(s).harvest.o1 = s.now;
    advance(s, s.now + 10 * 60_000);
    expect(Lp.harvestCache(s, 'o1')!.ready).toBe(false);
    advance(s, s.now + 2 * HOUR);
    const c = Lp.harvestCache(s, 'o1')!;
    expect(c.ready).toBe(true); expect(c.amount).toBeGreaterThan(0);
    const before = s.resources[c.resource];
    const r = run(s, 'harvest', 'o1');
    expect(r.ok).toBe(true); expect(r.gained).toBe(c.amount);
    expect(s.resources[c.resource]).toBeGreaterThanOrEqual(before + c.amount);
    expect(Lp.harvestCache(s, 'o1')!.ready).toBe(false);
    expect(run(s, 'harvest', 'o1').ok).toBe(false);
  });
  it('the cache stops growing at 4 hours', () => {
    const s = game(); loops(s).harvest.o1 = s.now;
    advance(s, s.now + 10 * HOUR);
    const c = Lp.harvestCache(s, 'o1')!, y = plotYield(s, 'o1')!;
    expect(c.full).toBe(true);
    expect(c.amount).toBe(Math.floor(y.perHour * Lp.HARVEST_PCT * Lp.HARVEST_CAP_H));
  });
});

describe('Supply Chain', () => {
  it('each step opens the next: the free chest is locked until step 1 is bought', () => {
    const s = game();
    expect(purchaseBlock(s, SKU_BY_ID.chain_2)).toBe('locked');
    expect(purchaseSoft(s, 'chain_2').ok).toBe(false);
    const plan = planPaid(s, 'chain_1'); if ('fail' in plan) throw new Error(plan.fail);
    expect(deliverPaid(s, plan, 'r-chain-1', 'mock').ok).toBe(true);
    expect(purchaseBlock(s, SKU_BY_ID.chain_2)).toBe(null);
    expect(run(s, 'buy', 'chain_2').ok).toBe(true);
    expect(purchaseBlock(s, SKU_BY_ID.chain_3)).toBe(null);
    expect(purchaseBlock(s, SKU_BY_ID.chain_4)).toBe('locked');
    expect(loops(s).roulette.chips).toBe(3);
  });
  it('the owner\'s Free Shop Packs follow the same order', () => {
    const s = game();
    expect(claimFree(s, 'chain_3').ok).toBe(false);
    expect(claimFree(s, 'chain_1').ok).toBe(true);
    expect(claimFree(s, 'chain_2').ok).toBe(true);
    expect(claimFree(s, 'chain_3').ok).toBe(true);
  });
  it('no paid step holds a random draw', () => {
    for (const id of ['chain_1', 'chain_3', 'chain_5']) expect(SKU_BY_ID[id].grants.some((g) => g.type === 'tagDraw')).toBe(false);
  });
});

describe('First Purchase', () => {
  it('the $0.99 pack carries an Apex hero, a permanent Builder Drone and Hydro-Accelerators', () => {
    const g = SKU_BY_ID.first_topup.grants;
    expect(SKU_BY_ID.first_topup.price).toEqual({ kind: 'real', usd: 0.99 });
    expect(g.some((x) => x.type === 'heroUnlock')).toBe(true);
    expect(g.some((x) => x.type === 'builderDrone' && x.days === 'permanent')).toBe(true);
    expect(g.some((x) => x.type === 'acceleratorMinutes')).toBe(true);
  });
});

describe('Abyssal Roulette', () => {
  it('one free spin a day; paid spins use chips first or Crystals', () => {
    const s = game();
    const r = run(s, 'spin', 1, 'free');
    expect(r.ok).toBe(true); expect(r.picks).toHaveLength(1);
    expect(run(s, 'spin', 1, 'free').ok).toBe(false);
    s.crystals = 0; expect(run(s, 'spin', 1, 'crystals').ok).toBe(false);
    s.crystals = Lp.SPIN10_CRYSTALS; expect(run(s, 'spin', 10, 'crystals').ok).toBe(true); expect(s.crystals).toBe(0);
    loops(s).roulette.chips = 1; expect(run(s, 'spin', 1, 'chips').ok).toBe(true); expect(loops(s).roulette.chips).toBe(0);
    expect(run(s, 'spin', 3, 'crystals').ok).toBe(false);
    advance(s, s.now + DAY); expect(Lp.freeSpinReady(s)).toBe(true);
  });
  it('milestone chests pay the featured hero\'s BioTags at 10 spins, once', () => {
    const s = game(); s.crystals = 99999;
    run(s, 'spin', 10, 'crystals');
    const hero = Lp.featuredHero(s.now).id, before = s.heroes[hero]?.signatures ?? 0;
    expect(run(s, 'rmile', 0).ok).toBe(true);
    expect(s.heroes[hero].signatures).toBe(before + 10);
    expect(run(s, 'rmile', 0).ok).toBe(false);
    expect(run(s, 'rmile', 1).ok).toBe(false);
  });
  it('the odds add up to 100 and the jackpot is the rarest wedge', () => {
    expect(Lp.WEDGES.reduce((a, w) => a + w.weight, 0)).toBe(100);
    const j = Lp.WEDGES.find((w) => w.jackpot)!;
    expect(Math.min(...Lp.WEDGES.map((w) => w.weight))).toBe(j.weight);
  });
});

describe('Auto-Dredge Pass', () => {
  it('idle fleets keep dredging while you are away; the haul waits to be claimed', () => {
    const s = game();
    const plan = planPaid(s, 'auto_pass'); if ('fail' in plan) throw new Error(plan.fail);
    deliverPaid(s, plan, 'r-auto', 'mock');
    expect(Lp.autoActive(s)).toBe(true);
    advance(s, s.now + 5 * HOUR);
    run(s, 'automode', 'dredge');
    const h = loops(s).haul!;
    expect(h).toBeTruthy(); expect(h.mode).toBe('dredge');
    const ore = s.resources.obsidian;
    expect(run(s, 'autohaul').ok).toBe(true);
    expect(s.resources.obsidian).toBeGreaterThan(ore);
    expect(loops(s).haul).toBe(null);
  });
  it('without the pass, an absence brings nothing extra', () => {
    const s = game(); advance(s, s.now + 5 * HOUR); run(s, 'automode', 'hunt');
    expect(loops(s).haul).toBe(null);
  });
});

describe('Covenant Pack Gift Chests', () => {
  it('a $4.99+ pack drops a chest for the buyer; CLAIM ALL opens every chest', () => {
    const s = game(); joinCovenant(s, COVENANTS[0].id); advance(s, s.now);
    const plan = planPaid(s, 'card_basic'); if ('fail' in plan) throw new Error(plan.fail);
    deliverPaid(s, plan, 'r-card', 'mock');
    Lp.receivePackGift(s, 'Commander Mako', 'Abyssal Sovereign Pack', 49.99);
    Lp.receivePackGift(s, 'Small Spender', 'Pouch of Crystals', 0.99);
    expect(Lp.packGifts(s)).toHaveLength(2);
    const cry = s.crystals;
    expect(run(s, 'packgift', 'all').ok).toBe(true);
    expect(s.crystals).toBe(cry + 20 + 120);
    expect(Lp.packGifts(s)).toHaveLength(0);
  });
  it('unclaimed chests expire after three days', () => {
    const s = game(); Lp.receivePackGift(s, 'A', 'B', 9.99);
    advance(s, s.now + 3 * DAY + HOUR); expect(Lp.packGifts(s)).toHaveLength(0);
  });
});

describe('Friction → relief offers', () => {
  it('a lost Depths push offers a 2-hour $2.99 Squad Boost Pack, with its own store product', () => {
    const s = game(); s.createdAt = s.now - DAY;
    const o = maybeTrigger(s, 'depths_lost', {})!;
    expect(o.usd).toBe(2.99); expect(o.title).toBe('Squad Boost Pack');
    expect(o.expiresAt - o.createdAt).toBe(2 * HOUR);
    expect(STORE_PRODUCT_IDS).toContain('ad_offer_2_99');
  });
  it('a new Apex hero offers BioTags for that very hero; Magma Core Lv 15 offers the bigger Milestone pack', () => {
    const s = game(); s.createdAt = s.now - DAY;
    const a = maybeTrigger(s, 'hero_apex', { heroId: 'caspian' })!;
    expect(a.grants.some((g) => g.type === 'bioSignatures' && g.heroId === 'caspian')).toBe(true);
    advance(s, s.now + 3 * HOUR); // the pop-up cooldown between offers
    const m = maybeTrigger(s, 'core_milestone', { level: 15 })!;
    expect(m.usd).toBe(9.99); expect(m.title).toBe('Dominion Milestone Pack');
    expect(STORE_PRODUCT_IDS).toContain('ad_offer_9_99');
  });
});
