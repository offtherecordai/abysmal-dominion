import { maybeTrigger } from '../monetization/offers';
import {
  GEAR_DEFS, GEAR_MAX_LEVEL, GEAR_MAX_STARS, MANUAL_XP, MASTERY_PCT_PER_STAR, HEROES, HERO_BY_ID, MAX_SKILL_LEVEL, MAX_STEP, PITY, PITY_GOLD, PITY_SILVER,
  RANK_NAMES, RARITY_NAME, SCAN_TABLE, SKILL_MANUAL_COST, STEP_SORTIE_PCT, STEP_STAT_PCT, TIERS_PER_RANK, TIER_TAG_COST, UNLOCK_TAGS, heroXpNeed, rankOf,
  type GearPiece, type GearSlot, type GearStatKey, type HeroDef, type KeyType, type Rarity, type ScanEntry, type ScanKind, type SkillKind,
} from '../data/heroes';
import type { FullResourceBag } from '../data/resources';
import { canAfford, spend } from './economy';
import { nextRandom } from './rng';
import { log, uid, type GameState, type HeroState } from './state';

export const isRecruited = (h: HeroState | undefined): boolean => !!h && h.stars > 0;
export const blankHero = (id: string): HeroState => ({ id, stars: 0, step: 0, level: 1, xp: 0, signatures: 0, skills: [1, 1, 1], gear: {} });
const heroOf = (s: GameState, id: string) => (s.heroes[id] ??= blankHero(id));

// ---------------- Recruiting with BioTags ----------------
export const unlockCost = (id: string) => UNLOCK_TAGS[HERO_BY_ID[id]?.rarity ?? 'rare'];
export const canRecruit = (s: GameState, id: string) => !!HERO_BY_ID[id] && !isRecruited(s.heroes[id]) && (s.heroes[id]?.signatures ?? 0) >= unlockCost(id);
/** Recruit a hero at Rank I with their own BioTags (10 Standard, 20 Veteran, 40 Apex). */
export function recruitHero(s: GameState, id: string): { ok: true } | { ok: false; reason: string } {
  const def = HERO_BY_ID[id];
  if (!def) return { ok: false, reason: 'Unknown hero' };
  if (isRecruited(s.heroes[id])) return { ok: false, reason: 'Already in your command' };
  const h = heroOf(s, id), need = unlockCost(id);
  if (h.signatures < need) return { ok: false, reason: `Needs ${need} ${heroTagName(id)}s` };
  h.signatures -= need; h.stars = 1; h.step = 0;
  log(s, `${def.rarity === 'mythic' ? '✦ APEX ✦ ' : ''}${def.name} joins your command!`);
  if (def.rarity === 'mythic') maybeTrigger(s, 'hero_apex', { heroId: id });
  return { ok: true };
}
/** "Krag BioTag": the hero's surname (the last word of the name). */
export const heroTagName = (id: string) => `${HERO_BY_ID[id]?.name.split(' ').slice(-1)[0] ?? 'Hero'} BioTag`;
export const blankName = (r: Rarity) => `${RARITY_NAME[r]} Blank BioTag`;

/** Turn `n` Blank BioTags of the hero's grade into that hero's BioTags, one for one. */
export function convertBlanks(s: GameState, id: string, n: number): { ok: true } | { ok: false; reason: string } {
  const def = HERO_BY_ID[id];
  if (!def) return { ok: false, reason: 'Unknown hero' };
  const k = Math.floor(n);
  if (!(k > 0)) return { ok: false, reason: 'Pick how many' };
  if (s.blankTags[def.rarity] < k) return { ok: false, reason: `Not enough ${blankName(def.rarity)}s` };
  s.blankTags[def.rarity] -= k;
  heroOf(s, id).signatures += k;
  return { ok: true };
}

// ---------------- Clearance Rank promotion ----------------
/** BioTags for the next sub-tier, or null at Rank V tier 5. */
export const promoteCost = (h: HeroState): number | null => (h.step >= MAX_STEP ? null : TIER_TAG_COST[Math.floor(h.step / TIERS_PER_RANK)]);
/** Sub-tiers filled within the current Rank (0-5; 5 only at the very top). */
export const tierInRank = (h: HeroState) => (h.step >= MAX_STEP ? TIERS_PER_RANK : h.step % TIERS_PER_RANK);
export const rankLabel = (h: HeroState) => `Rank ${RANK_NAMES[rankOf(h.step) - 1]}`;
/** The next promotion completes a Rank (and so strengthens the hero's skills). */
export const promotesRank = (h: HeroState) => h.step < MAX_STEP - TIERS_PER_RANK && (h.step + 1) % TIERS_PER_RANK === 0;
export function promote(s: GameState, id: string): { ok: true; rankUp: boolean } | { ok: false; reason: string } {
  const h = s.heroes[id];
  if (!h || !isRecruited(h)) return { ok: false, reason: 'Recruit that hero first' };
  const cost = promoteCost(h);
  if (cost == null) return { ok: false, reason: 'Rank V is complete' };
  if (h.signatures < cost) return { ok: false, reason: `Needs ${cost} ${heroTagName(id)}s` };
  const before = rankOf(h.step);
  h.signatures -= cost; h.step++; h.stars = rankOf(h.step); s.stats.promotions = (s.stats.promotions ?? 0) + 1;
  const rankUp = h.stars > before;
  if (rankUp) log(s, `${HERO_BY_ID[id].name} reaches Clearance ${rankLabel(h)}: Trench and Sortie Skills strengthen.`);
  return { ok: true, rankUp };
}

