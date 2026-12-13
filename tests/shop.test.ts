import { describe, expect, it } from 'vitest';
import { accelStacks, packItem, packItems } from '../src/core/backpack';
import { runCommand } from '../src/core/commands';
import { claimGift, covGifts } from '../src/core/covgifts';
import { STOCK_REFRESHES_PER_DAY, STOCK_REFRESH_COST, STOCK_SLOTS, stockShelf } from '../src/core/dailystock';
import { CELL_CHARGE } from '../src/core/economy';
import { DAY, newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { COVENANTS } from '../src/data/covenant';
import { StoreService } from '../src/monetization/store';
import { backpackView, packMax, packModal, packQueues } from '../src/ui/backpack';
import { DOCK_ROW, DOCK_TABS, shopRoute } from '../src/ui/common';
import { bottomDock } from '../src/ui/hud';
import { covenantView, sublevelView } from '../src/ui/screens';
import { newExpUi } from '../src/ui/sublevel';
import { storeView } from '../src/ui/storeview';
import type { UiState } from '../src/ui/types';

const T0 = Date.UTC(2026, 0, 1);
const game = () => { const s = newGame(T0); advance(s, s.now); s.tutorial.done = true; return s; };
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
const ui = (over: Partial<UiState> = {}) => ({ tab: 'store', net: null, forms: { covName: '', covTag: '', rename: '', domeName: '' }, board: 'power', covTab: 'territory', covDoctrine: 'torpedo', rallyJoin: null, ...over }) as unknown as UiState;

describe('Quartermaster daily stock', () => {
  it('draws nine different lots a day, the same every time it is read', () => {
    const s = game(), a = stockShelf(s), b = stockShelf(s);
    expect(a.lots).toHaveLength(STOCK_SLOTS);
    expect(new Set(a.lots.map((l) => l.id)).size).toBe(STOCK_SLOTS);
    expect(b.lots.map((l) => l.id)).toEqual(a.lots.map((l) => l.id));
  });

  it('never marks a price up: a markdown is a real saving off the list price', () => {
    const s = game();
    for (let d = 0; d < 40; d++) {
      s.now = T0 + d * DAY;
      for (const l of stockShelf(s).lots) {
        expect(l.price).toBeLessThanOrEqual(l.was);
        if (l.off === 0) expect(l.price).toBe(l.was);
        else expect(l.price).toBeLessThan(l.was);
        expect([0, 10, 20, 50]).toContain(l.off);
        expect(l.price).toBeGreaterThan(0);
      }
    }
  });

  it('sells each lot once: pays the price, grants the item, then reads Sold out', () => {
    const s = game(); s.crystals = 5000;
    const slot = stockShelf(s).lots.findIndex((l) => l.pay === 'crystals'), lot = stockShelf(s).lots[slot];
    const before = s.crystals;
    expect(run(s, 'stockbuy', slot).ok).toBe(true);
    expect(s.crystals).toBe(before - lot.price);
    expect(stockShelf(s).lots[slot].sold).toBe(true);
    expect(run(s, 'stockbuy', slot).ok).toBe(false);
    expect(s.crystals).toBe(before - lot.price);
  });

  it('refuses a lot the commander cannot pay for and takes nothing', () => {
    const s = game(); s.crystals = 0; s.resources = { obsidian: 0, ventgas: 0, rations: 0, orichalcum: 0, isotope: 0 };
    for (let i = 0; i < STOCK_SLOTS; i++) expect(run(s, 'stockbuy', i).ok).toBe(false);
    expect(s.crystals).toBe(0); expect(stockShelf(s).lots.some((l) => l.sold)).toBe(false);
  });

  it('refreshes free once a day, then for Crystals, up to the daily limit', () => {
    const s = game(); s.crystals = 1000;
    const first = stockShelf(s).lots.map((l) => l.id).join();
    expect(stockShelf(s).freeRefresh).toBe(true);
    expect(run(s, 'stockrefresh').ok).toBe(true); expect(s.crystals).toBe(1000);
    expect(stockShelf(s).lots.map((l) => l.id).join()).not.toBe(first);
    expect(stockShelf(s).freeRefresh).toBe(false);
    for (let i = 1; i < STOCK_REFRESHES_PER_DAY; i++) expect(run(s, 'stockrefresh').ok).toBe(true);
    expect(s.crystals).toBe(1000 - (STOCK_REFRESHES_PER_DAY - 1) * STOCK_REFRESH_COST);
    expect(run(s, 'stockrefresh').ok).toBe(false);
    s.now += DAY;
    expect(stockShelf(s).freeRefresh).toBe(true); expect(stockShelf(s).lots.some((l) => l.sold)).toBe(false);
  });

  it('a paid refresh needs the Crystals', () => {
    const s = game(); s.crystals = STOCK_REFRESH_COST - 1;
    expect(run(s, 'stockrefresh').ok).toBe(true);
    expect(run(s, 'stockrefresh').ok).toBe(false); expect(s.crystals).toBe(STOCK_REFRESH_COST - 1);
  });
});

describe('Shop screen', () => {
  it('draws all seven shops, each with the strip of shops along the bottom', () => {
    const s = game(), shop = new StoreService();
    for (const t of ['stock', 'exchange', 'crucible', 'covenant', 'depths', 'skins', 'crystals'] as const) {
      const html = storeView(s, ui({ shopTab: t }), shop);
      expect(html, t).toContain('shop-tabs'); expect(html, t).not.toContain('undefined'); expect(html, t).not.toContain('NaN');
      for (const name of ['Quartermaster', 'Exchange', 'Crucible Shop', 'Covenant Shop', 'Depths Shop', 'Skins', 'Crystal Packs']) expect(html).toContain(`>${name}</button>`);
    }
    const stock = storeView(s, ui({ shopTab: 'stock' }), shop);
    expect(stock.match(/class="sc[ "]/g)).toHaveLength(STOCK_SLOTS);
    expect(stock).toContain('FREE REFRESH'); expect(stock).toContain('Limit: 1');
  });

  it('sends the old store links to the right shop', () => {
    expect(shopRoute('skins')).toEqual({ tab: 'skins' });
    expect(shopRoute('crystals')).toEqual({ tab: 'crystals' });
    expect(shopRoute('veils')).toEqual({ tab: 'exchange', ex: 'veil' });
    expect(shopRoute('pass')).toEqual({ tab: 'exchange', ex: 'pass' });
    expect(shopRoute('monthly')).toEqual({ tab: 'exchange', ex: 'cards' });
    expect(shopRoute('prestige')).toEqual({ tab: 'exchange', ex: 'prestige' });
    for (const c of ['heroes', 'batteries', 'builder', 'featured']) expect(shopRoute(c)).toEqual({ tab: 'exchange', ex: 'packs' });
  });
});

