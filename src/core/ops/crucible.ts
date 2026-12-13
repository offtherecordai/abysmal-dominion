/**
 * The Abyssal Crucible: ranked, asynchronous 5v5 hero battles on the Sub-Level Push engine. You attack with your attack
 * squad; other commanders fight the defense squad you leave behind. Opponents come from the game server (real
 * commanders near your rating, ad_crucible_targets / ad_crucible_fight); when it cannot supply three, or offline,
 * simulated challengers built from your rating fill the list.
 *
 * Five free challenges a day (00:00 UTC), more with Crucible Sonar Passes. Wins pay Crucible Tokens; a daily rank payout
 * and a weekly season chest arrive on their own; tokens buy signatures, manuals and gear chests at the Exchange.
 */
import { HEROES, HERO_BY_ID } from '../../data/heroes';
import { EXP_SKILL_MAX, expSkillOf, passivePct, ultPct } from '../../data/sublevel';
import type { Grant } from '../../monetization/catalog';
import { ExpBattle, sidePower, type Tap, type UnitSpec } from '../expsim';
import { autoFormation, formation, heroUnit } from '../sublevel';
import { applyGrants } from '../grants';
import { isRecruited } from '../heroes';
import { DAY, dayIndex, log, type GameState } from '../state';
import { ops } from './state';

export const CRUCIBLE_DAILY = 5;
export const PASS_CRYSTALS = [50, 80, 120, 160, 200];
export const REFRESH_MS = 5_000;
/** Rivals on the Abyssal Crucible list (real commanders first, simulated rivals fill the rest). */
export const RIVALS = 4;
export const TIERS = [
  { name: 'Trench Initiate', from: 0, tokens: 10, daily: [{ type: 'crystals', amount: 20 }] as Grant[], week: [{ type: 'crystals', amount: 100 }, { type: 'combatManuals', amount: 20 }] as Grant[] },
  { name: 'Hadal Vanguard', from: 1200, tokens: 14, daily: [{ type: 'crystals', amount: 40 }] as Grant[], week: [{ type: 'crystals', amount: 200 }, { type: 'expManuals', amount: 30 }] as Grant[] },
  { name: 'Abyssal Commander', from: 1500, tokens: 18, daily: [{ type: 'crystals', amount: 70 }] as Grant[], week: [{ type: 'crystals', amount: 350 }, { type: 'silverKeys', amount: 2 }] as Grant[] },
  { name: 'Leviathan Slayer', from: 1800, tokens: 24, daily: [{ type: 'crystals', amount: 110 }] as Grant[], week: [{ type: 'crystals', amount: 600 }, { type: 'goldKeys', amount: 1 }] as Grant[] },
  { name: 'Lord Abyss Contender', from: 2200, tokens: 32, daily: [{ type: 'crystals', amount: 160 }] as Grant[], week: [{ type: 'crystals', amount: 900 }, { type: 'goldKeys', amount: 2 }, { type: 'blankTags', rarity: 'epic', amount: 3 }] as Grant[] },
];
export const tierOf = (rating: number) => { let t = 0; TIERS.forEach((x, i) => { if (rating >= x.from) t = i; }); return t; };
export const DAILY_TOKENS = (tier: number) => 20 + tier * 15;
const weekOf = (now: number) => Math.floor((now + 3 * DAY) / (7 * DAY)); // weeks turn over on Monday 00:00 UTC

export interface CrucibleOpponent { id: string; name: string; tag: string; rating: number; power: number; front: string[]; units: UnitSpec[]; real: boolean }

/** Today's challenge count and passes (the counter resets at 00:00 UTC). */
export function attemptsLeft(s: GameState) {
  const day = dayIndex(s.now), o = ops(s).crucible;
  const used = s.crucible.day === day ? s.crucible.attempts : 0;
  const passes = o.passes.day === day ? o.passes.n : 0;
  return Math.max(0, CRUCIBLE_DAILY + passes - used);
}