// ---------------- Sonar Relay ----------------
export interface ScanResult { kind: ScanKind; rarity?: Rarity; heroId?: string; amount: number; pity: boolean; /** A direct recruit of a hero already in command became their BioTags. */ converted?: boolean }
const pickHero = (s: GameState, r: Rarity) => { const pool = HEROES.filter((h) => h.rarity === r); return pool[Math.floor(nextRandom(s) * pool.length)]; };
function rollEntry(s: GameState, key: KeyType): ScanEntry {
  const t = SCAN_TABLE[key], total = t.reduce((a, e) => a + e.pct, 0);
  let r = nextRandom(s) * total;
  for (const e of t) { r -= e.pct; if (r < 0) return e; }
  return t[0];
}
/**
 * Timed free scans: a Standard Signal every 8 hours and an Elite (Deep-Pulse) Signal every 48 hours, on the house.
 * The clock starts at the last free scan, so a new commander has both ready at once.
 */
export const FREE_SCAN_MS: Record<KeyType, number> = { silver: 8 * 3_600_000, gold: 48 * 3_600_000 };
export const freeScanAt = (s: GameState, key: KeyType) => (s.relayFree?.[key] ?? 0) + FREE_SCAN_MS[key];
export const freeScanReady = (s: GameState, key: KeyType) => s.now >= freeScanAt(s, key);
export const freeScansReady = (s: GameState) => (freeScanReady(s, 'silver') ? 1 : 0) + (freeScanReady(s, 'gold') ? 1 : 0);
export function freeScan(s: GameState, key: KeyType): ScanResult | null {
  if (!freeScanReady(s, key)) return null;
  s.relayFree = { silver: s.relayFree?.silver ?? 0, gold: s.relayFree?.gold ?? 0, [key]: s.now };
  if (key === 'silver') s.silverKeys++; else s.goldKeys++;
  return relayScan(s, key);
}
/** Spend one Relay Beacon on a Sonar Relay scan. */
export function relayScan(s: GameState, key: KeyType): ScanResult | null {
  if (key === 'silver' ? s.silverKeys <= 0 : s.goldKeys <= 0) return null;
  if (key === 'silver') s.silverKeys--; else s.goldKeys--;
  let e = rollEntry(s, key), pity = false;
  if (key === 'silver') {
    s.pity.silverEpic++;
    const good = e.rarity === 'epic' || e.rarity === 'mythic';
    if (!good && s.pity.silverEpic >= PITY.silverEpic) { e = PITY_SILVER; pity = true; }
    if (good || pity) s.pity.silverEpic = 0;
  } else {
    s.pity.goldMythic++;
    const apex = e.kind === 'hero' && e.rarity === 'mythic';
    if (!apex && s.pity.goldMythic >= PITY.goldMythic) { e = PITY_GOLD; pity = true; }
    if (apex || pity) s.pity.goldMythic = 0;
  }
  s.stats.recruits++;
  const amount = e.min + Math.floor(nextRandom(s) * (e.max - e.min + 1));
  switch (e.kind) {
    case 'manuals': s.combatManuals += amount; return { kind: e.kind, amount, pity };
    case 'plating': s.materials ??= {}; s.materials.rigPlating = (s.materials.rigPlating ?? 0) + amount; return { kind: e.kind, amount, pity };
    case 'blank': s.blankTags[e.rarity!] += amount; return { kind: e.kind, rarity: e.rarity, amount, pity };
    case 'tags': { const h = pickHero(s, e.rarity!); heroOf(s, h.id).signatures += amount; return { kind: e.kind, rarity: e.rarity, heroId: h.id, amount, pity }; }
    case 'hero': {
      const h = pickHero(s, e.rarity!), st = heroOf(s, h.id);
      if (isRecruited(st)) { const n = UNLOCK_TAGS[h.rarity]; st.signatures += n; return { kind: 'hero', rarity: h.rarity, heroId: h.id, amount: n, pity, converted: true }; }
      st.stars = 1; st.step = 0;
      if (h.rarity === 'mythic') maybeTrigger(s, 'hero_apex', { heroId: h.id });
      log(s, `Sonar Relay contact: ${h.name}, ${h.title}, joins your command!`);
      return { kind: 'hero', rarity: h.rarity, heroId: h.id, amount: 1, pity };
    }
  }
}
/** A grant of BioTags for a random hero of one grade (drops from stages, hunts, freighters and the Directive). */
export function drawTags(s: GameState, r: Rarity, amount: number): string {
  const h = pickHero(s, r);
  heroOf(s, h.id).signatures += Math.max(0, Math.floor(amount));
  return h.id;
}
export type { HeroDef };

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
export const GEAR_FORGE_COST: FullResourceBag = { obsidian: 1500, ventgas: 1000, rations: 0, orichalcum: 150, isotope: 0 };
/** Abyssal Ore, Hydrothermal Gas and Abyssal Alloy to take a piece from `level` to `level + 1`. */
export function gearEnhanceCost(level: number): FullResourceBag {
  return { obsidian: Math.round(220 * Math.pow(1.05, level)), ventgas: Math.round(160 * Math.pow(1.05, level)), rations: 0, orichalcum: Math.round(24 * Math.pow(1.045, level)), isotope: 0 };
}
/** Pulse Filaments for the next Mastery star, and the enhancement level it needs. */
export const gearStarCost = (stars: number) => ({ filament: [20, 50, 120, 280, 600][stars] ?? Infinity, needLevel: (stars + 1) * 20 });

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

