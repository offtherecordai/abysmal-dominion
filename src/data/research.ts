import type { ResourceBag, ResourceId } from './resources';

/**
 * Trench Engineering: the research tree housed in the Naval Academy.
 * Three branches, four tiers each, laid out on a 3-column grid (col 0 / 1 / 2) so the conduits between
 * prerequisite nodes can be drawn as straight runs.
 */
export type ResearchEffect =
  | { kind: 'resProduction'; res: ResourceId; pct: number } // one resource's hourly output
  | { kind: 'production'; pct: number } // every resource's hourly output
  | { kind: 'storage'; pct: number } // Supply Vault / storage capacity
  | { kind: 'tileYield'; pct: number } // income from held vents and ruins
  | { kind: 'gasEfficiency'; pct: number } // less Vent-Gas burned by the Magma Core and Thermal Exchangers
  | { kind: 'buildSpeed'; pct: number } | { kind: 'researchSpeed'; pct: number } | { kind: 'trainSpeed'; pct: number }
  | { kind: 'hospitalCap'; pct: number } | { kind: 'healCost'; pct: number } // Trench Medbay triage
  | { kind: 'integrity'; pct: number } | { kind: 'heat'; pct: number } // hull resilience and heat retention
  | { kind: 'marchSpeed'; pct: number } | { kind: 'marchCapacity'; pct: number }
  | { kind: 'troopAttack'; pct: number } | { kind: 'troopDefense'; pct: number } | { kind: 'troopHp'; pct: number }
  /** Permanent extra march queues (`pct` is a count here: +1 per level). */
  | { kind: 'marchQueue'; pct: number };
export type EffectKind = ResearchEffect['kind'];

export type BranchId = 'vent' | 'dome' | 'ballistics';
export interface BranchDef { id: BranchId; name: string; tagline: string; icon: string }
/** The tree's three tabs, in the order they show: Growth, Economy & Dredging, Battle & Fleet. (The ids are saved; the names are not.) */
export const BRANCHES: BranchDef[] = [
  { id: 'dome', name: 'Growth', tagline: 'Construction and Trench Engineering speed, Medbay triage, heat retention and hull resilience.', icon: '🔩' },
  { id: 'vent', name: 'Economy & Dredging', tagline: 'Hourly Kelp, Gas and Ore output, Supply Vault capacity, Dredging hydraulics and held-outpost income.', icon: '⛽' },
  { id: 'ballistics', name: 'Battle & Fleet', tagline: 'Extra march queues (Fleet Coordination), torpedo yield, harpoon velocity, hull armor and rally capacity.', icon: '🎯' },
];
export const BRANCH_BY_ID = Object.fromEntries(BRANCHES.map((b) => [b.id, b])) as Record<BranchId, BranchDef>;

export interface ResearchDef {
  id: string; name: string; branch: BranchId; tier: 1 | 2 | 3 | 4; col: 0 | 1 | 2;
  description: string; maxLevel: number; baseCost: ResourceBag; baseTime: number;
  effects: ResearchEffect[]; archiveLevel: number; requires?: { id: string; level: number }[];
}

/** Archive level each tier asks for. */
export const TIER_ARCHIVE = { 1: 1, 2: 3, 3: 6, 4: 10 } as const;