/** The squads: attack ('' slots use the Strike Squad) and defense (empty falls back to your strongest five). */
export const attackSquad = (s: GameState) => { const a = ops(s).crucible.attack.map((id) => (id && isRecruited(s.heroes[id]) ? id : '')); return a.some(Boolean) ? a : formation(s); };
export const defenseSquad = (s: GameState) => { const d = ops(s).crucible.defense.map((id) => (id && isRecruited(s.heroes[id]) ? id : '')); return d.some(Boolean) ? d : autoFormation(s); };
const units = (s: GameState, slots: string[], side: 'a' | 'e') => slots.map((id, slot) => (id ? heroUnit(s, id, slot) : null)).filter((u): u is UnitSpec => !!u).map((u) => ({ ...u, side }));
export const attackUnits = (s: GameState) => units(s, attackSquad(s), 'a');
/** Your defense squad as the enemy side of someone else's fight (built by the server from your save). */
export const defenseUnits = (s: GameState) => units(s, defenseSquad(s), 'e');

export function setCrucibleSquad(s: GameState, which: 'attack' | 'defense', slots: string[]): { ok: true } | { ok: false; reason: string } {
  const ids = slots.filter(Boolean);
  if (slots.length > 5 || new Set(ids).size !== ids.length) return { ok: false, reason: 'Five different heroes at most' };
  if (ids.some((id) => !isRecruited(s.heroes[id]))) return { ok: false, reason: 'Recruit that hero first' };
  ops(s).crucible[which] = Array.from({ length: 5 }, (_, i) => slots[i] ?? '');
  return { ok: true };
}

// ---------------- Simulated challengers ----------------
const NAMES = ['Mara of the Rift', 'Captain Oskel', 'The Brine Duke', 'Vesper Hollow', 'Iron Jory', 'Talia Saltmarrow', 'Brune the Pale', 'Cassor Deepwake', 'Nyra Coldwire', 'Halden Rook'];
const TAGS = ['RFT', 'BRN', 'HDL', 'VNT', 'ABY', 'DRK', 'KLP'];
function rng(seed: number) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** A challenger built from a rating: heroes from the roster, levels and stars climbing with the rating. */
export function botOpponent(s: GameState, idx: number): CrucibleOpponent {
  const o = ops(s).crucible, day = dayIndex(s.now);
  const r = rng(Math.imul(day + 11, 0x9e3779b1) ^ Math.imul(o.seed, 0x85ebca77) ^ idx);
  const rating = Math.max(800, Math.round(s.crucible.rating + [-140, 0, 160, 300][idx] + (r() - 0.5) * 60));
  // A challenger mirrors the shape of your own attack squad (one unit per hero you field), scaled easier, even or
  // harder: so the three picks stay an easy win, a coin toss and a stretch at every stage of the game.
  const mine = attackUnits(s);
  const base = mine.length ? mine : [{ maxHp: 900, atk: 60, def: 30 } as UnitSpec];
  const scale = [1.1, 1.4, 1.75, 2.05][idx];
  // Fisher-Yates, not sort(): the server's JS engine must pick the same heroes as the browser.
  const deck = HEROES.slice();
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const n = base.length;
  const tanks = deck.filter((h) => h.specialty === 'ironclad' || h.specialty === 'rally');
  const front = tanks.slice(0, Math.min(2, n));
  const back = deck.filter((h) => !front.includes(h)).slice(0, n - front.length);
  const lineup = [...front, ...back];
  const lvl = Math.max(1, Math.min(EXP_SKILL_MAX, Math.round((rating - 800) / 160)));
  const sorted = base.slice().sort((a, b) => b.maxHp - a.maxHp); // the toughest stat lines go to the front
  const list: UnitSpec[] = lineup.map((h, slot) => {
    const sk = expSkillOf(h.id), src = sorted[slot % sorted.length], wob = 0.95 + r() * 0.1;
    return {
      side: 'e', slot, id: h.id, name: h.name, cls: h.specialty, sprite: h.sprite ?? `heroes/${h.id}.webp`, rarity: h.rarity,
      maxHp: Math.round(src.maxHp * scale * wob), atk: Math.round(src.atk * scale * wob), def: Math.round(src.def * Math.sqrt(scale)),
      ult: { kind: sk.ult.kind, pct: ultPct(sk.ult.kind, lvl, h.rarity), name: sk.ult.name },
      passive: { kind: sk.passive.kind, pct: passivePct(sk.passive.kind, lvl, h.rarity), name: sk.passive.name },
    };
  });
  return { id: `bot:${day}:${o.seed}:${idx}`, name: NAMES[Math.floor(r() * NAMES.length)], tag: TAGS[Math.floor(r() * TAGS.length)], rating, power: sidePower(list), front: front.map((h) => h.id), units: list, real: false };
}
export const botOpponents = (s: GameState) => Array.from({ length: RIVALS }, (_, i) => botOpponent(s, i));

