import type { ResourceBag } from './resources';

export type ResearchEffect =
  | { kind: 'production'; pct: number }         // all resource production
  | { kind: 'buildSpeed'; pct: number }
  | { kind: 'researchSpeed'; pct: number }
  | { kind: 'trainSpeed'; pct: number }
  | { kind: 'troopAttack'; pct: number }
  | { kind: 'troopDefense'; pct: number }
  | { kind: 'troopHp'; pct: number }
  | { kind: 'marchCapacity'; pct: number }
  | { kind: 'storage'; pct: number };

export interface ResearchDef {
  id: string;
  name: string;
  branch: 'Economy' | 'Military' | 'Expedition';
  description: string;
  maxLevel: number;
  baseCost: ResourceBag;
  costGrowth: number;
  baseTime: number;
  timeGrowth: number;
  /** Effect per level. */
  effect: ResearchEffect;
  archiveLevel: number;
  requires?: { id: string; level: number }[];
}

export const RESEARCH: ResearchDef[] = [
  { id: 'thermal_tapping', name: 'Thermal Tapping', branch: 'Economy', description: '+4% resource production per level.',
    maxLevel: 10, baseCost: { obsidian: 300, ventgas: 300 }, costGrowth: 1.6, baseTime: 120, timeGrowth: 1.55,
    effect: { kind: 'production', pct: 4 }, archiveLevel: 1 },
  { id: 'caisson_masonry', name: 'Caisson Masonry', branch: 'Economy', description: '+5% build speed per level.',
    maxLevel: 10, baseCost: { obsidian: 500, orichalcum: 40 }, costGrowth: 1.65, baseTime: 180, timeGrowth: 1.55,
    effect: { kind: 'buildSpeed', pct: 5 }, archiveLevel: 1 },
  { id: 'glyph_decoding', name: 'Glyph Decoding', branch: 'Economy', description: '+5% research speed per level.',
    maxLevel: 10, baseCost: { ventgas: 400, orichalcum: 60 }, costGrowth: 1.65, baseTime: 200, timeGrowth: 1.55,
    effect: { kind: 'researchSpeed', pct: 5 }, archiveLevel: 2, requires: [{ id: 'thermal_tapping', level: 2 }] },
  { id: 'pressure_vaults', name: 'Pressure Vaults', branch: 'Economy', description: '+8% storage per level.',
    maxLevel: 10, baseCost: { obsidian: 600 }, costGrowth: 1.55, baseTime: 150, timeGrowth: 1.5,
    effect: { kind: 'storage', pct: 8 }, archiveLevel: 2 },
  { id: 'drill_regimen', name: 'Drill Regimen', branch: 'Military', description: '+5% training speed per level.',
    maxLevel: 10, baseCost: { rations: 500, ventgas: 300 }, costGrowth: 1.6, baseTime: 180, timeGrowth: 1.55,
    effect: { kind: 'trainSpeed', pct: 5 }, archiveLevel: 1 },
  { id: 'harpoon_rifling', name: 'Harpoon Rifling', branch: 'Military', description: '+3% troop attack per level.',
    maxLevel: 10, baseCost: { ventgas: 600, orichalcum: 80 }, costGrowth: 1.7, baseTime: 300, timeGrowth: 1.6,
    effect: { kind: 'troopAttack', pct: 3 }, archiveLevel: 2, requires: [{ id: 'drill_regimen', level: 1 }] },
  { id: 'brass_plating', name: 'Brass Plating', branch: 'Military', description: '+3% troop defense per level.',
    maxLevel: 10, baseCost: { obsidian: 600, orichalcum: 80 }, costGrowth: 1.7, baseTime: 300, timeGrowth: 1.6,
    effect: { kind: 'troopDefense', pct: 3 }, archiveLevel: 2, requires: [{ id: 'drill_regimen', level: 1 }] },
  { id: 'ballast_lungs', name: 'Ballast Lungs', branch: 'Military', description: '+3% troop HP per level.',
    maxLevel: 10, baseCost: { rations: 800, orichalcum: 80 }, costGrowth: 1.7, baseTime: 300, timeGrowth: 1.6,
    effect: { kind: 'troopHp', pct: 3 }, archiveLevel: 3, requires: [{ id: 'brass_plating', level: 2 }] },
  { id: 'cargo_ballast', name: 'Cargo Ballast', branch: 'Expedition', description: '+6% march capacity per level.',
    maxLevel: 10, baseCost: { ventgas: 500, rations: 300 }, costGrowth: 1.6, baseTime: 200, timeGrowth: 1.55,
    effect: { kind: 'marchCapacity', pct: 6 }, archiveLevel: 2 },
];

export const RESEARCH_BY_ID = Object.fromEntries(RESEARCH.map((r) => [r.id, r])) as Record<string, ResearchDef>;
