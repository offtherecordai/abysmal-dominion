/**
 * The fleet: four submarine classes commissioned at the Submarine Drydock. The ids are the save format's
 * troop classes (kept so older saves and the game server stay compatible); the names are what players see.
 */
export type TroopClass = 'ironclad' | 'rifleman' | 'sapper' | 'rally';
export const TROOP_CLASSES: readonly TroopClass[] = ['sapper', 'rifleman', 'ironclad', 'rally'];

export interface TroopDef {
  cls: TroopClass;
  name: string;
  short: string;
  role: string;
  blurb: string;
  /** Per-hull base stats at tier 1. */
  attack: number;
  defense: number;
  hp: number;
  /** Seconds per hull at tier 1. */
  trainTime: number;
  cost: { obsidian?: number; ventgas?: number; rations: number; orichalcum?: number };
  /** Kelp Rations consumed per hull per hour while docked or at sea. */
  upkeep: number;
  /** Class this sub deals bonus damage to. */
  strongVs?: TroopClass;
  /** Cruise speed relative to a Torpedo Striker (a fleet sails at its slowest hull's speed). */
  speed: number;
  /** Resources one hull hauls home from a node or a raid. */
  cargo: number;
  /** Submarine Drydock level that unlocks the class. */
  unlock: number;
}

/**
 * Counter triangle, plus a command ship:
 *   Trench Dreadnoughts soak the front and crush Bathyal Scouts that try to slip past.
 *   Torpedo Strikers punch anti-armour torpedoes through Dreadnought plating.
 *   Bathyal Scouts flank fast and wreck Strikers before they can reload.
 *   Abyssal Rally Vessels hang back as command subs: required to lead or join a Trench Kraken rally.
 */
export const TROOPS: Record<TroopClass, TroopDef> = {
  sapper: {
    cls: 'sapper', name: 'Bathyal Scout', short: 'Scout', role: 'Fast recon & cargo',
    blurb: 'Light sonar-skiff with an oversized cargo bay. Fastest hull in the fleet; best for gathering and flanking.',
    attack: 12, defense: 8, hp: 38, trainTime: 3, speed: 1.35, cargo: 60, unlock: 1,
    cost: { obsidian: 30, ventgas: 40, rations: 45, orichalcum: 2 }, upkeep: 1, strongVs: 'rifleman',
  },
  rifleman: {
    cls: 'rifleman', name: 'Torpedo Striker', short: 'Striker', role: 'Burst offense · anti-armor',
    blurb: 'Twin tube attack sub. Massive opening salvos that shred heavy plating.',
    attack: 17, defense: 7, hp: 34, trainTime: 3, speed: 1, cargo: 18, unlock: 1,
    cost: { ventgas: 55, rations: 40, orichalcum: 2 }, upkeep: 1, strongVs: 'ironclad',
  },
  ironclad: {
    cls: 'ironclad', name: 'Trench Dreadnought', short: 'Dreadnought', role: 'Heavy hull · frontline soak',
    blurb: 'Pressure-forged battleship. Holds the line and absorbs the enemy\'s first volleys.',
    attack: 9, defense: 16, hp: 62, trainTime: 4, speed: 0.85, cargo: 25, unlock: 1,
    cost: { obsidian: 60, rations: 40, orichalcum: 3 }, upkeep: 1.2,
    strongVs: 'sapper',
  },
  rally: {
    cls: 'rally', name: 'Abyssal Rally Vessel', short: 'Rally Vessel', role: 'Command sub · rallies',
    blurb: 'High-capacity command submarine with a covenant relay. Needed to lead or join Trench Kraken rallies.',
    attack: 8, defense: 14, hp: 80, trainTime: 9, speed: 0.95, cargo: 40, unlock: 3,
    cost: { obsidian: 120, ventgas: 90, rations: 70, orichalcum: 10 }, upkeep: 2,
  },
};

/** Hull tier multipliers unlocked by Submarine Drydock level. */
export const TROOP_TIERS = [
  { tier: 1, barracksLevel: 1, statMult: 1.0, costMult: 1.0 },
  { tier: 2, barracksLevel: 6, statMult: 1.45, costMult: 1.6 },
  { tier: 3, barracksLevel: 12, statMult: 2.05, costMult: 2.5 },
  { tier: 4, barracksLevel: 18, statMult: 2.9, costMult: 3.8 },
  { tier: 5, barracksLevel: 25, statMult: 4.1, costMult: 5.6 },
  { tier: 6, barracksLevel: 30, statMult: 5.8, costMult: 8.2 },
] as const;

export const COUNTER_BONUS = 0.5; // +50% damage vs the class you counter

export type Squad = Record<TroopClass, number>;
export const emptySquad = (): Squad => ({ ironclad: 0, rifleman: 0, sapper: 0, rally: 0 });
/** A squad with every class present (older saves and data tables have no Rally Vessels). */
export const fullSquad = (s: Partial<Squad> | undefined): Squad => ({ ironclad: s?.ironclad ?? 0, rifleman: s?.rifleman ?? 0, sapper: s?.sapper ?? 0, rally: s?.rally ?? 0 });
export const squadSize = (s: Partial<Squad>) => (s.ironclad ?? 0) + (s.rifleman ?? 0) + (s.sapper ?? 0) + (s.rally ?? 0);
/** A fleet sails at the speed of its slowest hull. */
export const squadSpeed = (s: Partial<Squad>) => Math.min(...TROOP_CLASSES.filter((c) => (s[c] ?? 0) > 0).map((c) => TROOPS[c].speed), 2);
export const squadCargo = (s: Partial<Squad>) => TROOP_CLASSES.reduce((a, c) => a + (s[c] ?? 0) * TROOPS[c].cargo, 0);

export function pluralTroop(cls: TroopClass | string, count = 2): string {
  const d = TROOPS[cls as TroopClass];
  const base = d ? d.short : cls.charAt(0).toUpperCase() + cls.slice(1);
  return count === 1 ? base : `${base}s`;
}