describe('bottom dock', () => {
  const dock = (s: GameState, u: UiState) => bottomDock(s, u, {});
  it('has six tabs and one place button at the far right', () => {
    const s = game(), html = dock(s, ui({ tab: 'base' }));
    expect(DOCK_ROW).toEqual(['heroes', 'sublevel', 'quests', 'covenant', 'events', 'store']);
    expect(html.match(/<button /g)).toHaveLength(7);
    expect(html.indexOf('dock-place')).toBeGreaterThan(html.indexOf('data-v="store"'));
    for (const t of [...DOCK_ROW, 'base', 'map'] as const) expect(DOCK_TABS).toContain(t);
  });
  it('the place button swaps Dominion and Trench, and returns to the last place from a tab', () => {
    const s = game();
    expect(dock(s, ui({ tab: 'base' }))).toContain('dock-place to-map');
    expect(dock(s, ui({ tab: 'map' }))).toContain('dock-place to-base');
    expect(dock(s, ui({ tab: 'heroes', place: 'map' }))).toContain('dock-place to-map');
    expect(dock(s, ui({ tab: 'heroes' }))).toContain('dock-place to-base');
  });
});

describe('Backpack', () => {
  it('shows the accelerator pool as the fewest pieces that add up to it', () => {
    expect(accelStacks(0)).toEqual([]);
    expect(accelStacks(30)).toEqual([{ unit: 15, count: 2 }]);
    expect(accelStacks(795)).toEqual([{ unit: 480, count: 1 }, { unit: 180, count: 1 }, { unit: 60, count: 2 }, { unit: 15, count: 1 }]);
    for (const m of [1, 7, 59, 61, 1441, 5000]) expect(accelStacks(m).reduce((a, x) => a + x.unit * x.count, 0)).toBe(m);
  });

  it('sorts what the commander carries into five folders and hides what they have none of', () => {
    const s = game(); s.batteryCells = 3; s.batteryPacks = 0; s.goldKeys = 0; s.silverKeys = 2; s.acceleratorMinutes = 75;
    const p = packItems(s);
    expect(p.resources.map((x) => x.id)).toEqual(['res:obsidian', 'res:ventgas', 'res:rations', 'res:orichalcum', 'res:isotope', 'crystals']);
    expect(p.accel.map((x) => [x.unit, x.count])).toEqual([['1h', 1], ['15m', 1]]);
    expect(p.boosts.find((x) => x.id === 'cell')?.count).toBe(3); expect(p.boosts.some((x) => x.id === 'pack')).toBe(false);
    expect(p.other.some((x) => x.id === 'key:silver')).toBe(true); expect(p.other.some((x) => x.id === 'key:gold')).toBe(false);
    for (const t of ['resources', 'accel', 'boosts', 'gear', 'other'] as const) {
      const html = backpackView(s, ui({ tab: 'backpack', packTab: t }));
      expect(html, t).not.toContain('undefined'); expect(html).toContain('>Accelerators<');
    }
  });

  it('uses several batteries in one go and stops at what is held', () => {
    const s = game(); s.batteryCells = 4; const c0 = s.charge;
    expect(run(s, 'usebattery', 'cell', 3).ok).toBe(true);
    expect(s.batteryCells).toBe(1); expect(s.charge).toBe(c0 + 3 * CELL_CHARGE);
    expect(run(s, 'usebattery', 'cell', 5).ok).toBe(true);
    expect(s.batteryCells).toBe(0); expect(s.charge).toBe(c0 + 4 * CELL_CHARGE);
    expect(run(s, 'usebattery', 'cell').ok).toBe(false);
  });

  it('offers no more accelerators than the timer can take', () => {
    const s = game(); s.acceleratorMinutes = 600; s.resources.obsidian = 1e6; s.resources.ventgas = 1e6; s.resources.rations = 1e6;
    expect(packQueues(s)).toHaveLength(0);
    const it15 = () => packItem(s, 'acc:15');
    expect(packModal(s, 'acc:60', 1)).toContain('No timer is running');
    expect(run(s, 'build', 'p_magmacore').ok).toBe(true);
    const q = packQueues(s)[0].q;
    q.endAt = s.now + 40 * 60000;
    s.acceleratorMinutes = 600 + 45;
    expect(packMax(s, it15()!, q.id)).toBe(Math.min(it15()!.count, 3));
    expect(packModal(s, 'acc:15', 1, q.id)).toContain('data-act="packuse"');
  });
});

