import {
  DUPLICATE_SHARDS, GEAR_DEFS, GEAR_MAX_LEVEL, GEAR_MAX_STARS, MASTERY_PCT_PER_STAR, HEROES, HERO_BY_ID, KEY_ODDS, MAX_SKILL_LEVEL, MAX_STARS,
  PITY, SHARDS_TO_STAR, SKILL_MANUAL_COST, type GearPiece, type GearSlot, type GearStatKey, type HeroDef, type KeyType, type Rarity,
} from '../data/heroes';
import { canAfford, spend } from './economy';
import { nextRandom } from './rng';
import { log, type GameState, type HeroState } from './state';

export const isRecruited = (h: HeroState | undefined): boolean => !!h && h.stars > 0;
const blank = (id: string): HeroState => ({ id, stars: 0, level: 1, shards: 0, skills: [1, 1], gear: {} });

export interface RecruitResult { hero: HeroDef; rarity: Rarity; duplicate: boolean; shards: number; pity: boolean }

export function recruit(state: GameState, key: KeyType): RecruitResult | null {
  if (key === 'silver' ? state.silverKeys <= 0 : state.goldKeys <= 0) return null;
  if (key === 'silver') state.silverKeys--; else state.goldKeys--;
  let rarity: Rarity;
  let pity = false;
  const r = nextRandom(state), odds = KEY_ODDS[key];
  rarity = r < odds.mythic ? 'mythic' : r < odds.mythic + odds.epic ? 'epic' : 'rare';
  if (key === 'silver') {
    state.pity.silverEpic++;
    if (rarity === 'rare' && state.pity.silverEpic >= PITY.silverEpic) { rarity = 'epic'; pity = true; }
    if (rarity !== 'rare') state.pity.silverEpic = 0;
  } else {
    state.pity.goldMythic++;
    if (rarity !== 'mythic' && state.pity.goldMythic >= PITY.goldMythic) { rarity = 'mythic'; pity = true; }
    if (rarity === 'mythic') state.pity.goldMythic = 0;
  }
  const pool = HEROES.filter((h) => h.rarity === rarity);
  const hero = pool[Math.floor(nextRandom(state) * pool.length)];
  state.stats.recruits++;
  const existing = state.heroes[hero.id];
  if (existing && existing.stars > 0) {
    const shards = DUPLICATE_SHARDS[rarity];
    existing.shards += shards;
    return { hero, rarity, duplicate: true, shards, pity };
  }
  state.heroes[hero.id] = { ...(existing ?? blank(hero.id)), stars: 1 };
  log(state, `${rarity === 'mythic' ? '✦ MYTHIC ✦ ' : ''}New hero: ${hero.name}, ${hero.title}!`);
  return { hero, rarity, duplicate: false, shards: 0, pity };
}

export function starUpCost(h: HeroState): number | null { return h.stars >= MAX_STARS ? null : SHARDS_TO_STAR[h.stars]; }

export function starUp(state: GameState, heroId: string): boolean {
  const h = state.heroes[heroId];
  if (!h) return false;
  const cost = starUpCost(h);
  if (cost == null) return false;
  const own = Math.min(h.shards, cost), uni = cost - own;
  if (uni > state.universalShards) return false;
  h.shards -= own; state.universalShards -= uni; h.stars++;
  log(state, `${HERO_BY_ID[heroId].name} ${h.stars === 1 ? 'summoned' : `ascends to ${h.stars}★`}.`);
  return true;
}

export const heroLevelCap = (h: HeroState) => 10 + h.stars * 12;
export const heroLevelCost = (h: HeroState) => ({ rations: Math.round(250 * Math.pow(1.12, h.level)), orichalcum: Math.round(10 * Math.pow(1.14, h.level)) });
export function levelUp(state: GameState, heroId: string): boolean {
  const h = state.heroes[heroId];
  if (!h || !isRecruited(h) || h.level >= heroLevelCap(h)) return false;
  const cost = heroLevelCost(h);
  if (!canAfford(state, cost)) return false;
  spend(state, cost); h.level++;
  return true;
}

export function skillUp(state: GameState, heroId: string, idx: 0 | 1): boolean {
  const h = state.heroes[heroId];
  if (!h || !isRecruited(h)) return false;
  const lvl = h.skills[idx];
  if (lvl >= MAX_SKILL_LEVEL || lvl >= h.stars + 1) return false;
  const cost = SKILL_MANUAL_COST[lvl];
  if (state.skillManuals < cost) return false;
  state.skillManuals -= cost; h.skills[idx]++;
  return true;
}

