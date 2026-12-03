import type { TroopClass } from './troops';

export type Rarity = 'rare' | 'epic' | 'legendary';

export interface HeroDef {
  id: string;
  name: string;
  title: string;
  rarity: Rarity;
  /** Class this hero commands best (buff applies to that class). */
  specialty: TroopClass;
  baseAttack: number;
  baseDefense: number;
  /** Skill: % buff to specialty class stats, scaled by stars. */
  skill: { name: string; pctPerStar: number };
  sprite: string;
}

export const HEROES: HeroDef[] = [
  { id: 'varga', name: 'Commodore Varga', title: 'Warden of the Deep Gate', rarity: 'legendary', specialty: 'ironclad',
    baseAttack: 40, baseDefense: 70, skill: { name: 'Bulkhead Doctrine', pctPerStar: 4 }, sprite: 'hero_varga' },
  { id: 'isolde', name: 'Isolde Reyne', title: 'Pulse-Lance Markswoman', rarity: 'legendary', specialty: 'rifleman',
    baseAttack: 75, baseDefense: 35, skill: { name: 'Thermocline Volley', pctPerStar: 4 }, sprite: 'hero_isolde' },
  { id: 'okoro', name: 'Okoro Vance', title: 'Relic Sapper Chief', rarity: 'epic', specialty: 'sapper',
    baseAttack: 60, baseDefense: 40, skill: { name: 'Charge the Seams', pctPerStar: 3 }, sprite: 'hero_okoro' },
  { id: 'tamsin', name: 'Tamsin Hale', title: 'Dome Engineer', rarity: 'epic', specialty: 'ironclad',
    baseAttack: 35, baseDefense: 55, skill: { name: 'Rivet Wall', pctPerStar: 3 }, sprite: 'hero_tamsin' },
  { id: 'brack', name: 'Old Brack', title: 'Harpoon Veteran', rarity: 'rare', specialty: 'rifleman',
    baseAttack: 45, baseDefense: 25, skill: { name: 'Steady Line', pctPerStar: 2 }, sprite: 'hero_brack' },
  { id: 'nell', name: 'Nell Corrin', title: 'Mini-Sub Pilot', rarity: 'rare', specialty: 'sapper',
    baseAttack: 42, baseDefense: 28, skill: { name: 'Silent Running', pctPerStar: 2 }, sprite: 'hero_nell' },
];
export const HERO_BY_ID = Object.fromEntries(HEROES.map((h) => [h.id, h])) as Record<string, HeroDef>;

export const MAX_STARS = 6;
/** Shards required to go from star N to N+1 (index = current star). */
export const SHARDS_TO_STAR = [0, 10, 20, 40, 80, 150];
/** Duplicate pulls convert to shards. */
export const DUPLICATE_SHARDS: Record<Rarity, number> = { rare: 5, epic: 10, legendary: 20 };

/** Recruitment table for one Abyss Key pull. Legendary pity guaranteed at PITY. */
export const RECRUIT_RATES: Record<Rarity, number> = { rare: 0.78, epic: 0.19, legendary: 0.03 };
export const LEGENDARY_PITY = 40;

export type GearSlot = 'helm' | 'harpoon' | 'sigil';
export const GEAR_SLOTS: readonly GearSlot[] = ['helm', 'harpoon', 'sigil'];
export interface RelicGear { id: string; slot: GearSlot; name: string; attack: number; defense: number; level: number }

export const GEAR_TEMPLATES: Record<GearSlot, { name: string; attack: number; defense: number }> = {
  helm: { name: 'Brass Pressure Helm', attack: 4, defense: 14 },
  harpoon: { name: 'Orichalcum Harpoon', attack: 16, defense: 2 },
  sigil: { name: 'Obelisk Shard Sigil', attack: 8, defense: 8 },
};
