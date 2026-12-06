/** The four core resources plus the premium currency. */
export type ResourceId = 'obsidian' | 'ventgas' | 'rations' | 'orichalcum' | 'isotope';
export const RESOURCE_IDS: readonly ResourceId[] = ['obsidian', 'ventgas', 'rations', 'orichalcum', 'isotope'];

export interface ResourceDef {
  id: ResourceId;
  name: string;
  short: string;
  color: string;
  blurb: string;
}

export const RESOURCES: Record<ResourceId, ResourceDef> = {
  obsidian: {
    id: 'obsidian', name: 'Abyssal Ore', short: 'ORE', color: '#8b6bd8',
    blurb: 'Crushed basalt and pressure-fused ore from the trench floor. The bulk material of domes, hulls and docks.',
  },
  ventgas: {
    id: 'ventgas', name: 'Hydrothermal Gas', short: 'GAS', color: '#4f8dff',
    blurb: 'Tapped from hydrothermal fissures. Fuels submarines, forges and the Magma Core reactor.',
  },
  rations: {
    id: 'rations', name: 'Kelp Rations', short: 'KELP', color: '#34d399',
    blurb: 'Pressed bioluminescent kelp cakes. Feeds the crews; upkeep scales with fleet size.',
  },
  orichalcum: {
    id: 'orichalcum', name: 'Abyssal Alloy', short: 'ALLOY', color: '#c9d6e3',
    blurb: 'Relic-grade alloy smelted from ruin salvage. Gates high-tier upgrades, research and hero gear.',
  },
  isotope: {
    id: 'isotope', name: 'Abyssal Isotope', short: 'ISO', color: '#e879f9',
    blurb: 'Radiant isotope ore that only Isotope Strata Pockets yield. Covenants pool it with Alloy to raise Abyssal Bastions and Sonar Pylons.',
  },
};

/** Premium currency granted only by store purchases / rewards. */
export const PREMIUM = { id: 'tidecrystals', name: 'Crystals' } as const;

export type ResourceBag = Partial<Record<ResourceId, number>>;
export type FullResourceBag = Record<ResourceId, number>;

export const emptyBag = (): FullResourceBag => ({ obsidian: 0, ventgas: 0, rations: 0, orichalcum: 0, isotope: 0 });
