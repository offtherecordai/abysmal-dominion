import type { TroopClass } from './troops';

export type Rarity = 'rare' | 'epic' | 'mythic';
export type SkillKind = 'attack' | 'defense' | 'hp';

export interface HeroSkill { name: string; kind: SkillKind; /** % to specialty class per skill level */ pctPerLevel: number }

export interface HeroDef {
  id: string;
  name: string;
  title: string;
  rarity: Rarity;
  specialty: TroopClass;
  baseAttack: number;
  baseDefense: number;
  skills: [HeroSkill, HeroSkill];
  sprite: string;
}

export const HEROES: HeroDef[] = [
  // ---- Mythic ----
  { id: 'caspian', name: 'Caspian "Volt" Mako', title: 'Tidecaller of the Trench', rarity: 'mythic', specialty: 'rifleman', baseAttack: 104, baseDefense: 48,
    skills: [{ name: 'Riptide Trident', kind: 'attack', pctPerLevel: 5 }, { name: 'Bioluminous Surge', kind: 'attack', pctPerLevel: 2 }], sprite: 'hero_caspian_mako.jpg' },
  { id: 'korrath', name: 'Korrath "Trench-Eye" Vane', title: 'Herald of the Deep', rarity: 'mythic', specialty: 'sapper', baseAttack: 95, baseDefense: 60,
    skills: [{ name: 'Abyssal Rupture', kind: 'attack', pctPerLevel: 4 }, { name: 'Chitin Shell', kind: 'defense', pctPerLevel: 3 }], sprite: 'hero_korrath_vane.jpg' },
  { id: 'gideon', name: 'Lord Gideon "Dreadnought" Ward', title: 'Knight of the Drowned Order', rarity: 'mythic', specialty: 'ironclad', baseAttack: 58, baseDefense: 102,
    skills: [{ name: 'Drowned Oath', kind: 'defense', pctPerLevel: 4 }, { name: 'Tower Shield', kind: 'hp', pctPerLevel: 4 }], sprite: 'hero_gideon_ward.jpg' },
  // ---- Epic ----
  { id: 'mara', name: 'Mara "Twin-Bolt" Vance', title: 'Harpoon Markswoman', rarity: 'epic', specialty: 'rifleman', baseAttack: 66, baseDefense: 34,
    skills: [{ name: 'Barbed Bolt', kind: 'attack', pctPerLevel: 3 }, { name: 'Steady Crank', kind: 'attack', pctPerLevel: 2 }], sprite: 'hero_mara_vance.jpg' },
  { id: 'silas', name: 'Silas "Plague-Bell" Crowe', title: 'Lantern Plague-Diver', rarity: 'epic', specialty: 'sapper', baseAttack: 64, baseDefense: 40,
    skills: [{ name: 'Gas Lantern', kind: 'attack', pctPerLevel: 3 }, { name: 'Miasma Veil', kind: 'defense', pctPerLevel: 2 }], sprite: 'hero_silas_crowe.jpg' },
  { id: 'soren', name: 'Soren "Gloom" Hale', title: 'Deep-Suit Warden', rarity: 'epic', specialty: 'ironclad', baseAttack: 42, baseDefense: 63,
    skills: [{ name: 'Reinforced Plating', kind: 'defense', pctPerLevel: 3 }, { name: 'Sealed Suit', kind: 'hp', pctPerLevel: 2 }], sprite: 'hero_soren_hale.jpg' },
  // ---- Rare ----
  { id: 'rory', name: 'Rory "Cinder" Shaw', title: 'Harpoon Scrapper', rarity: 'rare', specialty: 'rifleman', baseAttack: 45, baseDefense: 25,
    skills: [{ name: 'Steady Line', kind: 'attack', pctPerLevel: 2 }, { name: 'Wrench Tough', kind: 'hp', pctPerLevel: 1 }], sprite: 'hero_rory_shaw.jpg' },
  { id: 'orin', name: 'Orin "Kelp-Ghost" Moss', title: 'Kelp-Forest Salvager', rarity: 'rare', specialty: 'sapper', baseAttack: 41, baseDefense: 30,
    skills: [{ name: 'Anchor Charge', kind: 'attack', pctPerLevel: 2 }, { name: 'Kelp Camouflage', kind: 'defense', pctPerLevel: 1 }], sprite: 'hero_orin_moss.jpg' },
  { id: 'bram', name: 'Bram "Bedrock" Krag', title: 'Drill-Suit Brawler', rarity: 'rare', specialty: 'ironclad', baseAttack: 34, baseDefense: 44,
    skills: [{ name: 'Iron Lung', kind: 'hp', pctPerLevel: 2 }, { name: 'Hammer Drill', kind: 'defense', pctPerLevel: 1 }], sprite: 'hero_bram_krag.jpg' },
];

