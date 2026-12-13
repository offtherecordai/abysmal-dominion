/**
 * The Sub-Level Push's saved state and its repair for older saves. Kept free of game-logic imports so the save
 * format (core/state.ts, core/save.ts) and the grant code can use it without import cycles; the rules are in
 * core/sublevel.ts.
 */
import { GEAR_SLOTS } from '../data/heroes';
import type { GameState } from './state';

/** Same as core/heroes.ts ARMORY_MAX (kept here to avoid an import cycle). */
const ARMORY_CAP = 40;

export const SLOTS = 5;

export interface SalvageLoot { heroXp: number; expManuals: number; blueprints: number; bag: Record<string, number>; /** BioTags (rare blank tags), fractional until claimed. */ tags?: number }
export interface SublevelState {
  /** Deepest stage cleared (global numbering: 21 is 2-1). */
  stage: number;
  /** When the Idle Salvage Pod last started filling. */
  idleSince: number;
  /** The saved formation: 5 slots, 0-1 frontline and 2-4 backline; '' is an empty slot. */
  heroes: string[];
  /** Battles fought: seeds the next one. */
  tries: number;
  /** Fast Salvage used today (the first is free). */
  fast: { day: number; count: number };
  /** Salvage already earned at an earlier, lower stage, waiting in the pod: minutes counted toward the 12 h cap. */
  bank: { minutes: number; loot: SalvageLoot };
  /** Depth Milestones claimed, by stage, on each track. */
  miles: { free: number[]; pass: number[] };
  /** The Deep-Sea Pass (one-time purchase) unlocks the second milestone track. */
  pass: boolean;
  /** Losses in a row on the next boss node: drives the gentle "Upgrade Squad" hint. */
  lost: { g: number; n: number };
  /** Sortie Skill level by hero (1 when missing). */
  skills: Record<string, number>;
  /** Sortie Manuals (level Sortie Skills) and Gear Blueprints (forge gear). */
  manuals: number;
  blueprints: number;
  /** Gear Chests opened so far: picks the next chest's slot in turn. */
  chests: number;
}

const emptyLoot = (): SalvageLoot => ({ heroXp: 0, expManuals: 0, blueprints: 0, bag: {} });
export function newSublevel(now: number): SublevelState {
  return { stage: 0, idleSince: now, heroes: ['', '', '', '', ''], tries: 0, fast: { day: -1, count: 0 }, bank: { minutes: 0, loot: emptyLoot() }, miles: { free: [], pass: [] }, pass: false, lost: { g: 0, n: 0 }, skills: {}, manuals: 0, blueprints: 0, chests: 0 };
}

/** Bring an older or partial save up to the current shape (the old 3-hero vanguard becomes the first three slots). */
export function normalizeSublevel(raw: Partial<SublevelState> | undefined, now: number): SublevelState {
  const base = newSublevel(now);
  const e = { ...base, ...(raw ?? {}) } as SublevelState;
  const heroes = Array.isArray(e.heroes) ? e.heroes.map((h) => (typeof h === 'string' ? h : '')) : [];
  e.heroes = Array.from({ length: SLOTS }, (_, i) => heroes[i] ?? '');
  e.stage = Math.max(0, Math.floor(Number(e.stage) || 0));
  e.idleSince = Number.isFinite(e.idleSince) ? e.idleSince : now;
  e.tries = Math.max(0, Math.floor(Number(e.tries) || 0));
  e.fast = { day: e.fast?.day ?? -1, count: e.fast?.count ?? 0 };
  e.bank = { minutes: e.bank?.minutes ?? 0, loot: { ...emptyLoot(), ...(e.bank?.loot ?? {}), bag: { ...(e.bank?.loot?.bag ?? {}) } } };
  e.miles = { free: [...(e.miles?.free ?? [])], pass: [...(e.miles?.pass ?? [])] };
  e.pass = !!e.pass;
  e.lost = { g: e.lost?.g ?? 0, n: e.lost?.n ?? 0 };
  e.skills = { ...(e.skills ?? {}) };
  e.manuals = Math.max(0, Math.floor(Number(e.manuals) || 0));
  e.blueprints = Math.max(0, Math.floor(Number(e.blueprints) || 0));
  e.chests = Math.max(0, Math.floor(Number(e.chests) || 0));
  return e;
}
/** The sublevel state, repaired in place if a save or server copy left something out. */
export function exp(s: GameState): SublevelState {
  const e = s.sublevel as Partial<SublevelState>;
  if (!e || !Array.isArray(e.heroes) || e.heroes.length !== SLOTS || !e.bank || !e.miles || !e.fast || !e.lost || !e.skills) s.sublevel = normalizeSublevel(e, s.now);
  return s.sublevel;
}

/** A Gear Chest: an Armory piece of the given level; slots come round in turn (helm, harpoon, exo-suit, rebreather). */
export function openGearChest(s: GameState, level: number) {
  const e = exp(s);
  const slot = GEAR_SLOTS[e.chests % GEAR_SLOTS.length];
  e.chests++;
  if (s.armory.length >= ARMORY_CAP) { s.relicEssence += Math.round(level / 2); return; }
  s.armory.push({ id: `gear_${s.now.toString(36)}_${e.chests}_${s.armory.length}`, slot, level: Math.max(1, Math.min(100, Math.round(level))), stars: 0 });
}
