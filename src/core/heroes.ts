import {
  DUPLICATE_SIGNATURES, GEAR_DEFS, GEAR_MAX_LEVEL, GEAR_MAX_STARS, MANUAL_XP, MASTERY_PCT_PER_STAR, HEROES, HERO_BY_ID, KEY_ODDS, MAX_SKILL_LEVEL, MAX_STARS,
  PITY, SIGNATURES_TO_STAR, SKILL_MANUAL_COST, heroXpNeed, type GearPiece, type GearSlot, type GearStatKey, type HeroDef, type KeyType, type Rarity, type SkillKind,
} from '../data/heroes';
import type { FullResourceBag } from '../data/resources';
import { canAfford, spend } from './economy';
import { nextRandom } from './rng';
import { log, uid, type GameState, type HeroState } from './state';

export const isRecruited = (h: HeroState | undefined): boolean => !!h && h.stars > 0;
export const blankHero = (id: string): HeroState => ({ id, stars: 0, level: 1, xp: 0, signatures: 0, skills: [1, 1, 1], gear: {} });

export interface RecruitResult { hero: HeroDef; rarity: Rarity; duplicate: boolean; signatures: number; pity: boolean }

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
    const signatures = DUPLICATE_SIGNATURES[rarity];
    existing.signatures += signatures;
    return { hero, rarity, duplicate: true, signatures, pity };
  }
  state.heroes[hero.id] = { ...(existing ?? blankHero(hero.id)), stars: 1 };
  log(state, `${rarity === 'mythic' ? '✦ MYTHIC ✦ ' : ''}New hero: ${hero.name}, ${hero.title}!`);
  return { hero, rarity, duplicate: false, signatures: 0, pity };
}

export function starUpCost(h: HeroState): number | null { return h.stars >= MAX_STARS ? null : SIGNATURES_TO_STAR[h.stars]; }

export function starUp(state: GameState, heroId: string): boolean {
  const h = state.heroes[heroId];
  if (!h) return false;
  const cost = starUpCost(h);
  if (cost == null) return false;
  const own = Math.min(h.signatures, cost), uni = cost - own;
  if (uni > state.universalSignatures) return false;
  h.signatures -= own; state.universalSignatures -= uni; h.stars++;
  log(state, `${HERO_BY_ID[heroId].name} ${h.stars === 1 ? 'summoned' : `ascends to ${h.stars}★`}.`);
  return true;
}

export const heroLevelCap = (h: HeroState) => 10 + h.stars * 12;
/** Combat Manuals needed to reach the next level from the current XP. */
export function manualsToNext(h: HeroState): number {
  return Math.max(0, Math.ceil((heroXpNeed(h.level) - (h.xp ?? 0)) / MANUAL_XP));
}
/** Manuals to reach the level cap from where the hero is now. */
export function manualsToCap(h: HeroState): number {
  let xp = h.xp ?? 0, need = 0;
  for (let l = h.level; l < heroLevelCap(h); l++) { need += Math.max(0, heroXpNeed(l) - xp); xp = 0; }
  return Math.ceil(need / MANUAL_XP);
}
/** Feed Combat Manuals: `levels` levels (or as many as the manuals cover). Leftover XP carries over. Returns levels gained. */
export function levelUp(state: GameState, heroId: string, levels = 1): number {
  const h = state.heroes[heroId];
  if (!h || !isRecruited(h)) return 0;
  h.xp ??= 0;
  let gained = 0;
  while (gained < levels && h.level < heroLevelCap(h)) {
    const n = manualsToNext(h);
    if (state.combatManuals < n) break;
    state.combatManuals -= n; h.xp += n * MANUAL_XP;
    h.xp -= heroXpNeed(h.level); h.level++; gained++;
  }
  if (h.level >= heroLevelCap(h)) h.xp = Math.min(h.xp, heroXpNeed(h.level) - 1);
  return gained;
}

export function skillUp(state: GameState, heroId: string, idx: 0 | 1 | 2): boolean {
  const h = state.heroes[heroId];
  if (!h || !isRecruited(h)) return false;
  const lvl = h.skills[idx] ?? 1;
  if (lvl >= MAX_SKILL_LEVEL || lvl >= h.stars + 1) return false;
  const cost = SKILL_MANUAL_COST[lvl];
  if (state.skillManuals < cost) return false;
  state.skillManuals -= cost; h.skills[idx] = lvl + 1;
  return true;
}

// ---------------- Gear ----------------
/** Forging a new piece. */
export const GEAR_FORGE_COST: FullResourceBag = { obsidian: 1500, ventgas: 1000, rations: 0, orichalcum: 150 };
/** Abyssal Ore, Hydrothermal Gas and Abyssal Alloy to take a piece from `level` to `level + 1`. */
export function gearEnhanceCost(level: number): FullResourceBag {
  return { obsidian: Math.round(220 * Math.pow(1.05, level)), ventgas: Math.round(160 * Math.pow(1.05, level)), rations: 0, orichalcum: Math.round(24 * Math.pow(1.045, level)) };
}
/** Essence Stones for the next Mastery star, and the enhancement level it needs. */
export const gearStarCost = (stars: number) => ({ essence: [20, 50, 120, 280, 600][stars] ?? Infinity, needLevel: (stars + 1) * 20 });

