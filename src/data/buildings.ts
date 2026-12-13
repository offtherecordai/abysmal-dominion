import type { ResourceBag, ResourceId } from './resources';

export type BuildingId =
  | 'magmacore' | 'exchanger' | 'dome' | 'barracks' | 'quarry' | 'ventrig' | 'kelpfarm' | 'smeltery'
  | 'archive' | 'relicbeacon' | 'vault' | 'temple' | 'subdock' | 'hall' | 'mirror'
  | 'messhall' | 'quarters' | 'sickbay' | 'hullbay' | 'spearbay' | 'diverbay' | 'goliathbay' | 'bulkhead';

/** The four districts of the Dome map: where a building stands and how the city groups it. */
export type District = 'core' | 'resource' | 'naval' | 'command';

export interface BuildingDef {
  id: BuildingId;
  name: string;
  /** One or two words for the Dome nameplate over the building. */
  short: string;
  description: string;
  maxLevel: number;
  /** Cost at level 1 — scaled by the shared bottleneck curve (see economy.costCurve). */
  baseCost: ResourceBag;
  /** Build time as a fraction of the Magma Core's time at the same level. */
  timeScale: number;
  produces?: { resource: ResourceId; perHour: number };
  storagePerLevel?: number;
  /** Heat output per level (thermal survival). */
  heatPerLevel?: number;
  /** Vent-Gas burned per level per hour. */
  gasBurnPerLevel?: number;
  /** Can be built on open plots (multiple instances allowed). */
  openPlot?: boolean;
  /** Minimum Magma Core level to construct. */
  magmaCoreReq: number;
  sprite: string;
  /** Which wing of the Dome it stands in. */
  district: District;
  /**
   * A flat bonus per level that some buildings give instead of output: what it boosts and by how much (percent, or
   * points for `integrity`). The numbers are read by economy.ts and shown on the building's stations.
   */
  bonus?: { kind: 'production' | 'buildSpeed' | 'integrity' | 'trainSpeed' | 'defense'; perLevel: number; label: string };
}

