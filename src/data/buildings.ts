import type { ResourceBag, ResourceId } from './resources';

export type BuildingId =
  | 'obelisk' | 'habitat' | 'quarry' | 'ventrig' | 'kelpfarm' | 'foundry'
  | 'vault' | 'archive' | 'barracks' | 'subdock' | 'shrine' | 'beacon';

export interface BuildingDef {
  id: BuildingId;
  name: string;
  description: string;
  maxLevel: number;
  /** Level-1 cost; scales by costGrowth^(level-1). */
  baseCost: ResourceBag;
  costGrowth: number;
  /** Level-1 build time in seconds; scales by timeGrowth^(level-1). */
  baseTime: number;
  timeGrowth: number;
  /** Per-hour production at level 1, scaled linearly-plus-curve by level. */
  produces?: { resource: ResourceId; perHour: number };
  /** Storage capacity contribution per level (all resources). */
  storagePerLevel?: number;
  /** Building cannot exceed the Obelisk's level (Obelisk itself excluded). */
  gatedByObelisk: boolean;
  /** Extra prerequisite: other building at minimum level. */
  requires?: { building: BuildingId; level: number }[];
  /** Sprite key in /public/sprites. */
  sprite: string;
  /** Anchor (bottom-centre) on the trench-floor base view, in percent of the scene. */
  pos: { x: number; y: number };
}

export const BUILDINGS: Record<BuildingId, BuildingDef> = {
  obelisk: {
    id: 'obelisk', name: 'Abyssal Relic Obelisk',
    description: 'Brass-and-sandstone thermal reactor at the heart of the Dominion. Its level caps every other structure.',
    maxLevel: 30, baseCost: { obsidian: 400, ventgas: 300 }, costGrowth: 1.62, baseTime: 60, timeGrowth: 1.55,
    storagePerLevel: 2500, gatedByObelisk: false, sprite: 'obelisk', pos: { x: 50, y: 64 },
  },
  habitat: {
    id: 'habitat', name: 'Pressure Habitat Dome',
    description: 'Glass-and-brass living dome. Raises troop capacity and ration output.',
    maxLevel: 30, baseCost: { obsidian: 180, orichalcum: 20 }, costGrowth: 1.5, baseTime: 30, timeGrowth: 1.45,
    produces: { resource: 'rations', perHour: 60 }, gatedByObelisk: true, sprite: 'habitat', pos: { x: 15, y: 36 },
  },
  quarry: {
    id: 'quarry', name: 'Obsidian Quarry',
    description: 'Cutters carve obsidian and cure coral-crete from the trench wall.',
    maxLevel: 30, baseCost: { ventgas: 120, rations: 60 }, costGrowth: 1.45, baseTime: 20, timeGrowth: 1.42,
    produces: { resource: 'obsidian', perHour: 240 }, gatedByObelisk: true, sprite: 'quarry', pos: { x: 24, y: 95 },
  },
  ventrig: {
    id: 'ventrig', name: 'Thermal Vent Rig',
    description: 'Caps a hydrothermal fissure to siphon vent-gas and bitumen.',
    maxLevel: 30, baseCost: { obsidian: 140, rations: 60 }, costGrowth: 1.45, baseTime: 20, timeGrowth: 1.42,
    produces: { resource: 'ventgas', perHour: 200 }, gatedByObelisk: true, sprite: 'ventrig', pos: { x: 76, y: 95 },
  },
  kelpfarm: {
    id: 'kelpfarm', name: 'Kelp & Pearl Farm',
    description: 'Lamp-lit kelp racks and oyster beds feeding the garrison.',
    maxLevel: 30, baseCost: { obsidian: 120, ventgas: 80 }, costGrowth: 1.45, baseTime: 20, timeGrowth: 1.42,
    produces: { resource: 'rations', perHour: 220 }, gatedByObelisk: true, sprite: 'kelpfarm', pos: { x: 50, y: 96 },
  },
  foundry: {
    id: 'foundry', name: 'Orichalcum Foundry',
    description: 'Vent-fired crucibles smelt ruin salvage into brass alloy.',
    maxLevel: 30, baseCost: { obsidian: 300, ventgas: 260 }, costGrowth: 1.5, baseTime: 45, timeGrowth: 1.48,
    produces: { resource: 'orichalcum', perHour: 70 }, gatedByObelisk: true,
    requires: [{ building: 'obelisk', level: 2 }], sprite: 'foundry', pos: { x: 70, y: 66 },
  },
  vault: {
    id: 'vault', name: 'Pressure Vault',
    description: 'Sealed caisson storage. Raises resource caps and protects stock from raids.',
    maxLevel: 30, baseCost: { obsidian: 250, ventgas: 120 }, costGrowth: 1.48, baseTime: 40, timeGrowth: 1.45,
    storagePerLevel: 6000, gatedByObelisk: true, sprite: 'vault', pos: { x: 65, y: 32 },
  },
  archive: {
    id: 'archive', name: 'Tide Archive',
    description: 'Carved-stone research hall where relic inscriptions are decoded into technology.',
    maxLevel: 30, baseCost: { obsidian: 350, orichalcum: 60 }, costGrowth: 1.55, baseTime: 90, timeGrowth: 1.5,
    gatedByObelisk: true, requires: [{ building: 'obelisk', level: 2 }], sprite: 'archive', pos: { x: 35, y: 32 },
  },
  barracks: {
    id: 'barracks', name: 'Pressure Barracks',
    description: 'Trains Ironclads, Riflemen and Sappers. Level unlocks troop tiers and batch size.',
    maxLevel: 30, baseCost: { obsidian: 260, rations: 140 }, costGrowth: 1.5, baseTime: 60, timeGrowth: 1.47,
    gatedByObelisk: true, sprite: 'barracks', pos: { x: 11, y: 64 },
  },
  subdock: {
    id: 'subdock', name: 'Submersible Dock',
    description: 'Launches marches across the trench. Level raises march slots and capacity.',
    maxLevel: 30, baseCost: { obsidian: 320, ventgas: 260 }, costGrowth: 1.52, baseTime: 75, timeGrowth: 1.48,
    gatedByObelisk: true, requires: [{ building: 'barracks', level: 1 }], sprite: 'subdock', pos: { x: 89, y: 64 },
  },
  shrine: {
    id: 'shrine', name: 'Relic Shrine',
    description: 'Hero hall. Recruit heroes with Abyss Keys and forge relic gear.',
    maxLevel: 30, baseCost: { obsidian: 400, orichalcum: 120 }, costGrowth: 1.55, baseTime: 120, timeGrowth: 1.5,
    gatedByObelisk: true, requires: [{ building: 'obelisk', level: 3 }], sprite: 'shrine', pos: { x: 30, y: 66 },
  },
  beacon: {
    id: 'beacon', name: 'Alliance Sonar Beacon',
    description: 'Pings allied domes. Enables rally help, reinforcement and territory claims.',
    maxLevel: 30, baseCost: { obsidian: 300, ventgas: 200, orichalcum: 50 }, costGrowth: 1.5, baseTime: 90, timeGrowth: 1.48,
    gatedByObelisk: true, requires: [{ building: 'obelisk', level: 4 }], sprite: 'beacon', pos: { x: 85, y: 36 },
  },
};

export const BUILDING_IDS = Object.keys(BUILDINGS) as BuildingId[];
