/**
 * THE DOME'S ENGAGEMENT LOOPS: small, frequent things to tap.
 *
 *  - Harvest Caches: every producer quietly fills a bonus cache on top of its normal output (20% of what it makes,
 *    for up to 4 hours). Once 15 minutes' worth is in, a bubble bobs over the building; a tap empties it.
 *  - Abyssal Roulette: a weekly wheel with a free spin every day, paid spins for Crystals or Roulette Chips, and
 *    milestone chests of the featured Apex hero's BioTags at 10, 35, 70 and 120 spins.
 *  - Auto-Dredge / Auto-Hunt Pass: while you are away (half an hour or more), your idle fleets keep dredging Strata
 *    Pockets or hunting Sea Monsters; the haul waits on the Dome when you come back.
 *  - Covenant Pack Gift Chests: a $4.99+ pack drops a chest for every member of the buyer's Covenant (the buyer
 *    included), with the buyer's name and the pack on it.
 *
 * Everything here runs the same on the client and the game server (seeded RNG, the save's clock).
 */
import { HEROES } from '../data/heroes';
import { RESOURCES, type ResourceId } from '../data/resources';
import { BUILDINGS } from '../data/buildings';
import type { Grant } from '../monetization/catalog';
import { magmaCoreLevel, plotYield } from './economy';
import { applyGrants } from './grants';
import { loops, type AutoMode, type PackGift } from './loopstate';
import { nextRandom } from './rng';
import { DAY, HOUR, log, uid, type GameState } from './state';
const MINUTE = 60_000;
import { marchSlots } from './actions';

// ---------------- Harvest Caches ----------------
export const HARVEST_PCT = 0.2, HARVEST_CAP_H = 4, HARVEST_READY_MIN = 15;
/** Producers on unlocked, built plots (Ore, Gas, Kelp, Alloy...). */
export function harvestPlots(s: GameState): string[] {
  return Object.entries(s.plots).filter(([, p]) => p.building && p.level > 0 && BUILDINGS[p.building].produces).map(([id]) => id);
}
/** A producer's cache right now: which resource, how much, and whether a bubble shows. */
export function harvestCache(s: GameState, plotId: string): { resource: ResourceId; amount: number; ready: boolean; full: boolean } | null {
  const y = plotYield(s, plotId); if (!y || y.perHour <= 0) return null;
  const since = loops(s).harvest[plotId] ?? s.createdAt;
  const h = Math.min(HARVEST_CAP_H, Math.max(0, (s.now - since) / HOUR));
  const amount = Math.floor(y.perHour * HARVEST_PCT * h);
  return { resource: y.resource, amount, ready: h * 60 >= HARVEST_READY_MIN && amount > 0, full: h >= HARVEST_CAP_H };
}
export const harvestReady = (s: GameState) => harvestPlots(s).filter((id) => harvestCache(s, id)?.ready);
/** Empty one cache, or every ready one ('all'). Returns what was gained. */
export function harvest(s: GameState, which: string): { ok: true; gained: Partial<Record<ResourceId, number>>; total: number } | { ok: false; reason: string } {
  const ids = which === 'all' ? harvestReady(s) : [which];
  const gained: Partial<Record<ResourceId, number>> = {};
  let total = 0;
  for (const id of ids) {
    const c = harvestCache(s, id);
    if (!c?.ready) continue;
    gained[c.resource] = (gained[c.resource] ?? 0) + c.amount; total += c.amount;
    s.resources[c.resource] += c.amount;
    loops(s).harvest[id] = s.now;
  }
  if (!total) return { ok: false, reason: 'Nothing to harvest yet' };
  return { ok: true, gained, total };
}

