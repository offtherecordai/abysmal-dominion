import { SAVE_VERSION, newGame, type GameState, type HeroState } from './state';
import { GEAR_MAX_LEVEL, GEAR_SLOTS, HERO_BY_ID, LEGACY_GEAR_SLOT, RETIRED_HEROES, STARTER_HERO, type GearPiece, type GearSlot } from '../data/heroes';

const KEY = 'abysmal-dominion.save';

/** Storage is abstracted so the same code serves browser localStorage, tests, or a cloud save API. */
export interface SaveStore { get(key: string): string | null; set(key: string, value: string): void; remove(key: string): void }

export const browserStore = (): SaveStore | null => {
  try {
    const ls = globalThis.localStorage;
    ls.getItem('__probe');
    return { get: (k) => ls.getItem(k), set: (k, v) => ls.setItem(k, v), remove: (k) => ls.removeItem(k) };
  } catch { return null; }
};

export function serialize(state: GameState): string { return JSON.stringify(state); }

export function deserialize(json: string): GameState | null {
  try {
    const s = JSON.parse(json) as GameState;
    if (!s || typeof s !== 'object' || s.version !== SAVE_VERSION) return null;
    return migrateHeroes(migrate(s));
  } catch { return null; }
}

/** Keep the best of two copies of one hero: higher stars/level wins, shards add up, best skills and gear are kept. */
function mergeHero(a: HeroState, b: HeroState, id: string): HeroState {
  const [win, lose] = a.stars > b.stars || (a.stars === b.stars && a.level >= b.level) ? [a, b] : [b, a];
  const gear = { ...lose.gear };
  for (const [slot, piece] of Object.entries(win.gear)) {
    const other = gear[slot as keyof typeof gear];
    if (!other || !piece || piece.level > other.level || (piece.level === other.level && piece.stars >= other.stars)) gear[slot as keyof typeof gear] = piece;
  }
  return { ...win, id, shards: win.shards + lose.shards, skills: [Math.max(win.skills[0], lose.skills[0]), Math.max(win.skills[1], lose.skills[1])], gear };
}

/**
 * Saves from before the diving-gear rework: Cuirass/Sigil become Exosuit/Rebreather, and the old
 * grade (0-4) + level (0-10) become an enhancement level (+1..+100). Mastery stars start at 0.
 */
function migrateGear(gear: Record<string, unknown> | undefined): HeroState['gear'] {
  const out: HeroState['gear'] = {};
  for (const [k, raw] of Object.entries(gear ?? {})) {
    const slot = (LEGACY_GEAR_SLOT[k] ?? k) as GearSlot;
    if (!GEAR_SLOTS.includes(slot) || !raw || typeof raw !== 'object') continue;
    const o = raw as Partial<GearPiece> & { grade?: number };
    const piece: GearPiece = typeof o.grade === 'number'
      ? { level: Math.max(1, Math.min(GEAR_MAX_LEVEL, o.grade * 20 + (o.level ?? 0) * 2)), stars: 0 }
      : { level: Math.max(1, Math.min(GEAR_MAX_LEVEL, o.level ?? 1)), stars: Math.max(0, Math.min(5, o.stars ?? 0)) };
    const prev = out[slot];
    if (!prev || piece.level > prev.level) out[slot] = piece;
  }
  return out;
}

/** Saves from before the hero roster was replaced: convert retired heroes to their replacements. */
export function migrateHeroes(s: GameState): GameState {
  const heroes: Record<string, HeroState> = {};
  for (const [oldId, h] of Object.entries(s.heroes ?? {})) {
    const id = HERO_BY_ID[oldId] ? oldId : RETIRED_HEROES[oldId];
    if (!id || !HERO_BY_ID[id]) continue;
    const moved = { ...h, id, gear: migrateGear(h.gear as Record<string, unknown>) };
    heroes[id] = heroes[id] ? mergeHero(heroes[id], moved, id) : moved;
  }
  if (!Object.values(heroes).some((h) => h.stars > 0)) heroes[STARTER_HERO] = { ...newGame(s.createdAt).heroes[STARTER_HERO], ...heroes[STARTER_HERO], stars: 1 };
  const marches = (s.marches ?? []).map((m) => (m.heroId && !HERO_BY_ID[m.heroId] ? { ...m, heroId: RETIRED_HEROES[m.heroId] ?? null } : m));
  return { ...s, heroes, marches };
}

/** Saves from before "Beasts" became "Sea Monsters": move the renamed stat, daily quest and march targets over. */
function migrateSeaMonsters(s: GameState): GameState {
  type Old = Partial<Record<'beastsKilled' | 'monstersKilled', number>>;
  const moveStat = <T extends object>(stats: T | undefined): T | undefined => {
    const o = stats as (T & Old) | undefined;
    if (!o || o.beastsKilled === undefined) return stats;
    const { beastsKilled, ...rest } = o;
    return { ...rest, monstersKilled: (o.monstersKilled ?? 0) + beastsKilled } as T;
  };
  return {
    ...s,
    stats: moveStat(s.stats)!,
    daily: s.daily && { ...s.daily, base: moveStat(s.daily.base)!, claimed: (s.daily.claimed ?? []).map((id) => (id === 'd_beast' ? 'd_monster' : id)) },
    marches: (s.marches ?? []).map((m) => ((m.target?.type as string) === 'beast' ? { ...m, target: { ...m.target, type: 'monster' as const } } : m)),
  };
}

/** Older worlds: the player's covenant was gold and one rival shared its name with the Leviathans. */
function migrateWorldLook(s: GameState): GameState {
  const w = s.world; if (!w?.playerAlliance) return s;
  const playerAlliance = w.playerAlliance.color === '#e0b54a' ? { ...w.playerAlliance, color: '#19d3ff' } : w.playerAlliance;
  const alliances = (w.alliances ?? []).map((a) => (a.id === 'tdl' && a.name === 'Tidal Leviathans' ? { ...a, name: 'Tidal Reavers', color: '#3dc48a' } : a));
  return { ...s, world: { ...w, playerAlliance, alliances } };
}

/** Saves from the seconds-of-beam battery (0-60): carry it over as Charge (0-120). */
function migrateCharge(s: GameState): GameState {
  const o = s as GameState & { battery?: number };
  if (typeof o.battery !== 'number') return s;
  const { battery, ...rest } = o;
  return typeof o.charge === 'number' ? (rest as GameState) : ({ ...rest, charge: Math.max(0, Math.min(120, Math.round(battery * 2))) } as GameState);
}

/** Fill any fields added after a save was written. */
function migrate(old: GameState): GameState {
  const s = migrateCharge(migrateWorldLook(migrateSeaMonsters(old)));
  const base = newGame(s.createdAt);
  return { ...base, ...s, introSeen: (s as Partial<GameState>).introSeen ?? true, pvp: { ...base.pvp, ...((s as Partial<GameState>).pvp ?? { peaceUntil: s.now + 3 * 86_400_000 }) }, plots: { ...base.plots, ...s.plots }, research: { ...base.research, ...s.research }, stats: { ...base.stats, ...s.stats } };
}

export function load(store: SaveStore | null, key = KEY): GameState | null {
  const raw = store?.get(key);
  return raw ? deserialize(raw) : null;
}
export function save(store: SaveStore | null, state: GameState, key = KEY) {
  try { store?.set(key, serialize(state)); } catch { /* quota / private mode — keep playing */ }
}
export function wipe(store: SaveStore | null) { try { store?.remove(KEY); } catch { /* ignore */ } }