/**
 * Heroes retired when the roster was replaced. Saves that still hold one are converted
 * to the new hero of the same rarity and troop class (see core/save.ts).
 */
export const RETIRED_HEROES: Record<string, string> = {
  thalassa: 'korrath', varga: 'gideon', isolde: 'caspian', sigrun: 'gideon', kaelen: 'caspian',
  okoro: 'silas', rhoswen: 'silas', tamsin: 'soren', dax: 'soren', corvin: 'mara',
  brack: 'rory', pim: 'rory', nell: 'orin', oona: 'orin', hask: 'bram',
};
export const STARTER_HERO = 'rory';
export const HERO_BY_ID = Object.fromEntries(HEROES.map((h) => [h.id, h])) as Record<string, HeroDef>;

export const MAX_STARS = 5;
/** Shards to go from star N to N+1 (index = current star; 0 = summon). */
export const SHARDS_TO_STAR = [10, 15, 30, 60, 120];
export const DUPLICATE_SHARDS: Record<Rarity, number> = { rare: 4, epic: 10, mythic: 25 };
export const MAX_SKILL_LEVEL = 5;
export const SKILL_MANUAL_COST = [0, 5, 15, 40, 100]; // index = current level

/** Published odds (shown in UI — required by App Store / Google Play / several regions). */
export type KeyType = 'silver' | 'gold';
export const KEY_ODDS: Record<KeyType, Record<Rarity, number>> = {
  silver: { rare: 0.88, epic: 0.115, mythic: 0.005 },
  gold: { rare: 0, epic: 0.88, mythic: 0.12 },
};
/** Silver: guaranteed Epic every 10 pulls. Gold: guaranteed Mythic by pull 30. */
export const PITY = { silverEpic: 10, goldMythic: 30 } as const;

// ---------------- Relic Gear (deep-sea diving equipment) ----------------
export type GearSlot = 'helm' | 'harpoon' | 'exosuit' | 'rebreather';
export const GEAR_SLOTS: readonly GearSlot[] = ['helm', 'harpoon', 'exosuit', 'rebreather'];
/** Saves and clients from before the diving-gear rename still use these slot names. */
export const LEGACY_GEAR_SLOT: Record<string, GearSlot> = { cuirass: 'exosuit', sigil: 'rebreather' };

/**
 * Two upgrade tracks per piece:
 * - Enhancement level +1..+100 (Orichalcum salvage ore): raises raw stats; the frame tier and glow follow it.
 * - Mastery stars 0..5★ (Essence Stones from Leviathans & Trench Krakens): multiplies the piece's stats.
 */
export interface GearPiece { level: number; stars: number }
export const GEAR_MAX_LEVEL = 100;
export const GEAR_MAX_STARS = 5;
export const MASTERY_PCT_PER_STAR = 20;
export const GEAR_TIERS = [
  { name: 'Standard Alloy', from: 1 },
  { name: 'Reinforced Cobalt', from: 25 },
  { name: 'Deep-Sea Orichalcum', from: 50 },
  { name: 'Abyssal Mythic', from: 75 },
] as const;
/** 1-4 for a piece at this enhancement level. */
export const gearTier = (level: number) => (level >= 75 ? 4 : level >= 50 ? 3 : level >= 25 ? 2 : 1);

export type GearStatKey = 'attack' | 'defense' | 'lethality' | 'piercing' | 'health' | 'armor' | 'capacity';
export const GEAR_STAT_LABEL: Record<GearStatKey, string> = {
  attack: 'Attack', defense: 'Defense', lethality: 'Lethality', piercing: 'Piercing', health: 'Health', armor: 'Pressure Armor', capacity: 'Expedition Capacity',
};
/** Stats that are percentages (army-wide while the hero leads); the rest are flat hero stats. */
export const GEAR_PCT_STATS: ReadonlySet<GearStatKey> = new Set(['lethality', 'piercing', 'health', 'capacity']);
export interface GearDef { name: string; label: string; stats: [GearStatKey, number, number][] }
/** Per slot: two stats as [stat, value at +1, extra per level]. */
export const GEAR_DEFS: Record<GearSlot, GearDef> = {
  helm: { name: 'Pressure Helm', label: 'Helm', stats: [['lethality', 0.2, 0.12], ['attack', 3, 1.6]] },
  harpoon: { name: 'Relic Harpoon', label: 'Harpoon', stats: [['attack', 5, 2.4], ['piercing', 0.2, 0.1]] },
  exosuit: { name: 'Abyssal Exosuit', label: 'Exosuit', stats: [['health', 0.3, 0.15], ['armor', 5, 2.4]] },
  rebreather: { name: 'Closed-Loop Rebreather', label: 'Rebreather', stats: [['defense', 4, 1.8], ['capacity', 0.2, 0.1]] },
};