describe('Covenant tabs and gifts', () => {
  it('sailing alone: Create, Join and Invites, with Invite and Apply under Invites', () => {
    const s = game();
    const join = covenantView(s, ui({ tab: 'covenant' }));
    for (const t of ['Create', 'Join', 'Invites']) expect(join).toContain(`>${t}</button>`);
    expect(join).toContain('data-act="covjoin"');
    expect(covenantView(s, ui({ covSolo: 'create' }))).toContain('data-act="covfound"');
    const inv = covenantView(s, ui({ covSolo: 'invites' }));
    expect(inv).toContain('>Invite</button>'); expect(inv).toContain('>Apply</button>'); expect(inv).toContain('ACCEPT');
  });

  it('in a Covenant: My Covenant, Chat, War / Crucible and Gifts; the first gift is ready at once', () => {
    const s = game();
    expect(covGifts(s)).toEqual([]);
    expect(run(s, 'covjoin', COVENANTS[0].id).ok).toBe(true);
    // The Covenant screen opens on its chat: Universe, Covenant and Private channels (never "World").
    const mine = covenantView(s, ui({ tab: 'covenant' }));
    for (const t of ['My Covenant', 'Chat', 'War / Crucible', 'Gifts']) expect(mine).toContain(`>${t}`);
    expect(mine).toContain('data-act="chatsend"');
    for (const ch of ['UNIVERSE', 'COVENANT', 'PRIVATE']) expect(mine).toContain(`>${ch}</button>`);
    expect(mine).not.toContain('WORLD');
    expect(mine).not.toContain('>Rankings<');
    // My Covenant: the full name in the header, the members grouped by tier title, never by a rank number.
    const hub = covenantView(s, ui({ covTop: 'mine', covTab: 'members' }));
    expect(hub).toContain(COVENANTS[0].name.toUpperCase());
    expect(hub).toContain('Warlord'); expect(hub).not.toMatch(/\bR[1-5]\b/);
    const gifts = covGifts(s);
    expect(gifts.map((g) => g.id)).toEqual(['muster', 'assist', 'kraken', 'beacon', 'donate']);
    expect(gifts[0].ready).toBe(true); expect(gifts[1].ready).toBe(false);
    const html = covenantView(s, ui({ covTop: 'gifts' }));
    expect(html.match(/data-act="covgift"/g)).toHaveLength(5);
    const c0 = s.crystals;
    expect(claimGift(s, 'muster').ok).toBe(true); expect(s.crystals).toBe(c0 + 20);
    expect(claimGift(s, 'muster').ok).toBe(false); expect(claimGift(s, 'assist').ok).toBe(false);
    s.now += DAY; expect(covGifts(s)[0].ready).toBe(true);
  });
});

describe('Depths', () => {
  it('keeps the three tabs on top, a strip of stage numbers and one FIGHT button', () => {
    const s = game(), xp = newExpUi(); xp.mode = 'road';
    const html = sublevelView(s, ui({ tab: 'sublevel', xp }));
    for (const t of ['Depth Strata', 'Milestones', 'Skills & Forge']) expect(html).toContain(t);
    expect(html.match(/data-act="xfight"/g)).toHaveLength(1);
    expect(html).toContain('xs-strip'); expect(html.match(/data-act="xsel" data-v="\d+"/g)!.length).toBeGreaterThanOrEqual(10);
    expect(html).toContain('>1-1</button>'); expect(html).toContain('FIGHT 1-1');
  });
});