/** Refresh Rivals: free, once every 5 seconds. */
export function refreshTargets(s: GameState): { ok: true } | { ok: false; reason: string } {
  const o = ops(s).crucible;
  if (s.now < o.refreshAt) return { ok: false, reason: 'Sonar recharging…' };
  o.seed++; o.refreshAt = s.now + REFRESH_MS;
  return { ok: true };
}
export function buyPass(s: GameState): { ok: true } | { ok: false; reason: string } {
  const o = ops(s).crucible, day = dayIndex(s.now);
  if (o.passes.day !== day) o.passes = { day, n: 0 };
  const cost = PASS_CRYSTALS[o.passes.n];
  if (cost === undefined) return { ok: false, reason: 'No more extra Crucible battles today' };
  if (s.crystals < cost) return { ok: false, reason: 'Not enough Crystals' };
  s.crystals -= cost; o.passes.n++;
  return { ok: true };
}

// ---------------- Fighting ----------------
export const crucibleSeed = (s: GameState, oppId: string) => { let h = Math.imul(dayIndex(s.now) + 1, 0x9e3779b1) ^ s.crucible.attempts; for (let i = 0; i < oppId.length; i++) h = Math.imul(h ^ oppId.charCodeAt(i), 16777619); return h | 0; };
export const crucibleBattle = (s: GameState, opp: CrucibleOpponent, taps: Tap[] = []) => new ExpBattle([...attackUnits(s), ...opp.units], crucibleSeed(s, opp.id), { manual: true, taps });
export const ratingDelta = (mine: number, theirs: number, won: boolean) => { const exp = 1 / (1 + Math.pow(10, (theirs - mine) / 400)); return Math.round(32 * ((won ? 1 : 0) - exp)); };

export function crucibleFight(s: GameState, opp: CrucibleOpponent, taps: Tap[]): { ok: true; won: boolean; delta: number; tokens: number } | { ok: false; reason: string } {
  if (attemptsLeft(s) <= 0) return { ok: false, reason: 'No Crucible battles left today: they reset at 00:00 UTC' };
  if (!attackUnits(s).length) return { ok: false, reason: 'Put at least one hero in your attack squad' };
  payouts(s);
  const day = dayIndex(s.now);
  if (s.crucible.day !== day) { s.crucible.day = day; s.crucible.attempts = 0; }
  const b = crucibleBattle(s, opp, taps);
  const r = b.finish();
  s.crucible.attempts++;
  const delta = ratingDelta(s.crucible.rating, opp.rating, r.won);
  s.crucible.rating = Math.max(0, s.crucible.rating + delta);
  const o = ops(s).crucible;
  o.weekBest = Math.max(o.weekBest, s.crucible.rating);
  let tokens = 0;
  if (r.won) { tokens = TIERS[tierOf(s.crucible.rating)].tokens; o.tokens += tokens; s.stats.crucibleWins++; }
  return { ok: true, won: r.won, delta, tokens };
}

/** The daily rank payout (yesterday's tier) and the weekly season chest (the week's best tier), paid on the first visit after the turnover. */
export function payouts(s: GameState): Grant[] {
  const o = ops(s).crucible, day = dayIndex(s.now), week = weekOf(s.now), out: Grant[] = [];
  if (o.paidDay < 0) o.paidDay = day;
  if (o.paidDay < day) { const t = tierOf(s.crucible.rating); o.tokens += DAILY_TOKENS(t); out.push(...TIERS[t].daily); o.paidDay = day; }
  if (o.paidWeek < 0) { o.paidWeek = week; o.weekBest = s.crucible.rating; }
  if (o.paidWeek < week) { out.push(...TIERS[tierOf(Math.max(o.weekBest, s.crucible.rating))].week); o.paidWeek = week; o.weekBest = s.crucible.rating; }
  applyGrants(s, out);
  return out;
}