/** Reforge a Mastery star with Pulse Filaments. */
export function masterGear(state: GameState, heroId: string, slot: GearSlot): string | null {
  const h = state.heroes[heroId], g = h?.gear[slot];
  if (!h || !isRecruited(h) || !g) return 'Forge this piece first';
  if (g.stars >= GEAR_MAX_STARS) return 'Mastery is maxed';
  const c = gearStarCost(g.stars);
  if (g.level < c.needLevel) return `Enhance to +${c.needLevel} first`;
  if (state.relicEssence < c.filament) return `Need ${c.filament} Pulse Filaments`;
  state.relicEssence -= c.filament; g.stars++; state.stats.gearUpgrades++;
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

/** Swap every equipped piece between two recruited heroes in one move (a kit hand-over: nothing goes through the Armory). */
export function swapGear(state: GameState, a: string, b: string): string | null {
  const x = state.heroes[a], y = state.heroes[b];
  if (a === b) return 'Pick another hero';
  if (!x || !y || !isRecruited(x) || !isRecruited(y)) return 'Hero not recruited';
  if (!Object.keys(x.gear ?? {}).length && !Object.keys(y.gear ?? {}).length) return 'Neither hero wears any gear';
  const t = x.gear; x.gear = y.gear ?? {}; y.gear = t ?? {};
  return null;
}
/** Pin or unpin a hero as a favourite. */
export function toggleFav(state: GameState, id: string): boolean {
  const f = (state.favHeroes ??= []); const i = f.indexOf(id);
  if (i >= 0) f.splice(i, 1); else f.push(id);
  return i < 0;
}
export const isFav = (state: GameState, id: string) => !!state.favHeroes?.includes(id);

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
  /** Sortie Power % from Clearance promotions. */
  rankSortie: number;
}

export function heroStats(h: HeroState): HeroStats {
  const def = HERO_BY_ID[h.id];
  const lvl = 1 + 0.07 * (h.level - 1);
  // Each promotion: +5% Unit Attack and Defense (a save's old N stars map to the same multiplier at Rank N).
  const star = 1 + (STEP_STAT_PCT / 100) * (h.step ?? Math.max(0, (h.stars - 1) * 5));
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
    rankSortie: r1((h.step ?? 0) * STEP_SORTIE_PCT),
  };
}

/** % a hero adds to one of the fleet-wide sailing bonuses (gear plus the Sortie Skill). */
export function heroBonus(h: HeroState | null | undefined, kind: 'sublevel' | 'march' | 'gather' | 'salvage'): number {
  if (!h || !isRecruited(h) || !HERO_BY_ID[h.id]) return 0;
  const hs = heroStats(h);
  const gear = kind === 'sublevel' ? hs.gear.sublevel + hs.rankSortie : kind === 'march' ? hs.gear.speed : 0;
  return gear + (hs.trait.kind === kind ? hs.trait.pct : 0);
}

export function heroPower(h: HeroState): number {
  if (!isRecruited(h) || !HERO_BY_ID[h.id]) return 0;
  const s = heroStats(h);
  const g = s.gear.attack + s.gear.armor + s.gear.speed + s.gear.sublevel + s.rankSortie;
  return Math.round((s.attack + s.defense) * 12 + (s.specialty.attack + s.specialty.defense + s.specialty.hp + skillPct(h, 0) + s.trait.pct + g) * 60);
}