// ---------------- Abyssal Roulette ----------------
export const ROULETTE_NAME = 'Abyssal Roulette';
export const SPIN_CRYSTALS = 120, SPIN10_CRYSTALS = 1080;
export const ROULETTE_MILES = [10, 35, 70, 120] as const;
const MILE_TAGS = [10, 20, 40, 80];
const APEX = HEROES.filter((h) => h.rarity === 'mythic');
export const rouletteRound = (now: number) => Math.floor(now / (7 * DAY));
export const rouletteEndsAt = (now: number) => (rouletteRound(now) + 1) * 7 * DAY;
/** The round's featured Apex hero (it rotates every week). */
export const featuredHero = (now: number) => APEX[((rouletteRound(now) % APEX.length) + APEX.length) % APEX.length];
export interface Wedge { name: string; weight: number; grant: (heroId: string) => Grant; jackpot?: boolean }
/** Ten wedges round the wheel, clockwise from the top. Odds are each weight out of 100. */
export const WEDGES: Wedge[] = [
  { name: 'BioTag ×1', weight: 20, grant: (h) => ({ type: 'bioSignatures', heroId: h, amount: 1 }) },
  { name: '15m Hydro-Accelerator', weight: 17, grant: () => ({ type: 'acceleratorMinutes', amount: 15 }) },
  { name: 'Small Oxygen Canister', weight: 14, grant: () => ({ type: 'batteryCells', amount: 1 }) },
  { name: '50 Crystals', weight: 12, grant: () => ({ type: 'crystals', amount: 50 }) },
  { name: 'BioTag ×5', weight: 9, grant: (h) => ({ type: 'bioSignatures', heroId: h, amount: 5 }) },
  { name: '60m Hydro-Accelerator', weight: 9, grant: () => ({ type: 'acceleratorMinutes', amount: 60 }) },
  { name: 'Large Oxygen Canister', weight: 7, grant: () => ({ type: 'batteryPacks', amount: 1 }) },
  { name: '300 Crystals', weight: 4, grant: () => ({ type: 'crystals', amount: 300 }) },
  { name: 'BioTag ×10', weight: 2, grant: (h) => ({ type: 'bioSignatures', heroId: h, amount: 10 }), jackpot: true },
  { name: '3h Hydro-Accelerator', weight: 6, grant: () => ({ type: 'acceleratorMinutes', amount: 180 }) },
];
const WEIGHT_SUM = WEDGES.reduce((a, w) => a + w.weight, 0);
/** This round's roulette counters (a new week starts the spins and milestones afresh; chips carry over). */
export function roulette(s: GameState) {
  const r = loops(s).roulette, round = rouletteRound(s.now);
  if (r.round !== round) { r.round = round; r.spins = 0; r.got = []; }
  return r;
}
export const freeSpinReady = (s: GameState) => roulette(s).freeDay !== Math.floor(s.now / DAY);
export const mileReady = (s: GameState) => ROULETTE_MILES.filter((m, i) => roulette(s).spins >= m && !roulette(s).got.includes(i)).length;
export const rouletteDot = (s: GameState) => (freeSpinReady(s) ? 1 : 0) + mileReady(s);
export const mileGrant = (s: GameState, i: number): Grant => ({ type: 'bioSignatures', heroId: featuredHero(s.now).id, amount: MILE_TAGS[i] });
function pick(s: GameState): number {
  let x = nextRandom(s) * WEIGHT_SUM;
  for (let i = 0; i < WEDGES.length; i++) { x -= WEDGES[i].weight; if (x < 0) return i; }
  return 0;
}
export type SpinPay = 'free' | 'chips' | 'crystals';
export function spin(s: GameState, n: 1 | 10, pay: SpinPay): { ok: true; picks: number[]; grants: Grant[] } | { ok: false; reason: string } {
  const r = roulette(s), day = Math.floor(s.now / DAY);
  if (pay === 'free') { if (n !== 1) return { ok: false, reason: 'One free spin a day' }; if (!freeSpinReady(s)) return { ok: false, reason: 'Free spin used today: back tomorrow' }; r.freeDay = day; }
  else if (pay === 'chips') { if (r.chips < n) return { ok: false, reason: `Needs ${n} Roulette Chip${n === 1 ? '' : 's'}` }; r.chips -= n; }
  else { const cost = n === 10 ? SPIN10_CRYSTALS : SPIN_CRYSTALS; if (s.crystals < cost) return { ok: false, reason: `Needs ${cost} Crystals` }; s.crystals -= cost; }
  const hero = featuredHero(s.now).id, picks: number[] = [], grants: Grant[] = [];
  for (let i = 0; i < n; i++) { const k = pick(s); picks.push(k); grants.push(WEDGES[k].grant(hero)); }
  applyGrants(s, grants);
  r.spins += n; r.last = { at: s.now, picks };
  if (picks.some((k) => WEDGES[k].jackpot)) log(s, `✦ ${ROULETTE_NAME} JACKPOT: 10 ${featuredHero(s.now).name.split(' ').slice(-1)[0]} BioTags!`);
  return { ok: true, picks, grants };
}
export function claimMile(s: GameState, i: number): { ok: true; grants: Grant[] } | { ok: false; reason: string } {
  const r = roulette(s), need = ROULETTE_MILES[i];
  if (need === undefined) return { ok: false, reason: 'No such chest' };
  if (r.got.includes(i)) return { ok: false, reason: 'Already opened' };
  if (r.spins < need) return { ok: false, reason: `Opens at ${need} spins` };
  const g = [mileGrant(s, i)];
  r.got.push(i); applyGrants(s, g);
  return { ok: true, grants: g };
}

