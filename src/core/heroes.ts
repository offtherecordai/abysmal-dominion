import {
  DUPLICATE_SHARDS, GEAR_TEMPLATES, HEROES, HERO_BY_ID, LEGENDARY_PITY, MAX_STARS, RECRUIT_RATES, SHARDS_TO_STAR,
  type GearSlot, type HeroDef, type Rarity,
} from '../data/heroes';
import { canAfford, spend } from './economy';
import { nextRandom } from './rng';
import { log, uid, type GameState, type HeroState } from './state';

export function addShards(state: GameState, heroId: string, amount: number) {
  const h = state.heroes[heroId];
  if (h) h.shards += amount;
  else state.heroes[heroId] = { id: heroId, stars: 0, level: 1, shards: amount, gear: {} }; // unrecruited: stars 0
}

export function isRecruited(h: HeroState | undefined): h is HeroState { return !!h && h.stars > 0; }

export interface RecruitResult { hero: HeroDef; duplicate: boolean; shards: number }

export function recruit(state: GameState): RecruitResult | null {
  if (state.abyssKeys <= 0) return null;
  state.abyssKeys--;
  state.recruitPity++;
  let rarity: Rarity;
  if (state.recruitPity >= LEGENDARY_PITY) rarity = 'legendary';
  else {
    const r = nextRandom(state);
    rarity = r < RECRUIT_RATES.legendary ? 'legendary' : r < RECRUIT_RATES.legendary + RECRUIT_RATES.epic ? 'epic' : 'rare';
  }
  if (rarity === 'legendary') state.recruitPity = 0;
  const pool = HEROES.filter((h) => h.rarity === rarity);
  const hero = pool[Math.floor(nextRandom(state) * pool.length)];
  const existing = state.heroes[hero.id];
  if (isRecruited(existing)) {
    const shards = DUPLICATE_SHARDS[rarity];
    existing.shards += shards;
    log(state, `Recruited ${hero.name} again — converted to ${shards} shards.`);
    return { hero, duplicate: true, shards };
  }
  state.heroes[hero.id] = { id: hero.id, stars: 1, level: 1, shards: state.heroes[hero.id]?.shards ?? 0, gear: {} };
  log(state, `New hero recruited: ${hero.name}, ${hero.title}!`);
  return { hero, duplicate: false, shards: 0 };
}

/** Unrecruited heroes with enough shards can be summoned outright. */
export const SUMMON_SHARDS = 30;

export function starUpCost(h: HeroState): number | null {
  if (h.stars === 0) return SUMMON_SHARDS;
  if (h.stars >= MAX_STARS) return null;
  return SHARDS_TO_STAR[h.stars];
}

/** Uses hero-specific shards first, then universal shards. */
export function starUp(state: GameState, heroId: string): boolean {
  const h = state.heroes[heroId];
  if (!h) return false;
  const cost = starUpCost(h);
  if (cost == null) return false;
  const own = Math.min(h.shards, cost);
  const universal = cost - own;
  if (universal > state.universalShards) return false;
  h.shards -= own;
  state.universalShards -= universal;
  h.stars++;
  log(state, `${HERO_BY_ID[heroId].name} ascends to ${h.stars}★.`);
  return true;
}

export const heroLevelCap = (h: HeroState) => 10 + h.stars * 10;
export const heroLevelCost = (h: HeroState) => ({ rations: 300 * h.level, orichalcum: 20 * h.level });

export function levelUp(state: GameState, heroId: string): boolean {
  const h = state.heroes[heroId];
  if (!isRecruited(h) || h.level >= heroLevelCap(h)) return false;
  const cost = heroLevelCost(h);
  if (!canAfford(state, cost)) return false;
  spend(state, cost);
  h.level++;
  return true;
}

export const gearForgeCost = (slot: GearSlot, level: number) => ({
  orichalcum: Math.round(150 * Math.pow(1.6, level - 1)),
  obsidian: slot === 'helm' ? 400 * level : 150 * level,
  ventgas: slot === 'harpoon' ? 400 * level : 150 * level,
});

/** Forge (level 1) or upgrade relic gear in a slot. */
export function forgeGear(state: GameState, heroId: string, slot: GearSlot): boolean {
  const h = state.heroes[heroId];
  if (!isRecruited(h)) return false;
  const current = h.gear[slot];
  const nextLevel = (current?.level ?? 0) + 1;
  if (nextLevel > 10) return false;
  const cost = gearForgeCost(slot, nextLevel);
  if (!canAfford(state, cost)) return false;
  spend(state, cost);
  const t = GEAR_TEMPLATES[slot];
  h.gear[slot] = {
    id: current?.id ?? uid('gear'), slot, name: t.name, level: nextLevel,
    attack: Math.round(t.attack * nextLevel * 1.15), defense: Math.round(t.defense * nextLevel * 1.15),
  };
  return true;
}

export interface HeroStats { attack: number; defense: number; specialtyBuffPct: number }

export function heroStats(h: HeroState): HeroStats {
  const def = HERO_BY_ID[h.id];
  const lvlMult = 1 + 0.06 * (h.level - 1);
  const starMult = 1 + 0.15 * (h.stars - 1);
  let attack = def.baseAttack * lvlMult * starMult;
  let defense = def.baseDefense * lvlMult * starMult;
  for (const g of Object.values(h.gear)) { if (g) { attack += g.attack; defense += g.defense; } }
  return { attack: Math.round(attack), defense: Math.round(defense), specialtyBuffPct: def.skill.pctPerStar * h.stars };
}

export function heroPower(h: HeroState): number {
  if (!isRecruited(h)) return 0;
  const s = heroStats(h);
  return Math.round((s.attack + s.defense) * 10 + s.specialtyBuffPct * 50);
}
