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
  { id: 'thalassa', name: 'Thalassa Vey', title: 'Oracle of the Obelisk', rarity: 'mythic', specialty: 'sapper', baseAttack: 95, baseDefense: 60,
    skills: [{ name: 'Reactor Overcharge', kind: 'attack', pctPerLevel: 4 }, { name: 'Pressure Veil', kind: 'defense', pctPerLevel: 3 }], sprite: 'hero_thalassa' },
  { id: 'varga', name: 'Commodore Varga', title: 'Warden of the Deep Gate', rarity: 'mythic', specialty: 'ironclad', baseAttack: 55, baseDefense: 100,
    skills: [{ name: 'Bulkhead Doctrine', kind: 'defense', pctPerLevel: 4 }, { name: 'Anchor Stance', kind: 'hp', pctPerLevel: 3 }], sprite: 'hero_varga' },
  { id: 'isolde', name: 'Isolde Reyne', title: 'Pulse-Lance Markswoman', rarity: 'mythic', specialty: 'rifleman', baseAttack: 100, baseDefense: 50,
    skills: [{ name: 'Thermocline Volley', kind: 'attack', pctPerLevel: 4 }, { name: 'Sonar Lock', kind: 'attack', pctPerLevel: 2 }], sprite: 'hero_isolde' },
  { id: 'okoro', name: 'Okoro Vance', title: 'Relic Sapper Chief', rarity: 'epic', specialty: 'sapper', baseAttack: 62, baseDefense: 42,
    skills: [{ name: 'Charge the Seams', kind: 'attack', pctPerLevel: 3 }, { name: 'Ballast Drop', kind: 'hp', pctPerLevel: 2 }], sprite: 'hero_okoro' },
  { id: 'tamsin', name: 'Tamsin Hale', title: 'Dome Engineer', rarity: 'epic', specialty: 'ironclad', baseAttack: 38, baseDefense: 64,
    skills: [{ name: 'Rivet Wall', kind: 'defense', pctPerLevel: 3 }, { name: 'Field Welding', kind: 'hp', pctPerLevel: 2 }], sprite: 'hero_tamsin' },
  { id: 'corvin', name: 'Corvin Ashby', title: 'Harpoon Duelist', rarity: 'epic', specialty: 'rifleman', baseAttack: 66, baseDefense: 34,
    skills: [{ name: 'Barbed Line', kind: 'attack', pctPerLevel: 3 }, { name: 'Quickdraw', kind: 'attack', pctPerLevel: 2 }], sprite: 'hero_corvin' },
  { id: 'brack', name: 'Old Brack', title: 'Harpoon Veteran', rarity: 'rare', specialty: 'rifleman', baseAttack: 45, baseDefense: 25,
    skills: [{ name: 'Steady Line', kind: 'attack', pctPerLevel: 2 }, { name: 'Old Scars', kind: 'hp', pctPerLevel: 1 }], sprite: 'hero_brack' },
  { id: 'nell', name: 'Nell Corrin', title: 'Mini-Sub Pilot', rarity: 'rare', specialty: 'sapper', baseAttack: 42, baseDefense: 28,
    skills: [{ name: 'Silent Running', kind: 'attack', pctPerLevel: 2 }, { name: 'Hull Patch', kind: 'defense', pctPerLevel: 1 }], sprite: 'hero_nell' },
  { id: 'hask', name: 'Hask Morrow', title: 'Pressure-Suit Brawler', rarity: 'rare', specialty: 'ironclad', baseAttack: 34, baseDefense: 44,
    skills: [{ name: 'Iron Lung', kind: 'hp', pctPerLevel: 2 }, { name: 'Shoulder Check', kind: 'defense', pctPerLevel: 1 }], sprite: 'hero_hask' },
  { id: 'sigrun', name: 'Sigrun Hollow', title: 'Abyssal Bulwark', rarity: 'mythic', specialty: 'ironclad', baseAttack: 62, baseDefense: 104,
    skills: [{ name: 'Crushdepth Aegis', kind: 'defense', pctPerLevel: 4 }, { name: 'Unbroken Seal', kind: 'hp', pctPerLevel: 4 }], sprite: 'hero_sigrun' },
  { id: 'kaelen', name: 'Kaelen Drift', title: 'Leviathan Hunter', rarity: 'mythic', specialty: 'rifleman', baseAttack: 108, baseDefense: 46,
    skills: [{ name: 'Harpoon Storm', kind: 'attack', pctPerLevel: 5 }, { name: 'Trophy Hide', kind: 'hp', pctPerLevel: 2 }], sprite: 'hero_kaelen' },
  { id: 'rhoswen', name: 'Rhoswen Pike', title: 'Vent Saboteur', rarity: 'epic', specialty: 'sapper', baseAttack: 68, baseDefense: 36,
    skills: [{ name: 'Gas Lantern Trap', kind: 'attack', pctPerLevel: 3 }, { name: 'Smoke the Line', kind: 'defense', pctPerLevel: 2 }], sprite: 'hero_rhoswen' },
  { id: 'dax', name: 'Dax Ferro', title: 'Foundry Sergeant', rarity: 'epic', specialty: 'ironclad', baseAttack: 44, baseDefense: 62,
    skills: [{ name: 'Hammer Drill', kind: 'attack', pctPerLevel: 2 }, { name: 'Molten Plate', kind: 'defense', pctPerLevel: 3 }], sprite: 'hero_dax' },
  { id: 'pim', name: 'Pim Lacey', title: 'Kelp-Forest Scout', rarity: 'rare', specialty: 'rifleman', baseAttack: 40, baseDefense: 30,
    skills: [{ name: 'Spotter', kind: 'attack', pctPerLevel: 2 }, { name: 'Camouflage', kind: 'defense', pctPerLevel: 1 }], sprite: 'hero_pim' },
  { id: 'oona', name: 'Oona Swale', title: 'Salvage Diver', rarity: 'rare', specialty: 'sapper', baseAttack: 38, baseDefense: 32,
    skills: [{ name: 'Scrap Charges', kind: 'attack', pctPerLevel: 2 }, { name: 'Air Reserve', kind: 'hp', pctPerLevel: 1 }], sprite: 'hero_oona' },
];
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

// ---------------- Relic Gear ----------------
export type GearSlot = 'helm' | 'harpoon' | 'cuirass' | 'sigil';
export const GEAR_SLOTS: readonly GearSlot[] = ['helm', 'harpoon', 'cuirass', 'sigil'];
export const GEAR_GRADES = ['Salvage', 'Brass', 'Orichalcum', 'Relic', 'Mythic'] as const;
export const GEAR_MAX_LEVEL = 10;
export interface GearPiece { grade: number; level: number }
export const GEAR_BASE: Record<GearSlot, { name: string; attack: number; defense: number }> = {
  helm: { name: 'Pressure Helm', attack: 4, defense: 14 },
  harpoon: { name: 'Relic Harpoon', attack: 18, defense: 2 },
  cuirass: { name: 'Ballast Cuirass', attack: 2, defense: 18 },
  sigil: { name: 'Obelisk Sigil', attack: 9, defense: 9 },
};
/** Each grade multiplies stats — Mythic gear is where spenders pull visibly ahead. */
export const GRADE_MULT = [1, 1.8, 3.2, 5.6, 9.5];