/** A rank payout is waiting for the next visit to the Crucible. */
export const payoutReady = (s: GameState) => { const o = ops(s).crucible; return (o.paidDay >= 0 && o.paidDay < dayIndex(s.now)) || (o.paidWeek >= 0 && o.paidWeek < weekOf(s.now)); };

// ---------------- Exchange Shop ----------------
const MYTHICS = HEROES.filter((h) => h.rarity === 'mythic').map((h) => h.id);
export const CRUCIBLE_SHOP: { id: string; name: string; cost: number; limit: number; grants: Grant[] }[] = [
  ...MYTHICS.map((id) => ({ id: `signature_${id}`, name: `${HERO_BY_ID[id].name.split(' ').slice(-1)[0]} BioTags ×10`, cost: 300, limit: 2, grants: [{ type: 'bioSignatures', heroId: id, amount: 10 }] as Grant[] })),
  { id: 'manuals', name: 'Sortie Manuals ×30', cost: 90, limit: 5, grants: [{ type: 'expManuals', amount: 30 }] },
  { id: 'epic_chest', name: 'Epic Gear Chest (+40)', cost: 400, limit: 2, grants: [{ type: 'gearChest', level: 40 }] },
  { id: 'mythic_chest', name: 'Mythic Gear Chest (+70)', cost: 900, limit: 1, grants: [{ type: 'gearChest', level: 70 }] },
  // Pressure Rig materials and Oxygen (Abyssal Crucible shop).
  { id: 'rig_plating', name: 'Rig Plating ×20', cost: 120, limit: 5, grants: [{ type: 'material', id: 'rigPlating', amount: 20 }] },
  { id: 'schematics', name: 'Fabrication Schematics ×2', cost: 260, limit: 3, grants: [{ type: 'material', id: 'schematics', amount: 2 }] },
  { id: 'o2_small', name: 'Small Oxygen Canister ×3', cost: 60, limit: 10, grants: [{ type: 'batteryCells', amount: 3 }] },
  { id: 'o2_large', name: 'Large Oxygen Canister', cost: 150, limit: 3, grants: [{ type: 'batteryPacks', amount: 1 }] },
];
export function buyCrucibleShop(s: GameState, id: string): { ok: true; grants: Grant[] } | { ok: false; reason: string } {
  const o = ops(s).crucible, item = CRUCIBLE_SHOP.find((x) => x.id === id);
  if (!item) return { ok: false, reason: 'Not in the Crucible Shop' };
  const week = weekOf(s.now);
  if (o.shop.week !== week) o.shop = { week, bought: {} };
  if ((o.shop.bought[id] ?? 0) >= item.limit) return { ok: false, reason: 'Sold out until Monday' };
  if (o.tokens < item.cost) return { ok: false, reason: `Need ${item.cost} Crucible Tokens` };
  o.tokens -= item.cost; o.shop.bought[id] = (o.shop.bought[id] ?? 0) + 1;
  applyGrants(s, item.grants);
  return { ok: true, grants: item.grants };
}

// ---------------- Real commanders (built by the game server) ----------------
/** Another commander's defense squad as an Crucible opponent. */
export function realOpponent(def: GameState, userId: string, name: string, tag: string): CrucibleOpponent {
  const list = defenseUnits(def);
  return { id: `real:${userId}`, name, tag, rating: def.crucible.rating, power: sidePower(list), front: defenseSquad(def).slice(0, 2).filter(Boolean), units: list, real: true };
}
/** The defender's side of an async fight: half the rating swing, and a line in their log. */
export function recordDefense(def: GameState, attacker: string, attackerWon: boolean, delta: number) {
  def.crucible.rating = Math.max(0, def.crucible.rating - Math.round(delta / 2));
  log(def, attackerWon ? `Abyssal Crucible: ${attacker} broke your defense squad (−${Math.abs(Math.round(delta / 2))} rating).` : `Abyssal Crucible: your defense squad threw back ${attacker} (+${Math.abs(Math.round(delta / 2))} rating).`);
}
