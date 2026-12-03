import type { ResourceBag } from './resources';

export type ResearchEffect =
  | { kind: 'production'; pct: number } | { kind: 'buildSpeed'; pct: number } | { kind: 'researchSpeed'; pct: number }
  | { kind: 'trainSpeed'; pct: number } | { kind: 'troopAttack'; pct: number } | { kind: 'troopDefense'; pct: number }
  | { kind: 'troopHp'; pct: number } | { kind: 'marchCapacity'; pct: number } | { kind: 'storage'; pct: number }
  | { kind: 'heat'; pct: number } | { kind: 'integrity'; pct: number } | { kind: 'gasEfficiency'; pct: number };

export interface ResearchDef {
  id: string; name: string; branch: 'Economy' | 'Survival' | 'Military';
  description: string; maxLevel: number; baseCost: ResourceBag; baseTime: number;
  effect: ResearchEffect; archiveLevel: number; requires?: { id: string; level: number }[];
}

export const RESEARCH: ResearchDef[] = [
  { id: 'thermal_tapping', name: 'Thermal Tapping', branch: 'Economy', description: '+5% resource production per level.', maxLevel: 10, baseCost: { obsidian: 400, ventgas: 400 }, baseTime: 300, effect: { kind: 'production', pct: 5 }, archiveLevel: 1 },
  { id: 'caisson_masonry', name: 'Caisson Masonry', branch: 'Economy', description: '+5% build speed per level.', maxLevel: 10, baseCost: { obsidian: 600, orichalcum: 40 }, baseTime: 420, effect: { kind: 'buildSpeed', pct: 5 }, archiveLevel: 1 },
  { id: 'glyph_decoding', name: 'Glyph Decoding', branch: 'Economy', description: '+5% research speed per level.', maxLevel: 10, baseCost: { ventgas: 500, orichalcum: 60 }, baseTime: 480, effect: { kind: 'researchSpeed', pct: 5 }, archiveLevel: 2, requires: [{ id: 'thermal_tapping', level: 2 }] },
  { id: 'pressure_vaults', name: 'Pressure Vaults', branch: 'Economy', description: '+8% storage per level.', maxLevel: 10, baseCost: { obsidian: 700 }, baseTime: 360, effect: { kind: 'storage', pct: 8 }, archiveLevel: 2 },
  { id: 'thermal_weave', name: 'Thermal Weave Suits', branch: 'Survival', description: 'Survivor gear: +6% heat output per level.', maxLevel: 10, baseCost: { rations: 500, ventgas: 400 }, baseTime: 360, effect: { kind: 'heat', pct: 6 }, archiveLevel: 1 },
  { id: 'pressure_ballast', name: 'Pressure Ballast', branch: 'Survival', description: '-7% dome integrity loss per level.', maxLevel: 10, baseCost: { obsidian: 600, orichalcum: 50 }, baseTime: 420, effect: { kind: 'integrity', pct: 7 }, archiveLevel: 2 },
  { id: 'clean_burn', name: 'Clean Burn Injectors', branch: 'Survival', description: '-5% Obelisk & furnace gas burn per level.', maxLevel: 10, baseCost: { ventgas: 800, orichalcum: 60 }, baseTime: 480, effect: { kind: 'gasEfficiency', pct: 5 }, archiveLevel: 2, requires: [{ id: 'thermal_weave', level: 2 }] },
  { id: 'drill_regimen', name: 'Drill Regimen', branch: 'Military', description: '+5% training speed per level.', maxLevel: 10, baseCost: { rations: 600, ventgas: 300 }, baseTime: 420, effect: { kind: 'trainSpeed', pct: 5 }, archiveLevel: 1 },
  { id: 'harpoon_rifling', name: 'Harpoon Rifling', branch: 'Military', description: '+4% troop attack per level.', maxLevel: 10, baseCost: { ventgas: 700, orichalcum: 80 }, baseTime: 600, effect: { kind: 'troopAttack', pct: 4 }, archiveLevel: 2, requires: [{ id: 'drill_regimen', level: 1 }] },
  { id: 'brass_plating', name: 'Brass Plating', branch: 'Military', description: '+4% troop defense per level.', maxLevel: 10, baseCost: { obsidian: 700, orichalcum: 80 }, baseTime: 600, effect: { kind: 'troopDefense', pct: 4 }, archiveLevel: 2, requires: [{ id: 'drill_regimen', level: 1 }] },
  { id: 'ballast_lungs', name: 'Ballast Lungs', branch: 'Military', description: '+4% troop HP per level.', maxLevel: 10, baseCost: { rations: 900, orichalcum: 80 }, baseTime: 600, effect: { kind: 'troopHp', pct: 4 }, archiveLevel: 3, requires: [{ id: 'brass_plating', level: 2 }] },
  { id: 'cargo_ballast', name: 'Cargo Ballast', branch: 'Military', description: '+6% march capacity per level.', maxLevel: 10, baseCost: { ventgas: 600, rations: 300 }, baseTime: 480, effect: { kind: 'marchCapacity', pct: 6 }, archiveLevel: 2 },
];
export const RESEARCH_BY_ID = Object.fromEntries(RESEARCH.map((r) => [r.id, r])) as Record<string, ResearchDef>;
