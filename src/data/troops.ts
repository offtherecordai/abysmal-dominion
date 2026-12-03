export type TroopClass = 'ironclad' | 'rifleman' | 'sapper';
export const TROOP_CLASSES: readonly TroopClass[] = ['ironclad', 'rifleman', 'sapper'];

export interface TroopDef {
  cls: TroopClass;
  name: string;
  role: string;
  /** Per-unit base stats at tier 1. */
  attack: number;
  defense: number;
  hp: number;
  /** Seconds per unit at tier 1. */
  trainTime: number;
  cost: { obsidian?: number; ventgas?: number; rations: number; orichalcum?: number };
  /** Rations consumed per unit per hour while alive. */
  upkeep: number;
  /** Class this troop deals bonus damage to. */
  strongVs: TroopClass;
  sprite: string;
}

/**
 * Counter triangle:
 *   Ironclads  hold the line and crush Sappers trying to slip past.
 *   Riflemen   harpoons and pulse rounds punch through Ironclad plate.
 *   Sappers    flank the line and wreck exposed Riflemen.
 */
export const TROOPS: Record<TroopClass, TroopDef> = {
  ironclad: {
    cls: 'ironclad', name: 'Diving-Suit Ironclad', role: 'Frontline',
    attack: 9, defense: 16, hp: 60, trainTime: 3,
    cost: { obsidian: 60, rations: 40, orichalcum: 2 }, upkeep: 1, strongVs: 'sapper', sprite: 'ironclad',
  },
  rifleman: {
    cls: 'rifleman', name: 'Harpoon & Pulse Rifleman', role: 'Ranged marksman',
    attack: 16, defense: 7, hp: 34, trainTime: 3,
    cost: { ventgas: 55, rations: 40, orichalcum: 2 }, upkeep: 1, strongVs: 'ironclad', sprite: 'rifleman',
  },
  sapper: {
    cls: 'sapper', name: 'Mini-Sub / Relic Sapper', role: 'Flanker',
    attack: 14, defense: 9, hp: 42, trainTime: 4,
    cost: { obsidian: 30, ventgas: 40, rations: 45, orichalcum: 4 }, upkeep: 1.2, strongVs: 'rifleman', sprite: 'sapper',
  },
};

/** Tier multipliers unlocked by Barracks level. */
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
export const emptySquad = (): Squad => ({ ironclad: 0, rifleman: 0, sapper: 0 });
export const squadSize = (s: Squad) => s.ironclad + s.rifleman + s.sapper;

export function pluralTroop(cls: TroopClass | string, count = 2): string {
  if (cls === 'rifleman') return count === 1 ? 'Rifleman' : 'Riflemen';
  const base = cls.charAt(0).toUpperCase() + cls.slice(1);
  return count === 1 ? base : `${base}s`;
}