// ---------------- Auto-Dredge / Auto-Hunt Pass ----------------
export const AUTO_PASS_NAME = 'Auto-Dredge Pass';
export const AUTO_MIN_AWAY = 30 * MINUTE, AUTO_CAP_H = 12;
export const autoActive = (s: GameState) => loops(s).auto.until > s.now;
export function setAutoMode(s: GameState, m: AutoMode) { loops(s).auto.mode = m; return { ok: true as const }; }
/** One idle fleet's hourly haul at this Magma Core level. */
export function autoRate(s: GameState, mode: AutoMode): Grant[] {
  const lv = Math.max(1, magmaCoreLevel(s)), base = 1500 + 700 * lv;
  return mode === 'dredge'
    ? [{ type: 'resources', bag: { obsidian: Math.round(base * 0.4), ventgas: Math.round(base * 0.3), rations: Math.round(base * 0.25), orichalcum: Math.round(base * 0.02) } }]
    : [{ type: 'combatManuals', amount: 2 }, { type: 'resources', bag: { obsidian: Math.round(base * 0.2), rations: Math.round(base * 0.15) } }];
}
const scaleGrants = (gs: Grant[], k: number): Grant[] => gs.map((g) => g.type === 'resources'
  ? { type: 'resources', bag: Object.fromEntries(Object.entries(g.bag).map(([r, n]) => [r, Math.round((n ?? 0) * k / 10) * 10])) }
  : 'amount' in g ? { ...g, amount: Math.max(1, Math.round((g as { amount: number }).amount * k)) } as Grant : g);
