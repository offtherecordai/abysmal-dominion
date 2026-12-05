/**
 * The four core troop types, trained at the Submarine Drydock and carried into battle by your submarines:
 * Hullguard, Spearhead, Diver and Goliath. The ids are the save format's troop classes (kept so older saves and
 * the game server stay compatible); the names and subtitles are what players see, and are the only names to use.
 */
export type TroopClass = 'ironclad' | 'rifleman' | 'sapper' | 'rally';
/** Roster order: Hullguard, Spearhead, Diver, Goliath. */
export const TROOP_CLASSES: readonly TroopClass[] = ['ironclad', 'rifleman', 'sapper', 'rally'];

export interface TroopDef {
  cls: TroopClass;
  name: string;
  /** The suit line under the name on unit cards, e.g. "Front Plate". */
  sub: string;
  short: string;
  role: string;
  blurb: string;
  /** Per-troop base stats at tier 1. */
  attack: number;
  defense: number;
  hp: number;
  /** Seconds per troop at tier 1. */
  trainTime: number;
  cost: { obsidian?: number; ventgas?: number; rations: number; orichalcum?: number };
  /** Kelp Rations consumed per troop per hour while docked or at sea. */
  upkeep: number;
  /** Class this troop deals bonus damage to. */
  strongVs?: TroopClass;
  /** Extra damage (0.5 = +50%) against Leviathans, Krakens and fortified positions: see ArmyModifiers.fortified. */
  siege?: number;
  /** Speed relative to a Spearhead (a fleet moves at its slowest troop's speed). */
  speed: number;
  /** Resources one troop hauls home from a node or a raid. */
  cargo: number;
  /** Submarine Drydock level that unlocks the class. */
  unlock: number;
}

/**
 * Counter triangle, plus the siege engine:
 *   Hullguards hold the frontline behind tower shields and crush Divers that try to slip past.
 *   Spearheads put armor-piercing pulse-lance fire through Hullguard plate from mid-range.
 *   Divers out-run the line on thruster packs and strike the Spearheads in the backline.
 *   Goliaths hit hardest of all and smash Leviathans and fortified positions; a Trench Kraken rally needs one.
 */
export const TROOPS: Record<TroopClass, TroopDef> = {
  sapper: {
    cls: 'sapper', name: 'Diver', sub: 'Thruster-Harness', short: 'Diver', role: 'Fast flanker',
    blurb: 'Sleek, lightweight assault divers built for speed. Multi-vane thruster packs carry them past the line to strike the enemy backline with twin harpoon-pistols.',
    attack: 12, defense: 8, hp: 38, trainTime: 3, speed: 1.35, cargo: 60, unlock: 1,
    cost: { obsidian: 30, ventgas: 40, rations: 45, orichalcum: 2 }, upkeep: 1, strongVs: 'rifleman',
  },
  rifleman: {
    cls: 'rifleman', name: 'Spearhead', sub: 'Tactical Weave', short: 'Spearhead', role: 'Ranged damage · armor-piercing',
    blurb: 'Agile sharpshooters in light, articulated tactical weave. They kneel to steady their spear-like pulse-lances and put precise, armor-piercing fire down from mid-range.',
    attack: 17, defense: 7, hp: 34, trainTime: 3, speed: 1, cargo: 18, unlock: 1,
    cost: { ventgas: 55, rations: 40, orichalcum: 2 }, upkeep: 1, strongVs: 'ironclad',
  },
  ironclad: {
    cls: 'ironclad', name: 'Hullguard', sub: 'Front Plate', short: 'Hullguard', role: 'Frontline tank',
    blurb: 'Bulky pressure-suit brawlers plated in salvaged brass and dark iron. Immovable: they hold the frontline and soak up punishment behind a massive tower shield.',
    attack: 9, defense: 16, hp: 62, trainTime: 4, speed: 0.85, cargo: 25, unlock: 1,
    cost: { obsidian: 60, rations: 40, orichalcum: 3 }, upkeep: 1.2,
    strongVs: 'sapper',
  },
  rally: {
    cls: 'rally', name: 'Goliath', sub: 'Heavy Scrap & Steel', short: 'Goliath', role: 'Heavy damage · siege',
    blurb: 'The walking siege engine: a towering exoskeleton twice the size of the rest, built to smash fortified positions and Leviathans with a thermal power-hammer. Needed to lead or join Trench Kraken rallies.',
    attack: 30, defense: 12, hp: 90, trainTime: 9, speed: 0.7, cargo: 20, unlock: 3,
    cost: { obsidian: 120, ventgas: 90, rations: 70, orichalcum: 10 }, upkeep: 2, siege: 0.5,
  },
};

/** Troop tier multipliers unlocked by Submarine Drydock level. */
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
/** A squad with every class present (older saves and data tables have no Goliaths). */
export const fullSquad = (s: Partial<Squad> | undefined): Squad => ({ ironclad: s?.ironclad ?? 0, rifleman: s?.rifleman ?? 0, sapper: s?.sapper ?? 0, rally: s?.rally ?? 0 });
export const squadSize = (s: Partial<Squad>) => (s.ironclad ?? 0) + (s.rifleman ?? 0) + (s.sapper ?? 0) + (s.rally ?? 0);
/** A fleet moves at the speed of its slowest troop. */
export const squadSpeed = (s: Partial<Squad>) => Math.min(...TROOP_CLASSES.filter((c) => (s[c] ?? 0) > 0).map((c) => TROOPS[c].speed), 2);
export const squadCargo = (s: Partial<Squad>) => TROOP_CLASSES.reduce((a, c) => a + (s[c] ?? 0) * TROOPS[c].cargo, 0);

export function pluralTroop(cls: TroopClass | string, count = 2): string {
  const d = TROOPS[cls as TroopClass];
  const base = d ? d.short : cls.charAt(0).toUpperCase() + cls.slice(1);
  return count === 1 ? base : `${base}s`;
}
