/**
 * The Quartermaster: nine lots for sale each UTC day, paid in Crystals or out of a stockpile. The lots, their prices
 * and the day's markdowns come from the day and the commander's seed, so the browser and the game server always see
 * the same shelf. One free refresh a day redraws it; further refreshes cost Crystals. Every lot sells once.
 * List prices match the Exchange's own Crystal prices, so a markdown is a real saving and never a raised price.
 */
import type { ResourceId } from '../data/resources';
import type { Grant } from '../monetization/catalog';
import { applyGrants } from './grants';
import { hash01 } from './mapgeo';
import { dayIndex, type GameState } from './state';

export const STOCK_SLOTS = 9;
export const STOCK_REFRESH_COST = 50;
export const STOCK_REFRESHES_PER_DAY = 5;
export type StockPay = 'crystals' | ResourceId;
export interface StockLot { slot: number; id: string; grants: Grant[]; pay: StockPay; price: number; was: number; off: 0 | 10 | 20 | 50; hot: boolean; sold: boolean }
interface LotDef { id: string; grants: Grant[]; pay: StockPay; price: number; weight: number; hot?: boolean }

const c = (id: string, price: number, weight: number, grants: Grant[], hot = false): LotDef => ({ id, grants, pay: 'crystals', price, weight, hot });
const LOTS: LotDef[] = [
  c('accel15', 45, 3, [{ type: 'acceleratorMinutes', amount: 15 }]),
  c('accel60', 180, 3, [{ type: 'acceleratorMinutes', amount: 60 }], true),
  c('accel180', 540, 1.5, [{ type: 'acceleratorMinutes', amount: 180 }]),
  c('cell', 30, 2, [{ type: 'batteryCells', amount: 1 }]),
  c('pack', 100, 1.5, [{ type: 'batteryPacks', amount: 1 }]),
  c('beacon', 150, 2, [{ type: 'silverKeys', amount: 1 }], true),
  c('skill', 60, 2, [{ type: 'skillManuals', amount: 5 }]),
  c('combat', 80, 2, [{ type: 'combatManuals', amount: 20 }]),
  c('sortie', 60, 1.5, [{ type: 'expManuals', amount: 10 }]),
  c('blueprint', 70, 1.5, [{ type: 'blueprints', amount: 5 }]),
  c('blank', 120, 1.5, [{ type: 'blankTags', rarity: 'rare', amount: 2 }], true),
  c('fuel', 90, 1, [{ type: 'fuelCells', amount: 1 }]),
  c('plating', 80, 1, [{ type: 'material', id: 'rigPlating', amount: 10 }]),
  c('cores', 110, 1, [{ type: 'material', id: 'bioCores', amount: 30 }]),
  c('ore', 220, 1.5, [{ type: 'resources', bag: { obsidian: 20000 } }]),
  c('gas', 200, 1.5, [{ type: 'resources', bag: { ventgas: 15000 } }]),
  c('kelp', 180, 1.5, [{ type: 'resources', bag: { rations: 20000 } }]),
  c('alloy', 200, 1.5, [{ type: 'resources', bag: { orichalcum: 1500 } }]),
  c('isotope', 120, 1, [{ type: 'resources', bag: { isotope: 500 } }]),
  // Trades out of a full stockpile: one resource for another, or for time.
  { id: 't_alloy', grants: [{ type: 'resources', bag: { orichalcum: 1000 } }], pay: 'obsidian', price: 15000, weight: 1.5 },
  { id: 't_isotope', grants: [{ type: 'resources', bag: { isotope: 300 } }], pay: 'ventgas', price: 6000, weight: 1.2 },
  { id: 't_accel', grants: [{ type: 'acceleratorMinutes', amount: 30 }], pay: 'rations', price: 14000, weight: 1.5 },
  { id: 't_cell', grants: [{ type: 'batteryCells', amount: 1 }], pay: 'orichalcum', price: 400, weight: 1.2 },
];

type Book = { day: number; rolls: number; bought: number[] };
const book = (s: GameState): Book => { const d = dayIndex(s.now); return s.stock && s.stock.day === d ? s.stock : { day: d, rolls: 0, bought: [] }; };
const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/** Today's shelf: nine lots, drawn by weight without repeats, each with its markdown (10, 20 or, rarely, 50%). */
export function stockShelf(s: GameState): { lots: StockLot[]; rolls: number; freeRefresh: boolean; refreshCost: number; canRefresh: boolean } {
  const b = book(s), key = `${s.rngSeed}:${b.day}:${b.rolls}`;
  const drawn = LOTS.map((l) => ({ l, k: Math.pow(hash01(`${key}:${l.id}`), 1 / l.weight) })).sort((x, y) => y.k - x.k).slice(0, STOCK_SLOTS);
  const lots = drawn.map(({ l }, slot): StockLot => {
    const h = hash01(`${key}:off:${slot}`);
    const cut = h < 0.07 ? 50 : h < 0.27 ? 20 : h < 0.55 ? 10 : 0;
    // Resource prices round to a tidy step (tens under 1,000, hundreds above). A badge is shown only when the
    // rounded price is really lower than the list price.
    const step = l.price < 1000 ? 10 : 100;
    const marked = l.pay === 'crystals' ? round5(l.price * (1 - cut / 100)) : Math.round((l.price * (1 - cut / 100)) / step) * step;
    const price = Math.min(l.price, marked), off: StockLot['off'] = price < l.price ? cut : 0;
    return { slot, id: l.id, grants: l.grants, pay: l.pay, price, was: l.price, off, hot: !!l.hot && off === 0, sold: b.bought.includes(slot) };
  });
  return { lots, rolls: b.rolls, freeRefresh: b.rolls === 0, refreshCost: b.rolls === 0 ? 0 : STOCK_REFRESH_COST, canRefresh: b.rolls < STOCK_REFRESHES_PER_DAY };
}

const have = (s: GameState, pay: StockPay) => (pay === 'crystals' ? s.crystals : s.resources[pay]);
const spend = (s: GameState, pay: StockPay, n: number) => { if (pay === 'crystals') s.crystals -= n; else s.resources[pay] -= n; };

export function buyStock(s: GameState, slot: number): { ok: true; grants: Grant[] } | { ok: false; reason: string } {
  const lot = stockShelf(s).lots[slot];
  if (!lot) return { ok: false, reason: 'Not on the shelf' };
  if (lot.sold) return { ok: false, reason: 'Sold out until the next refresh' };
  if (have(s, lot.pay) < lot.price) return { ok: false, reason: lot.pay === 'crystals' ? 'Not enough Crystals' : 'Not enough in the stockpile' };
  const b = book(s);
  spend(s, lot.pay, lot.price); b.bought = [...b.bought, slot]; s.stock = b;
  applyGrants(s, lot.grants);
  return { ok: true, grants: lot.grants };
}

/** Redraw the shelf: free once a day, then for Crystals, up to the day's limit. */
export function refreshStock(s: GameState): { ok: true } | { ok: false; reason: string } {
  const b = book(s);
  if (b.rolls >= STOCK_REFRESHES_PER_DAY) return { ok: false, reason: 'No refreshes left today' };
  const cost = b.rolls === 0 ? 0 : STOCK_REFRESH_COST;
  if (s.crystals < cost) return { ok: false, reason: 'Not enough Crystals' };
  s.crystals -= cost; s.stock = { day: b.day, rolls: b.rolls + 1, bought: [] };
  return { ok: true };
}