export const RESEARCH: ResearchDef[] = [
  // ---- Vent Extraction ----
  { id: 'hydro_manifold', name: 'Hydrothermal Manifold', branch: 'vent', tier: 1, col: 0, maxLevel: 10, archiveLevel: TIER_ARCHIVE[1],
    description: 'Branching intake pipes draw more Hydrothermal Gas from every fissure.', baseCost: { obsidian: 320, rations: 180 }, baseTime: 240,
    effects: [{ kind: 'resProduction', res: 'ventgas', pct: 5 }] },
  { id: 'biolum_spores', name: 'Bioluminescent Spores', branch: 'vent', tier: 1, col: 2, maxLevel: 10, archiveLevel: TIER_ARCHIVE[1],
    description: 'Glowing spore beds grow kelp around the clock.', baseCost: { obsidian: 220, ventgas: 260 }, baseTime: 240,
    effects: [{ kind: 'resProduction', res: 'rations', pct: 5 }] },
  { id: 'slag_smelting', name: 'Slag-Vein Smelting', branch: 'vent', tier: 2, col: 0, maxLevel: 10, archiveLevel: TIER_ARCHIVE[2],
    description: 'Reclaims ore from crusher slag before it is dumped.', baseCost: { ventgas: 900, rations: 500, orichalcum: 60 }, baseTime: 600,
    effects: [{ kind: 'resProduction', res: 'obsidian', pct: 5 }, { kind: 'resProduction', res: 'orichalcum', pct: 3 }],
    requires: [{ id: 'hydro_manifold', level: 3 }] },
  { id: 'rivet_silos', name: 'Rivet-Seal Silos', branch: 'vent', tier: 2, col: 2, maxLevel: 10, archiveLevel: TIER_ARCHIVE[2],
    description: 'Double-riveted silo walls hold more stock at crushing depth.', baseCost: { obsidian: 1100, ventgas: 400 }, baseTime: 540,
    effects: [{ kind: 'storage', pct: 8 }], requires: [{ id: 'biolum_spores', level: 3 }] },
  { id: 'benthic_siphon', name: 'Benthic Core Siphon', branch: 'vent', tier: 3, col: 0, maxLevel: 5, archiveLevel: TIER_ARCHIVE[3],
    description: 'Taps the seabed\'s own heat to drive every extractor in the dome.', baseCost: { obsidian: 2600, ventgas: 2600, orichalcum: 260 }, baseTime: 2400,
    effects: [{ kind: 'production', pct: 4 }], requires: [{ id: 'slag_smelting', level: 3 }, { id: 'rivet_silos', level: 3 }] },
  { id: 'cleanburn_valves', name: 'Clean-Burn Recapture Valves', branch: 'vent', tier: 3, col: 2, maxLevel: 5, archiveLevel: TIER_ARCHIVE[3],
    description: 'Silo valves recapture gas the reactor would otherwise vent.', baseCost: { obsidian: 1800, ventgas: 3000, orichalcum: 220 }, baseTime: 2100,
    effects: [{ kind: 'gasEfficiency', pct: 5 }], requires: [{ id: 'rivet_silos', level: 4 }] },
  { id: 'dredge_hydraulics', name: 'Abyssal Dredge Hydraulics', branch: 'vent', tier: 4, col: 1, maxLevel: 5, archiveLevel: TIER_ARCHIVE[4],
    description: 'Heavy dredge rams strip held vents and ruins faster on the Trench Map.', baseCost: { obsidian: 5200, ventgas: 5200, rations: 3000, orichalcum: 520 }, baseTime: 4800,
    effects: [{ kind: 'tileYield', pct: 10 }], requires: [{ id: 'benthic_siphon', level: 3 }, { id: 'cleanburn_valves', level: 2 }] },

  // ---- Dome Integrity ----
  { id: 'cathodic_coating', name: 'Cathodic Hull Coating', branch: 'dome', tier: 1, col: 0, maxLevel: 10, archiveLevel: TIER_ARCHIVE[1],
    description: 'Sacrificial anodes stop the hull corroding under cold and pressure.', baseCost: { obsidian: 360, ventgas: 160 }, baseTime: 240,
    effects: [{ kind: 'integrity', pct: 5 }] },
  { id: 'gantry_winch', name: 'Gantry Winch Hydraulics', branch: 'dome', tier: 1, col: 2, maxLevel: 10, archiveLevel: TIER_ARCHIVE[1],
    description: 'Faster winches lift plating and girders into place.', baseCost: { obsidian: 400, rations: 160 }, baseTime: 270,
    effects: [{ kind: 'buildSpeed', pct: 5 }] },
  { id: 'bulkhead_pressure', name: 'Bulkhead Pressurization', branch: 'dome', tier: 2, col: 0, maxLevel: 10, archiveLevel: TIER_ARCHIVE[2],
    description: 'Sealed, pressurized bulkheads trap the Magma Core\'s heat inside the dome.', baseCost: { obsidian: 900, ventgas: 700, orichalcum: 50 }, baseTime: 600,
    effects: [{ kind: 'heat', pct: 8 }], requires: [{ id: 'cathodic_coating', level: 3 }] },
  { id: 'hyperbaric_triage', name: 'Hyperbaric Triage', branch: 'dome', tier: 2, col: 2, maxLevel: 10, archiveLevel: TIER_ARCHIVE[2],
    description: 'Pressure chambers in the Trench Medbay treat more wounded, for less.', baseCost: { rations: 1000, ventgas: 400, orichalcum: 50 }, baseTime: 600,
    effects: [{ kind: 'hospitalCap', pct: 8 }, { kind: 'healCost', pct: 3 }], requires: [{ id: 'gantry_winch', level: 3 }] },
  { id: 'geothermal_exchangers', name: 'Geothermal Heat Exchangers', branch: 'dome', tier: 3, col: 0, maxLevel: 5, archiveLevel: TIER_ARCHIVE[3],
    description: 'Exchanger coils pull warmth from the vents straight into the dome\'s air.', baseCost: { obsidian: 2400, ventgas: 3000, orichalcum: 260 }, baseTime: 2400,
    effects: [{ kind: 'heat', pct: 10 }], requires: [{ id: 'bulkhead_pressure', level: 4 }] },
  { id: 'acoustic_blueprint', name: 'Acoustic Blueprinting', branch: 'dome', tier: 3, col: 2, maxLevel: 5, archiveLevel: TIER_ARCHIVE[3],
    description: 'Sonar maps every weld, so engineers draft new designs faster.', baseCost: { obsidian: 2000, ventgas: 2000, orichalcum: 300 }, baseTime: 2100,
    effects: [{ kind: 'researchSpeed', pct: 6 }], requires: [{ id: 'hyperbaric_triage', level: 3 }] },
  { id: 'sovereign_dome', name: 'Sovereign Dome Reinforcement', branch: 'dome', tier: 4, col: 1, maxLevel: 5, archiveLevel: TIER_ARCHIVE[4],
    description: 'A second load-bearing shell: the dome shrugs off the trench and builds on.', baseCost: { obsidian: 6000, ventgas: 4000, rations: 2000, orichalcum: 560 }, baseTime: 4800,
    effects: [{ kind: 'integrity', pct: 6 }, { kind: 'buildSpeed', pct: 6 }], requires: [{ id: 'geothermal_exchangers', level: 3 }, { id: 'acoustic_blueprint', level: 3 }] },

  // ---- Trench Ballistics ----
  { id: 'cavitation_props', name: 'Cavitation-Free Propellers', branch: 'ballistics', tier: 1, col: 0, maxLevel: 10, archiveLevel: TIER_ARCHIVE[1],
    description: 'Silent, bubble-free blades: subs cross the trench faster.', baseCost: { ventgas: 380, obsidian: 160 }, baseTime: 270,
    effects: [{ kind: 'marchSpeed', pct: 4 }] },
  { id: 'harpoon_reels', name: 'Magnetic Harpoon Reels', branch: 'ballistics', tier: 1, col: 2, maxLevel: 10, archiveLevel: TIER_ARCHIVE[1],
    description: 'Electromagnetic reels fire harpoons at much higher velocity.', baseCost: { ventgas: 300, rations: 220 }, baseTime: 270,
    effects: [{ kind: 'troopAttack', pct: 3 }] },
  // Fleet Coordination I and II: one more march queue each (the 4th and 5th of the 8; core/actions.ts marchSlots).
  { id: 'fleet_coord_1', name: 'Fleet Coordination I', branch: 'ballistics', tier: 2, col: 1, maxLevel: 1, archiveLevel: TIER_ARCHIVE[2],
    description: 'A tactical relay net lets the Sub Dock run one more squad at once: +1 March Queue, permanently.', baseCost: { ventgas: 1800, obsidian: 1400, orichalcum: 120 }, baseTime: 1800,
    effects: [{ kind: 'marchQueue', pct: 1 }], requires: [{ id: 'cavitation_props', level: 3 }] },
  { id: 'fleet_coord_2', name: 'Fleet Coordination II', branch: 'ballistics', tier: 3, col: 1, maxLevel: 1, archiveLevel: TIER_ARCHIVE[3],
    description: 'Deep-band command links coordinate a further squad: +1 March Queue, permanently.', baseCost: { ventgas: 5200, rations: 3600, obsidian: 3200, orichalcum: 420 }, baseTime: 5400,
    effects: [{ kind: 'marchQueue', pct: 1 }], requires: [{ id: 'fleet_coord_1', level: 1 }, { id: 'decoy_flares', level: 3 }] },
  { id: 'decoy_flares', name: 'Acoustic Decoy Flares', branch: 'ballistics', tier: 2, col: 0, maxLevel: 10, archiveLevel: TIER_ARCHIVE[2],
    description: 'Noise-maker flares pull enemy torpedoes off your crews.', baseCost: { ventgas: 900, obsidian: 600, orichalcum: 60 }, baseTime: 660,
    effects: [{ kind: 'troopDefense', pct: 3 }], requires: [{ id: 'cavitation_props', level: 3 }] },
  { id: 'ore_warheads', name: 'Depleted-Ore Warheads', branch: 'ballistics', tier: 2, col: 2, maxLevel: 10, archiveLevel: TIER_ARCHIVE[2],
    description: 'Dense ore cores raise every torpedo\'s yield.', baseCost: { ventgas: 1000, obsidian: 500, orichalcum: 70 }, baseTime: 660,
    effects: [{ kind: 'troopAttack', pct: 4 }], requires: [{ id: 'harpoon_reels', level: 3 }] },
  { id: 'pressure_hulls', name: 'Reinforced Pressure Hulls', branch: 'ballistics', tier: 3, col: 0, maxLevel: 5, archiveLevel: TIER_ARCHIVE[3],
    description: 'Thicker submarine hull armor keeps crews alive under fire.', baseCost: { obsidian: 3200, rations: 1600, orichalcum: 300 }, baseTime: 2400,
    effects: [{ kind: 'troopHp', pct: 5 }, { kind: 'troopDefense', pct: 2 }], requires: [{ id: 'decoy_flares', level: 3 }] },
  { id: 'torpedo_lathes', name: 'Torpedo Lathe Automation', branch: 'ballistics', tier: 3, col: 2, maxLevel: 5, archiveLevel: TIER_ARCHIVE[3],
    description: 'Automated lathes in the Torpedo Works turn out crews and ordnance faster.', baseCost: { ventgas: 2800, rations: 2000, orichalcum: 260 }, baseTime: 2100,
    effects: [{ kind: 'trainSpeed', pct: 8 }], requires: [{ id: 'ore_warheads', level: 3 }] },
  { id: 'leviathan_protocols', name: 'Leviathan Strike Protocols', branch: 'ballistics', tier: 4, col: 1, maxLevel: 5, archiveLevel: TIER_ARCHIVE[4],
    description: 'Wolf-pack doctrine: bigger rallies and sweeps that hit harder.', baseCost: { ventgas: 5600, rations: 4000, obsidian: 3000, orichalcum: 600 }, baseTime: 4800,
    effects: [{ kind: 'marchCapacity', pct: 8 }, { kind: 'troopAttack', pct: 2 }], requires: [{ id: 'pressure_hulls', level: 3 }, { id: 'torpedo_lathes', level: 3 }] },
];
export const RESEARCH_BY_ID = Object.fromEntries(RESEARCH.map((r) => [r.id, r])) as Record<string, ResearchDef>;

