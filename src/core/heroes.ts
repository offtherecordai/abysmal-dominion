import {
  DUPLICATE_SHARDS, GEAR_BASE, GEAR_MAX_LEVEL, GEAR_GRADES, GRADE_MULT, HEROES, HERO_BY_ID, KEY_ODDS, MAX_SKILL_LEVEL, MAX_STARS,
  PITY, SHARDS_TO_STAR, SKILL_MANUAL_COST, type GearSlot, type HeroDef, type KeyType, type Rarity,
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

export const gearUpgradeCost = (grade: number, lvl: number) => ({ orichalcum: Math.round(80 * (grade + 1) * Math.pow(1.35, lvl)), essence: Math.round(2 * (grade + 1) * (lvl + 1)) });
export const gearPromoteCost = (grade: number) => ({ essence: [30, 80, 200, 500][grade] ?? Infinity });

/** Upgrade (or forge at Salvage grade). At max level, promotes to the next grade. */
export function upgradeGear(state: GameState, heroId: string, slot: GearSlot): 'forged' | 'upgraded' | 'promoted' | null {
  const h = state.heroes[heroId];
  if (!h || !isRecruited(h)) return null;
  const g = h.gear[slot];
  if (!g) {
    if (state.resources.orichalcum < 100) return null;
    state.resources.orichalcum -= 100; h.gear[slot] = { grade: 0, level: 0 };
    return 'forged';
  }
  if (g.level >= GEAR_MAX_LEVEL) {
    if (g.grade >= GEAR_GRADES.length - 1) return null;
    const c = gearPromoteCost(g.grade);
    if (state.relicEssence < c.essence) return null;
    state.relicEssence -= c.essence; g.grade++; g.level = 0; state.stats.gearUpgrades++;
    return 'promoted';
  }
  const c = gearUpgradeCost(g.grade, g.level);
  if (state.resources.orichalcum < c.orichalcum || state.relicEssence < c.essence) return null;
  state.resources.orichalcum -= c.orichalcum; state.relicEssence -= c.essence; g.level++; state.stats.gearUpgrades++;
  return 'upgraded';
}

export interface HeroStats { attack: number; defense: number; specialty: { attack: number; defense: number; hp: number } }

export function heroStats(h: HeroState): HeroStats {
  const def = HERO_BY_ID[h.id];
  const lvl = 1 + 0.07 * (h.level - 1);
  const star = 1 + 0.25 * (h.stars - 1);
  let attack = def.baseAttack * lvl * star, defense = def.baseDefense * lvl * star;
  for (const [slot, g] of Object.entries(h.gear)) {
    if (!g) continue;
    const b = GEAR_BASE[slot as GearSlot], m = GRADE_MULT[g.grade] * (1 + 0.15 * g.level);
    attack += b.attack * m; defense += b.defense * m;
  }
  const specialty = { attack: 0, defense: 0, hp: 0 };
  def.skills.forEach((sk, i) => { specialty[sk.kind] += sk.pctPerLevel * h.skills[i] * (1 + 0.2 * (h.stars - 1)); });
  return { attack: Math.round(attack), defense: Math.round(defense), specialty };
}

export function heroPower(h: HeroState): number {
  if (!isRecruited(h)) return 0;
  const s = heroStats(h);
  return Math.round((s.attack + s.defense) * 12 + (s.specialty.attack + s.specialty.defense + s.specialty.hp) * 60);
}
