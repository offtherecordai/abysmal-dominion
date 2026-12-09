import type { ResourceBag, ResourceId } from './resources';

export type BuildingId =
  | 'magmacore' | 'exchanger' | 'dome' | 'barracks' | 'quarry' | 'ventrig' | 'kelpfarm' | 'smeltery'
  | 'archive' | 'relicbeacon' | 'vault' | 'temple' | 'subdock' | 'hall' | 'mirror';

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
}

export const BUILDINGS: Record<BuildingId, BuildingDef> = {
  magmacore: { id: 'magmacore', name: 'Magma Core', short: 'Magma Core', maxLevel: 30, timeScale: 1, magmaCoreReq: 0, sprite: 'magmacore',
    description: 'Steel-and-plasma thermal reactor. Burns Hydrothermal Gas to hold back the crushing cold, caps every structure, and expands the dome.',
    baseCost: { obsidian: 220, ventgas: 160, orichalcum: 40 }, storagePerLevel: 3000, heatPerLevel: 12, gasBurnPerLevel: 30 },
  exchanger: { id: 'exchanger', name: 'Thermal Exchanger', short: 'Exchanger', maxLevel: 30, timeScale: 0.45, magmaCoreReq: 1, sprite: 'exchanger', openPlot: true,
    description: 'Vent-fired boiler that radiates heat into the dome. Burns extra gas.',
    baseCost: { obsidian: 120, ventgas: 60, orichalcum: 10 }, heatPerLevel: 7, gasBurnPerLevel: 14 },
  dome: { id: 'dome', name: 'Trench Medbay', short: 'Medbay', maxLevel: 30, timeScale: 0.4, magmaCoreReq: 1, sprite: 'dome',
    description: 'Triage and hull repair bay. Level raises repair capacity and repair speed; its crew galleys add Kelp Ration output.',
    baseCost: { obsidian: 110, orichalcum: 8 }, produces: { resource: 'rations', perHour: 80 } },
  barracks: { id: 'barracks', name: 'Submarine Drydock', short: 'Drydock', maxLevel: 30, timeScale: 0.5, magmaCoreReq: 1, sprite: 'barracks',
    description: 'Trains and outfits Hullguards, Spearheads, Divers and Goliaths, and berths the submarines that carry them. Level unlocks troop tiers and batch size.',
    baseCost: { obsidian: 140, rations: 90, orichalcum: 8 } },
  quarry: { id: 'quarry', name: 'Abyssal Ore Crusher', short: 'Ore Crusher', maxLevel: 30, timeScale: 0.3, magmaCoreReq: 1, sprite: 'quarry', openPlot: true,
    description: 'Grinds trench-floor basalt into Abyssal Ore.', baseCost: { ventgas: 70, rations: 40 }, produces: { resource: 'obsidian', perHour: 260 } },
  ventrig: { id: 'ventrig', name: 'Hydrothermal Gas Extractor', short: 'Gas Extractor', maxLevel: 30, timeScale: 0.3, magmaCoreReq: 1, sprite: 'ventrig', openPlot: true,
    description: 'Caps a hydrothermal fissure to siphon Hydrothermal Gas.', baseCost: { obsidian: 80, rations: 40 }, produces: { resource: 'ventgas', perHour: 240 } },
  kelpfarm: { id: 'kelpfarm', name: 'Bioluminescent Kelp Farm', short: 'Kelp Farm', maxLevel: 30, timeScale: 0.3, magmaCoreReq: 1, sprite: 'kelpfarm', openPlot: true,
    description: 'Glowing kelp racks that feed the crews.', baseCost: { obsidian: 70, ventgas: 50 }, produces: { resource: 'rations', perHour: 230 } },
  smeltery: { id: 'smeltery', name: 'Abyssal Alloy Smeltery', short: 'Smeltery', maxLevel: 30, timeScale: 0.4, magmaCoreReq: 4, sprite: 'smeltery', openPlot: true,
    description: 'Smelts ruin salvage into Abyssal Alloy — the mid-game bottleneck.', baseCost: { obsidian: 260, ventgas: 220 }, produces: { resource: 'orichalcum', perHour: 45 } },
  archive: { id: 'archive', name: 'Research Archive', short: 'Archive', maxLevel: 30, timeScale: 0.6, magmaCoreReq: 6, sprite: 'archive',
    description: 'Houses Trench Engineering: research that boosts extraction, the dome and your fleet.', baseCost: { obsidian: 300, orichalcum: 40 } },
  relicbeacon: { id: 'relicbeacon', name: 'Sonar Relay', short: 'Sonar Relay', maxLevel: 30, timeScale: 0.55, magmaCoreReq: 6, sprite: 'relicbeacon',
    description: 'The Sonar Relay terminal. Its level adds free daily Standard Relay Beacons.', baseCost: { obsidian: 320, orichalcum: 60 } },
  vault: { id: 'vault', name: 'Pressure Vault', short: 'Pressure Vault', maxLevel: 30, timeScale: 0.45, magmaCoreReq: 6, sprite: 'vault',
    description: 'Raises storage and protects stock from raids.', baseCost: { obsidian: 240, ventgas: 100 }, storagePerLevel: 7000 },
  temple: { id: 'temple', name: 'Ancient Temple Arch', short: 'Temple Arch', maxLevel: 30, timeScale: 0.6, magmaCoreReq: 11, sprite: 'temple_arch',
    description: 'Restored pre-flood ruin inside the dome. Boosts hero XP and orichalcum output.', baseCost: { obsidian: 600, orichalcum: 150 } },
  subdock: { id: 'subdock', name: 'Fleet Command Berth', short: 'Fleet Berth', maxLevel: 30, timeScale: 0.55, magmaCoreReq: 11, sprite: 'subdock',
    description: 'Launch berths for your fleet. Adds march queues and fleet capacity.', baseCost: { obsidian: 500, ventgas: 420 } },
  hall: { id: 'hall', name: 'Sonar Radar Array', short: 'Radar Array', maxLevel: 30, timeScale: 0.5, magmaCoreReq: 11, sprite: 'hall',
    description: 'Sweeps the trench for daily Sonar Contacts and relays Covenant help and rally signals: more helps per timer.', baseCost: { obsidian: 450, ventgas: 300, orichalcum: 60 } },
  mirror: { id: 'mirror', name: 'Thermal Mirror Array', short: 'Thermal Mirror', maxLevel: 30, timeScale: 0.6, magmaCoreReq: 16, sprite: 'mirror',
    description: 'Golden mirrors focus Magma Core heat across the citadel.', baseCost: { obsidian: 900, orichalcum: 300 }, heatPerLevel: 14 },
};

export const BUILDING_IDS = Object.keys(BUILDINGS) as BuildingId[];
export const OPEN_PLOT_BUILDINGS = BUILDING_IDS.filter((b) => BUILDINGS[b].openPlot);