export const GEAR_FORGE_COST = 100;
/** Orichalcum (salvage ore) to take a piece from `level` to `level + 1`. */
export const gearEnhanceCost = (level: number) => Math.round(50 * Math.pow(1.05, level));
/** Essence Stones for the next Mastery star, and the enhancement level it needs. */
export const gearStarCost = (stars: number) => ({ essence: [20, 50, 120, 280, 600][stars] ?? Infinity, needLevel: (stars + 1) * 20 });

/** Every stat a piece gives at its level, multiplied by its Mastery stars. */
export function gearStats(slot: GearSlot, g: GearPiece): Partial<Record<GearStatKey, number>> {
  const out: Partial<Record<GearStatKey, number>> = {};
  if (!g || g.level < 1) return out;
  const m = 1 + (MASTERY_PCT_PER_STAR * g.stars) / 100;
  for (const [k, base, per] of GEAR_DEFS[slot].stats) out[k] = (out[k] ?? 0) + (base + per * (g.level - 1)) * m;
  return out;
}

/**
 * Enhance a piece up to `times` levels (forging an empty slot counts as the first). Stops when out of Orichalcum.
 * Returns how many levels were gained.
 */
export function enhanceGear(state: GameState, heroId: string, slot: GearSlot, times = 1): number {
  const h = state.heroes[heroId];
  if (!h || !isRecruited(h)) return 0;
  let done = 0;
  for (let i = 0; i < times; i++) {
    const g = h.gear[slot];
    if (!g) {
      if (state.resources.orichalcum < GEAR_FORGE_COST) break;
      state.resources.orichalcum -= GEAR_FORGE_COST; h.gear[slot] = { level: 1, stars: 0 };
    } else {
      if (g.level >= GEAR_MAX_LEVEL) break;
      const c = gearEnhanceCost(g.level);
      if (state.resources.orichalcum < c) break;
      state.resources.orichalcum -= c; g.level++;
    }
    done++; state.stats.gearUpgrades++;
  }
  return done;
}

/** Reforge a Mastery star with Essence Stones. */
export function masterGear(state: GameState, heroId: string, slot: GearSlot): string | null {
  const h = state.heroes[heroId], g = h?.gear[slot];
  if (!h || !isRecruited(h) || !g) return 'Forge this piece first';
  if (g.stars >= GEAR_MAX_STARS) return 'Mastery is maxed';
  const c = gearStarCost(g.stars);
  if (g.level < c.needLevel) return `Enhance to +${c.needLevel} first`;
  if (state.relicEssence < c.essence) return `Need ${c.essence} Essence Stones`;
  state.relicEssence -= c.essence; g.stars++; state.stats.gearUpgrades++;
  return null;
}

/** All gear on a hero, summed. */
export function heroGearStats(h: HeroState): Record<GearStatKey, number> {
  const t: Record<GearStatKey, number> = { attack: 0, defense: 0, lethality: 0, piercing: 0, health: 0, armor: 0, capacity: 0 };
  for (const [slot, g] of Object.entries(h.gear)) {
    if (!g || !(slot in GEAR_DEFS)) continue;
    for (const [k, v] of Object.entries(gearStats(slot as GearSlot, g))) t[k as GearStatKey] += v ?? 0;
  }
  return t;
}

/** `gear` holds the percentage stats from gear, applied army-wide while this hero leads. */
export interface HeroStats { attack: number; defense: number; specialty: { attack: number; defense: number; hp: number }; gear: { attackPct: number; hpPct: number; capacityPct: number } }

export function heroStats(h: HeroState): HeroStats {
  const def = HERO_BY_ID[h.id];
  const lvl = 1 + 0.07 * (h.level - 1);
  const star = 1 + 0.25 * (h.stars - 1);
  let attack = def.baseAttack * lvl * star, defense = def.baseDefense * lvl * star;
  const gs = heroGearStats(h);
  attack += gs.attack; defense += gs.defense + gs.armor;
  const specialty = { attack: 0, defense: 0, hp: 0 };
  def.skills.forEach((sk, i) => { specialty[sk.kind] += sk.pctPerLevel * h.skills[i] * (1 + 0.2 * (h.stars - 1)); });
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return { attack: Math.round(attack), defense: Math.round(defense), specialty, gear: { attackPct: r1(gs.lethality + gs.piercing), hpPct: r1(gs.health), capacityPct: r1(gs.capacity) } };
}

export function heroPower(h: HeroState): number {
  if (!isRecruited(h)) return 0;
  const s = heroStats(h);
  return Math.round((s.attack + s.defense) * 12 + (s.specialty.attack + s.specialty.defense + s.specialty.hp + s.gear.attackPct + s.gear.hpPct + s.gear.capacityPct) * 60);
}
