/** The four core resources plus the premium currency. */
export type ResourceId = 'obsidian' | 'ventgas' | 'rations' | 'orichalcum';
export const RESOURCE_IDS: readonly ResourceId[] = ['obsidian', 'ventgas', 'rations', 'orichalcum'];

export interface ResourceDef {
  id: ResourceId;
  name: string;
  short: string;
  color: string;
  blurb: string;
}

export const RESOURCES: Record<ResourceId, ResourceDef> = {
  obsidian: {
    id: 'obsidian', name: 'Obsidian / Coral-Crete', short: 'OBS', color: '#6b5b8c',
    blurb: 'Volcanic glass and fused coral aggregate. The bulk material of domes, walls and docks.',
  },
  ventgas: {
    id: 'ventgas', name: 'Vent-Gas / Bitumen', short: 'GAS', color: '#4f8dff',
    blurb: 'Tapped from hydrothermal fissures. Fuels submersibles, forges and the Magma Core reactor.',
  },
  rations: {
    id: 'rations', name: 'Kelp & Pearl Rations', short: 'RAT', color: '#4fae7a',
    blurb: 'Pressed kelp cakes and pearl-oyster protein. Feeds troops; upkeep scales with army size.',
  },
  orichalcum: {
    id: 'orichalcum', name: 'Orichalcum / Brass Alloy', short: 'ORI', color: '#c9d6e3',
    blurb: 'Relic-grade alloy smelted from ruin salvage. Gates high-tier upgrades, research and gear.',
  },
};

/** Premium currency granted only by store purchases / rewards. */
export const PREMIUM = { id: 'tidegems', name: 'Crystals' } as const;

export type ResourceBag = Partial<Record<ResourceId, number>>;
export type FullResourceBag = Record<ResourceId, number>;

export const emptyBag = (): FullResourceBag => ({ obsidian: 0, ventgas: 0, rations: 0, orichalcum: 0 });