/** Called on the first command after an absence (core/catchup.ts): idle fleets kept working while the pass was on. */
export function noteAway(s: GameState, last: number) {
  const l = loops(s), from = last, to = Math.min(s.now, l.auto.until);
  if (to - from < AUTO_MIN_AWAY) return;
  const fleets = Math.max(1, marchSlots(s) - s.marches.filter((m) => m.returnAt > s.now).length);
  const hours = Math.min(AUTO_CAP_H, (to - from) / HOUR);
  const add = scaleGrants(autoRate(s, l.auto.mode), fleets * hours);
  if (l.haul && l.haul.mode === l.auto.mode) l.haul = { ...l.haul, awayMs: l.haul.awayMs + (to - from), grants: mergeGrants(l.haul.grants, add) };
  else l.haul = { at: s.now, awayMs: to - from, mode: l.auto.mode, fleets, grants: add };
  log(s, `${l.auto.mode === 'dredge' ? '⛏ Auto-Dredge' : '⚓ Auto-Hunt'}: ${fleets} idle fleet${fleets === 1 ? '' : 's'} worked ${Math.round(hours * 10) / 10}h while you were away. Claim the haul on the Dome.`);
}
function mergeGrants(a: Grant[], b: Grant[]): Grant[] {
  const out = a.map((g) => ({ ...g })) as Grant[];
  for (const g of b) {
    const same = out.find((x) => x.type === g.type);
    if (same && same.type === 'resources' && g.type === 'resources') { for (const [r, n] of Object.entries(g.bag)) same.bag[r as ResourceId] = (same.bag[r as ResourceId] ?? 0) + (n ?? 0); }
    else if (same && 'amount' in same && 'amount' in g) (same as { amount: number }).amount += (g as { amount: number }).amount;
    else out.push(g);
  }
  return out;
}
export function claimHaul(s: GameState): { ok: true; grants: Grant[] } | { ok: false; reason: string } {
  const l = loops(s); if (!l.haul) return { ok: false, reason: 'Nothing waiting' };
  const g = l.haul.grants; l.haul = null; applyGrants(s, g);
  return { ok: true, grants: g };
}

// ---------------- Covenant Pack Gift Chests ----------------
export const PACK_GIFT_MIN_USD = 4.99, PACK_GIFT_TTL = 3 * DAY;
export type GiftTier = 'bronze' | 'silver' | 'gold';
export const giftTier = (usd: number): GiftTier => (usd >= 49.99 ? 'gold' : usd >= 19.99 ? 'silver' : 'bronze');
export const GIFT_TIER_NAME: Record<GiftTier, string> = { bronze: 'Tide Chest', silver: 'Abyss Chest', gold: 'Sovereign Chest' };
export function giftGrants(usd: number): Grant[] {
  const t = giftTier(usd);
  return t === 'gold' ? [{ type: 'crystals', amount: 120 }, { type: 'acceleratorMinutes', amount: 60 }, { type: 'tagDraw', rarity: 'rare', amount: 1 }]
    : t === 'silver' ? [{ type: 'crystals', amount: 50 }, { type: 'acceleratorMinutes', amount: 30 }, { type: 'batteryCells', amount: 1 }]
    : [{ type: 'crystals', amount: 20 }, { type: 'acceleratorMinutes', amount: 15 }];
}
/** A member's pack drops a chest here (the game server calls this for each member; offline, for the buyer). */
export function receivePackGift(s: GameState, from: string, pack: string, usd: number) {
  if (usd < PACK_GIFT_MIN_USD) return;
  const l = loops(s);
  l.gifts = l.gifts.filter((g) => !g.claimed && s.now - g.at < PACK_GIFT_TTL).slice(-29);
  l.gifts.push({ id: uid('pg'), from, pack, usd, at: s.now, claimed: false });
}
export const packGifts = (s: GameState): PackGift[] => loops(s).gifts.filter((g) => !g.claimed && s.now - g.at < PACK_GIFT_TTL);
export function claimPackGift(s: GameState, id: string): { ok: true; grants: Grant[] } | { ok: false; reason: string } {
  const list = id === 'all' ? packGifts(s) : packGifts(s).filter((g) => g.id === id);
  if (!list.length) return { ok: false, reason: 'No gift chest to open' };
  const grants: Grant[] = [];
  for (const g of list) { g.claimed = true; grants.push(...giftGrants(g.usd)); }
  applyGrants(s, grants);
  log(s, `Covenant Gift Chest${list.length > 1 ? `s ×${list.length}` : ''} opened.`);
  return { ok: true, grants };
}
/** Resource name shortcut for UI text. */
export const resShort = (r: ResourceId) => RESOURCES[r].name.split(' / ')[0];