const RES_LABEL: Record<ResourceId, string> = { obsidian: 'Abyssal Ore', ventgas: 'Hydrothermal Gas', rations: 'Kelp Rations', orichalcum: 'Abyssal Alloy', isotope: 'Abyssal Isotope' };
/** Short, player-facing label for one effect at a given total percentage. */
export function effectLabel(e: ResearchEffect, pct = e.pct): string {
  const p = `${+pct.toFixed(1)}%`;
  switch (e.kind) {
    case 'resProduction': return `+${p} ${RES_LABEL[e.res]} output`;
    case 'production': return `+${p} all resource output`;
    case 'storage': return `+${p} Supply Vault capacity`;
    case 'tileYield': return `+${p} held-outpost income`;
    case 'gasEfficiency': return `−${p} Hydrothermal Gas burn`;
    case 'buildSpeed': return `+${p} construction speed`;
    case 'researchSpeed': return `+${p} Trench Engineering speed`;
    case 'trainSpeed': return `+${p} sub commissioning speed`;
    case 'hospitalCap': return `+${p} Medbay capacity`;
    case 'healCost': return `−${p} triage cost`;
    case 'integrity': return `−${p} hull damage`;
    case 'heat': return `+${p} heat retention`;
    case 'marchSpeed': return `+${p} sub travel speed`;
    case 'marchCapacity': return `+${p} rally / sweep capacity`;
    case 'troopAttack': return `+${p} attack`;
    case 'troopDefense': return `+${p} defense`;
    case 'troopHp': return `+${p} crew HP`;
    case 'marchQueue': return `+${+pct.toFixed(0)} March Queue${pct === 1 ? '' : 's'}`;
  }
}