/** Every stat a piece gives at its level (all percentages), multiplied by its Mastery stars. */
export function gearStats(slot: GearSlot, g: GearPiece): Partial<Record<GearStatKey, number>> {
  const out: Partial<Record<GearStatKey, number>> = {};
  if (!g || g.level < 1) return out;
  const m = 1 + (MASTERY_PCT_PER_STAR * g.stars) / 100;
  for (const [k, base, per] of GEAR_DEFS[slot].stats) out[k] = (out[k] ?? 0) + (base + per * (g.level - 1)) * m;
  return out;
}

/**
 * Enhance a piece up to `times` levels (forging an empty slot counts as the first). Stops when the bill can't be paid.
 * Returns how many levels were gained.
 */
export function enhanceGear(state: GameState, heroId: string, slot: GearSlot, times = 1): number {
  const h = state.heroes[heroId];
  if (!h || !isRecruited(h)) return 0;
  let done = 0;
  for (let i = 0; i < times; i++) {
    const g = h.gear[slot];
    if (!g) {
      if (!canAfford(state, GEAR_FORGE_COST)) break;
      spend(state, GEAR_FORGE_COST); h.gear[slot] = { level: 1, stars: 0 };
    } else {
      if (g.level >= GEAR_MAX_LEVEL) break;
      const c = gearEnhanceCost(g.level);
      if (!canAfford(state, c)) break;
      spend(state, c); g.level++;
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

export const ARMORY_MAX = 40;
/** Take a piece off a hero into the Armory. */
export function unequipGear(state: GameState, heroId: string, slot: GearSlot): string | null {
  const h = state.heroes[heroId], g = h?.gear[slot];
  if (!h || !g) return 'Nothing equipped there';
  if (state.armory.length >= ARMORY_MAX) return 'The Armory is full';
  state.armory.push({ id: uid('g'), slot, level: g.level, stars: g.stars });
  delete h.gear[slot];
  return null;
}
/** Equip an Armory piece; whatever the hero wore in that slot goes back to the Armory. */
export function equipGear(state: GameState, heroId: string, itemId: string): string | null {
  const h = state.heroes[heroId];
  if (!h || !isRecruited(h)) return 'Hero not recruited';
  const i = state.armory.findIndex((x) => x.id === itemId);
  if (i < 0) return 'Piece not found';
  const item = state.armory[i];
  const cur = h.gear[item.slot];
  state.armory.splice(i, 1);
  if (cur) state.armory.push({ id: uid('g'), slot: item.slot, level: cur.level, stars: cur.stars });
  h.gear[item.slot] = { level: item.level, stars: item.stars };
  return null;
}

/** All gear on a hero, summed. */
export function heroGearStats(h: HeroState): Record<GearStatKey, number> {
  const t: Record<GearStatKey, number> = { attack: 0, armor: 0, speed: 0, sublevel: 0 };
  for (const [slot, g] of Object.entries(h.gear ?? {})) {
    if (!g || !(slot in GEAR_DEFS)) continue;
    for (const [k, v] of Object.entries(gearStats(slot as GearSlot, g))) if (k in t) t[k as GearStatKey] += v ?? 0;
  }
  return t;
}

/** A skill's strength: % per level × level, scaled by stars. */
export const skillPct = (h: HeroState, i: 0 | 1 | 2) => {
  const sk = HERO_BY_ID[h.id]?.skills[i];
  return sk ? Math.round(sk.pctPerLevel * (h.skills[i] ?? 1) * (1 + 0.2 * (h.stars - 1)) * 10) / 10 : 0;
};

/** `gear` holds the gear percentages (fleet-wide while the hero sails); `trait` is the Sortie Skill. */
export interface HeroStats {
  attack: number; defense: number;
  specialty: { attack: number; defense: number; hp: number };
  gear: Record<GearStatKey, number>;
  trait: { kind: SkillKind; pct: number };
}

export function heroStats(h: HeroState): HeroStats {
  const def = HERO_BY_ID[h.id];
  const lvl = 1 + 0.07 * (h.level - 1);
  const star = 1 + 0.25 * (h.stars - 1);
  const attack = def.baseAttack * lvl * star, defense = def.baseDefense * lvl * star;
  const gs = heroGearStats(h);
  const specialty = { attack: 0, defense: 0, hp: 0 };
  const passive = def.skills[1];
  if (passive.kind === 'attack' || passive.kind === 'defense' || passive.kind === 'hp') specialty[passive.kind] += skillPct(h, 1);
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return {
    attack: Math.round(attack), defense: Math.round(defense), specialty,
    gear: { attack: r1(gs.attack), armor: r1(gs.armor), speed: r1(gs.speed), sublevel: r1(gs.sublevel) },
    trait: { kind: def.skills[2].kind, pct: skillPct(h, 2) },
  };
}

/** % a hero adds to one of the fleet-wide sailing bonuses (gear plus the Sortie Skill). */
export function heroBonus(h: HeroState | null | undefined, kind: 'sublevel' | 'march' | 'gather' | 'salvage'): number {
  if (!h || !isRecruited(h) || !HERO_BY_ID[h.id]) return 0;
  const hs = heroStats(h);
  const gear = kind === 'sublevel' ? hs.gear.sublevel : kind === 'march' ? hs.gear.speed : 0;
  return gear + (hs.trait.kind === kind ? hs.trait.pct : 0);
}

export function heroPower(h: HeroState): number {
  if (!isRecruited(h) || !HERO_BY_ID[h.id]) return 0;
  const s = heroStats(h);
  const g = s.gear.attack + s.gear.armor + s.gear.speed + s.gear.sublevel;
  return Math.round((s.attack + s.defense) * 12 + (s.specialty.attack + s.specialty.defense + s.specialty.hp + skillPct(h, 0) + s.trait.pct + g) * 60);
}