export const BUILDINGS: Record<BuildingId, BuildingDef> = {
  magmacore: { id: 'magmacore', district: 'core', name: 'Magma Core', short: 'Magma Core', maxLevel: 30, timeScale: 1, magmaCoreReq: 0, sprite: 'magmacore',
    description: 'The Abyssal Heart of the Dome: a living geode reactor. Burns Hydrothermal Gas to hold back the crushing cold, caps every structure, and expands the dome.',
    baseCost: { obsidian: 220, ventgas: 160, orichalcum: 40 }, storagePerLevel: 3000, heatPerLevel: 12, gasBurnPerLevel: 30 },
  exchanger: { id: 'exchanger', district: 'core', name: 'Thermal Exchanger', short: 'Thermal Exchanger', maxLevel: 30, timeScale: 0.45, magmaCoreReq: 1, sprite: 'exchanger', openPlot: true,
    description: 'Vent-fired boiler that radiates heat into the dome. Burns extra gas.',
    baseCost: { obsidian: 120, ventgas: 60, orichalcum: 10 }, heatPerLevel: 7, gasBurnPerLevel: 14 },
  dome: { id: 'dome', district: 'naval', name: 'Trench Medbay', short: 'Medbay', maxLevel: 30, timeScale: 0.4, magmaCoreReq: 1, sprite: 'dome',
    description: 'Decompression ward. Heals wounded troops after battle: level raises beds and repair speed. Its galley adds Kelp Rations.',
    baseCost: { obsidian: 110, orichalcum: 8 }, produces: { resource: 'rations', perHour: 80 } },
  barracks: { id: 'barracks', district: 'naval', name: 'Submarine Drydock', short: 'Drydock', maxLevel: 30, timeScale: 0.5, magmaCoreReq: 1, sprite: 'barracks',
    description: 'Open-water submarine gantry bay. Builds and berths the subs that carry your troops; its level unlocks troop tiers and batch size.',
    baseCost: { obsidian: 140, rations: 90, orichalcum: 8 } },
  quarry: { id: 'quarry', district: 'resource', name: 'Abyssal Ore Crusher', short: 'Ore Crusher', maxLevel: 30, timeScale: 0.3, magmaCoreReq: 1, sprite: 'quarry', openPlot: true,
    description: 'Grinds trench-floor basalt into Abyssal Ore.', baseCost: { ventgas: 70, rations: 40 }, produces: { resource: 'obsidian', perHour: 260 } },
  ventrig: { id: 'ventrig', district: 'resource', name: 'Hydrothermal Gas Extractor', short: 'Gas Extractor', maxLevel: 30, timeScale: 0.3, magmaCoreReq: 1, sprite: 'ventrig', openPlot: true,
    description: 'Caps a hydrothermal fissure to siphon Hydrothermal Gas.', baseCost: { obsidian: 80, rations: 40 }, produces: { resource: 'ventgas', perHour: 240 } },
  kelpfarm: { id: 'kelpfarm', district: 'resource', name: 'Bioluminescent Kelp Farm', short: 'Kelp Farm', maxLevel: 30, timeScale: 0.3, magmaCoreReq: 1, sprite: 'kelpfarm', openPlot: true,
    description: 'Glowing kelp racks that feed the crews.', baseCost: { obsidian: 70, ventgas: 50 }, produces: { resource: 'rations', perHour: 230 } },
  smeltery: { id: 'smeltery', district: 'resource', name: 'Abyssal Alloy Smeltery', short: 'Alloy Smeltery', maxLevel: 30, timeScale: 0.4, magmaCoreReq: 4, sprite: 'smeltery', openPlot: true,
    description: 'Smelts ruin salvage into Abyssal Alloy — the mid-game bottleneck.', baseCost: { obsidian: 260, ventgas: 220 }, produces: { resource: 'orichalcum', perHour: 45 } },
  archive: { id: 'archive', district: 'command', name: 'Naval Academy', short: 'Naval Academy', maxLevel: 30, timeScale: 0.6, magmaCoreReq: 6, sprite: 'archive',
    description: 'Deep-sea tech core. Houses Trench Engineering: economy, fleet and combat research.', baseCost: { obsidian: 300, orichalcum: 40 } },
  relicbeacon: { id: 'relicbeacon', district: 'command', name: 'Sonar Array', short: 'Sonar Array', maxLevel: 30, timeScale: 0.55, magmaCoreReq: 6, sprite: 'relicbeacon',
    description: 'Intel radar tower. Unlocks the daily sonar sweep: free Standard Relay Beacons, more with every 5 levels.', baseCost: { obsidian: 320, orichalcum: 60 } },
  vault: { id: 'vault', district: 'resource', name: 'Pressure Vault', short: 'Pressure Vault', maxLevel: 30, timeScale: 0.45, magmaCoreReq: 6, sprite: 'vault',
    description: 'Raises storage and protects stock from raids.', baseCost: { obsidian: 240, ventgas: 100 }, storagePerLevel: 7000 },
  temple: { id: 'temple', district: 'command', name: 'Ancient Temple Arch', short: 'Temple Arch', maxLevel: 30, timeScale: 0.6, magmaCoreReq: 11, sprite: 'temple_arch',
    description: 'Restored pre-flood ruin inside the dome. Boosts hero XP and orichalcum output.', baseCost: { obsidian: 600, orichalcum: 150 } },
  subdock: { id: 'subdock', district: 'command', name: 'Tactical Bridge', short: 'Tactical Bridge', maxLevel: 30, timeScale: 0.55, magmaCoreReq: 11, sprite: 'subdock',
    description: 'Fleet command tower. Adds march squad slots and march capacity.', baseCost: { obsidian: 500, ventgas: 420 } },
  hall: { id: 'hall', district: 'command', name: 'Covenant Hall', short: 'Covenant Hall', maxLevel: 30, timeScale: 0.5, magmaCoreReq: 11, sprite: 'hall',
    description: 'Envoy chamber. Relays Covenant help and rally signals: more ally helps on every timer.', baseCost: { obsidian: 450, ventgas: 300, orichalcum: 60 } },
  mirror: { id: 'mirror', district: 'core', name: 'Thermal Mirror Array', short: 'Thermal Mirror', maxLevel: 30, timeScale: 0.6, magmaCoreReq: 16, sprite: 'mirror',
    description: 'Golden mirrors focus Magma Core heat across the citadel.', baseCost: { obsidian: 900, orichalcum: 300 }, heatPerLevel: 14 },
  // District 1: Central Core & Crew
  messhall: { id: 'messhall', district: 'core', name: 'Mess Hall', short: 'Mess Hall', maxLevel: 30, timeScale: 0.35, magmaCoreReq: 2, sprite: 'messhall',
    description: 'Crew galley. Well-fed crews work harder: every level adds 1% to all resource output.',
    baseCost: { obsidian: 90, rations: 60 }, bonus: { kind: 'production', perLevel: 1, label: 'Output' } },
  quarters: { id: 'quarters', district: 'core', name: 'Crew Quarters', short: 'Crew Quarters', maxLevel: 30, timeScale: 0.35, magmaCoreReq: 3, sprite: 'quarters',
    description: 'Habitat pods for the Dome workforce. More hands on every job: each level adds 1% construction speed.',
    baseCost: { obsidian: 100, ventgas: 50 }, bonus: { kind: 'buildSpeed', perLevel: 1, label: 'Build speed' } },
  sickbay: { id: 'sickbay', district: 'core', name: 'Sickbay', short: 'Sickbay', maxLevel: 30, timeScale: 0.35, magmaCoreReq: 4, sprite: 'sickbay',
    description: 'Treats crew pressure fatigue. When the cold bites, crews keep working: each level counts as 2 more Dome integrity for output.',
    baseCost: { obsidian: 110, rations: 70 }, bonus: { kind: 'integrity', perLevel: 2, label: 'Crew health' } },
  // District 3: Naval & Military
  hullbay: { id: 'hullbay', district: 'naval', name: 'Hullguard Bay', short: 'Hullguard Bay', maxLevel: 30, timeScale: 0.45, magmaCoreReq: 5, sprite: 'hullbay',
    description: 'Heavy armored barracks where Hullguards drill. Each level trains Hullguards 2% faster.',
    baseCost: { obsidian: 160, rations: 100, orichalcum: 10 }, bonus: { kind: 'trainSpeed', perLevel: 2, label: 'Hullguard training' } },
  spearbay: { id: 'spearbay', district: 'naval', name: 'Spearhead Bay', short: 'Spearhead Bay', maxLevel: 30, timeScale: 0.45, magmaCoreReq: 7, sprite: 'spearbay',
    description: 'Tactical combat bay where Spearheads drill. Each level trains Spearheads 2% faster.',
    baseCost: { obsidian: 150, ventgas: 120, orichalcum: 12 }, bonus: { kind: 'trainSpeed', perLevel: 2, label: 'Spearhead training' } },
  diverbay: { id: 'diverbay', district: 'naval', name: 'Diver Bay', short: 'Diver Bay', maxLevel: 30, timeScale: 0.45, magmaCoreReq: 6, sprite: 'diverbay',
    description: 'Flooded salvage bay where Divers launch. Each level trains Divers 2% faster.',
    baseCost: { obsidian: 140, ventgas: 130, orichalcum: 12 }, bonus: { kind: 'trainSpeed', perLevel: 2, label: 'Diver training' } },
  goliathbay: { id: 'goliathbay', district: 'naval', name: 'Goliath Hangar', short: 'Goliath Hangar', maxLevel: 30, timeScale: 0.5, magmaCoreReq: 9, sprite: 'goliathbay',
    description: 'Heavy exo-mech bay. Each level trains Goliaths 2% faster.',
    baseCost: { obsidian: 220, ventgas: 160, orichalcum: 30 }, bonus: { kind: 'trainSpeed', perLevel: 2, label: 'Goliath training' } },
  bulkhead: { id: 'bulkhead', district: 'naval', name: 'Perimeter Bulkhead', short: 'Perimeter Bulkhead', maxLevel: 30, timeScale: 0.45, magmaCoreReq: 8, sprite: 'bulkhead',
    description: 'Reinforced Dome blast wall. Each level adds 1.5% defense to your Home Dome defenders.',
    baseCost: { obsidian: 260, orichalcum: 20 }, bonus: { kind: 'defense', perLevel: 1.5, label: 'Dome defense' } },
};

export const BUILDING_IDS = Object.keys(BUILDINGS) as BuildingId[];
export const OPEN_PLOT_BUILDINGS = BUILDING_IDS.filter((b) => BUILDINGS[b].openPlot);

/** Which troops each training bay speeds up. */
export const BAY_TROOPS: Partial<Record<BuildingId, readonly ('ironclad' | 'rifleman' | 'sapper' | 'rally')[]>> = {
  hullbay: ['ironclad'], spearbay: ['rifleman'], diverbay: ['sapper'], goliathbay: ['rally'],
};
