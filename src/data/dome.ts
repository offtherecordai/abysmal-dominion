import type { BuildingId } from './buildings';

export type DomeTier = 1 | 2 | 3 | 4 | 5;

export interface DomeTierDef {
  tier: DomeTier;
  name: string;
  minMagmaCore: number;
  maxMagmaCore: number;
  /** Dome radius in world units — the dome physically grows. */
  radius: number;
  description: string;
  features: string[];
  /** Default palette (skins override). */
  palette: DomePalette;
}

export interface DomePalette { frame: string; frameHi: string; glass: string; glassOpacity: number; light: string; floor: string; accent: string }

export const DOME_TIERS: DomeTierDef[] = [
  { tier: 1, name: 'Salvage Pressure Dome', minMagmaCore: 1, maxMagmaCore: 5, radius: 220,
    description: 'A cramped riveted-iron sphere of patched glass, lit by dim amber lamps.',
    features: ['Riveted iron ribs', 'Patched glass panels', 'Dim amber lighting', '12 inner plots'],
    palette: { frame: '#4a4740', frameHi: '#8a8274', glass: '#5fa3a8', glassOpacity: 0.16, light: '#47c2ff', floor: '#3b342a', accent: '#2893c8' } },
  { tier: 2, name: 'Pressurized Brass Habitat', minMagmaCore: 6, maxMagmaCore: 10, radius: 300,
    description: 'A wider ribbed glass-and-brass dome with twin airlock gates and warm lanterns.',
    features: ['Ribbed brass frame', 'Twin airlock gates', 'Warm lantern ring', '+9 plots'],
    palette: { frame: '#25769f', frameHi: '#7bcbf3', glass: '#7fd3e6', glassOpacity: 0.18, light: '#70cfff', floor: '#2d414b', accent: '#57b0dc' } },
  { tier: 3, name: 'Sunken Vault Sanctuary', minMagmaCore: 11, maxMagmaCore: 15, radius: 380,
    description: 'The perimeter pushes outward to enclose drowned temple ruins, raised steel walkways and a submersible berth.',
    features: ['Encloses temple ruins', 'Elevated stone walkways', 'Submersible berth', '+5 plots'],
    palette: { frame: '#508caa', frameHi: '#9ed3ee', glass: '#8fe0ea', glassOpacity: 0.17, light: '#90daff', floor: '#314d5b', accent: '#92c9e4' } },
  { tier: 4, name: 'Cobalt Spire Citadel', minMagmaCore: 16, maxMagmaCore: 20, radius: 450,
    description: 'Concentric geodesic glass-and-gold domes, glowing thermal mirror arrays and radiant golden light.',
    features: ['Concentric geodesic domes', 'Thermal mirror arrays', 'Radiant gold interior', '+2 plots'],
    palette: { frame: '#389bcd', frameHi: '#b8e7ff', glass: '#a8f0ff', glassOpacity: 0.15, light: '#8ad8ff', floor: '#2b4e5f', accent: '#4dc4ff' } },
  { tier: 5, name: 'Sovereign Abyssal Metropolis', minMagmaCore: 21, maxMagmaCore: 30, radius: 520,
    description: 'A colossal steel-and-cobalt palace dome — the crown of the trench, visible across the world map.',
    features: ['Palace dome & spires', 'Customizable Dome Skins', 'Universe Map landmark', '+1 plot'],
    palette: { frame: '#46afe4', frameHi: '#d0efff', glass: '#b8f6ff', glassOpacity: 0.14, light: '#b0e5ff', floor: '#35596b', accent: '#7ad3ff' } },
];

export function domeTierFor(magmaCoreLevel: number): DomeTierDef {
  return DOME_TIERS.find((t) => magmaCoreLevel >= t.minMagmaCore && magmaCoreLevel <= t.maxMagmaCore) ?? DOME_TIERS[DOME_TIERS.length - 1];
}

export interface PlotDef {
  id: string;
  tier: DomeTier;
  /** World position: x across, z depth (negative = further back). */
  x: number;
  z: number;
  /** Fixed-purpose plot; otherwise open (choose from open-plot buildings). */
  fixed?: BuildingId;
}

/** 29 slots at full size: 19 fixed structures (one per building) and 10 open plots, spread over the four districts of the Dome map (ui/dome.ts DECK_AT). */
export const PLOTS: PlotDef[] = [
  // Tier 1 — Salvage Pressure Dome
  { id: 'p_magmacore', tier: 1, x: 0, z: -20, fixed: 'magmacore' },
  { id: 'p_barracks', tier: 1, x: -125, z: -70, fixed: 'barracks' },
  { id: 'p_exchanger', tier: 1, x: -82, z: 62, fixed: 'exchanger' },
  { id: 'p_dome', tier: 1, x: 85, z: 62, fixed: 'dome' },
  { id: 'o1', tier: 1, x: 125, z: -70 },
  { id: 'o2', tier: 1, x: -168, z: 12 },
  { id: 'o3', tier: 1, x: 168, z: 12 },
  { id: 'o4', tier: 1, x: 0, z: 108 },
  // Tier 2 — Pressurized Brass Habitat
  { id: 'p_archive', tier: 2, x: -190, z: -95, fixed: 'archive' },
  { id: 'p_beacon', tier: 2, x: 190, z: -95, fixed: 'relicbeacon' },
  { id: 'p_vault', tier: 2, x: -235, z: 58, fixed: 'vault' },
  { id: 'o5', tier: 2, x: 235, z: 58 },
  { id: 'o6', tier: 2, x: -120, z: 150 },
  // Tier 3 — Sunken Vault Sanctuary
  { id: 'p_temple', tier: 3, x: 0, z: -190, fixed: 'temple' },
  { id: 'p_subdock', tier: 3, x: 318, z: -10, fixed: 'subdock' },
  { id: 'p_hall', tier: 3, x: -318, z: -10, fixed: 'hall' },
  { id: 'o7', tier: 3, x: 245, z: 160 },
  { id: 'o8', tier: 3, x: -245, z: 160 },
  // Tier 4 — Orichalcum Spire Citadel
  { id: 'p_mirror', tier: 4, x: -340, z: -140, fixed: 'mirror' },
  { id: 'o9', tier: 4, x: 0, z: 196 },
  // Tier 5 — Sovereign Abyssal Metropolis
  { id: 'o10', tier: 5, x: 380, z: 110 },
  // The crew, military and command structures added with the four-district Dome (their tier follows the Magma Core level each needs).
  { id: 'p_messhall', tier: 1, x: -60, z: -120, fixed: 'messhall' },
  { id: 'p_quarters', tier: 1, x: -150, z: -150, fixed: 'quarters' },
  { id: 'p_sickbay', tier: 1, x: 60, z: -120, fixed: 'sickbay' },
  { id: 'p_hullbay', tier: 1, x: -60, z: 200, fixed: 'hullbay' },
  { id: 'p_spearbay', tier: 2, x: 60, z: 200, fixed: 'spearbay' },
  { id: 'p_diverbay', tier: 2, x: 110, z: 240, fixed: 'diverbay' },
  { id: 'p_bulkhead', tier: 2, x: 0, z: 240, fixed: 'bulkhead' },
  { id: 'p_goliathbay', tier: 2, x: 150, z: 220, fixed: 'goliathbay' },
];
export const PLOT_BY_ID = Object.fromEntries(PLOTS.map((p) => [p.id, p])) as Record<string, PlotDef>;
export const plotsForTier = (tier: number) => PLOTS.filter((p) => p.tier <= tier);
export const newPlotsAtTier = (tier: number) => PLOTS.filter((p) => p.tier === tier);

// ---------------- Cosmetic Dome Skins ----------------
export interface DomeSkin {
  id: string;
  name: string;
  description: string;
  /** 'crystals' skins are bought once with Crystals (`crystals`); 'exclusive' ones are only ever granted (owner / enforcers). */
  /** 'creator': The Creator's Citadel, one of one, owned by the game's creator only (core/creator.ts). */
  source: 'default' | 'store' | 'pass' | 'event' | 'crystals' | 'exclusive' | 'creator';
  sku?: string;
  crystals?: number;
  /** How the dome looks on the Trench Map: a tint over the dome sprite, its glow, and the ornament drawn on it. */
  map?: { filter: string; glow: string; crest: 'ring' | 'fins' | 'spire' | 'aegis' };
  palette?: Partial<DomePalette>;
  /** Extra stat flavor (small, cosmetic-first). */
  bonus?: string;
  /**
   * The art team's painting of the dome in this skin (public/sprites/skins/<file>.webp, plus <file>_thumb.webp), and
   * its size. It is the Shop and preview picture and your Home Dome on the Trench Map; the file name also picks the
   * skin's animation (ui/skinfx.ts). Skins without one fall back to the tinted map dome.
   */
  art?: { file: string; w: number; h: number };
}

export const DOME_SKINS: DomeSkin[] = [
  { id: 'default', name: 'Standard Issue', description: 'Brass-ribbed pressure glass over the city, a sonar mast on the rim and the reactor glowing at its heart.', source: 'default' , art: { file: 'standard_issue', w: 720, h: 524 } },
  { id: 'leviathan_bone', name: 'Leviathan Bone', description: 'Ivory ribs from a fallen leviathan, teal bioluminescent glass.', source: 'store', sku: 'skin_leviathan',
    palette: { frame: '#b7ced9', frameHi: '#eafcff', glass: '#3fe0c8', glassOpacity: 0.2, light: '#7ff3e0', accent: '#9ffcff' }, bonus: '+2% troop HP' , art: { file: 'leviathan_bone', w: 720, h: 591 } },
  { id: 'abyssal_ember', name: 'Abyssal Ember', description: 'Blackened iron frame veined with molten-red vent light.', source: 'store', sku: 'skin_ember',
    palette: { frame: '#1a1420', frameHi: '#ff3d5a', glass: '#ff5a7a', glassOpacity: 0.14, light: '#ff2a4a', accent: '#ff1f4f' }, bonus: '+3% heat output' , art: { file: 'abyssal_ember', w: 720, h: 600 } },
  { id: 'glacier_tide', name: 'Glacier Tide', description: 'Tidecaller Pack. Glacier walls and frost-crusted crystal spires round a glowing sapphire core, with the Tidecaller nameplate. Looks only: no stats.', source: 'store', sku: 'cosmetic_tidecaller',
    palette: { frame: '#0c4a6e', frameHi: '#e0f2fe', glass: '#7dd3fc', glassOpacity: 0.2, light: '#bae6fd', accent: '#38bdf8' },
    map: { filter: 'hue-rotate(8deg) saturate(1.2) brightness(1.15)', glow: '#7dd3fc', crest: 'ring' } , art: { file: 'glacier_tide', w: 720, h: 574 } },
  { id: 'sovereign_gold', name: 'Sovereign Pearl Crown', description: 'Abyssal Pass exclusive. Pearl domes in a gilded crown, navy anchor pennants and a golden beacon at the apex.', source: 'pass',
    palette: { frame: '#33bbff', frameHi: '#e0f5ff', glass: '#a8e2ff', glassOpacity: 0.16, light: '#b0e5ff', accent: '#00aaff' }, bonus: '+2% march speed' , art: { file: 'sovereign_pearl_crown', w: 649, h: 720 } },
  { id: 'magmacore_eclipse', name: 'Magma Core Eclipse', description: 'Abyssal Pass exclusive Magma Core + Dome set. A blackened shell ringed by a molten corona that flares from the core.', source: 'pass',
    palette: { frame: '#1d2a4a', frameHi: '#8fb8ff', glass: '#4a6aff', glassOpacity: 0.16, light: '#9fc4ff', accent: '#6fa0ff' }, bonus: '+2% research speed' , art: { file: 'magma_core_eclipse', w: 720, h: 517 } },
  { id: 'abyssal_citadel', name: 'Abyssal Citadel', description: 'Gunmetal battlements, turrets on every corner, radar masts and searchlights sweeping the trench.', source: 'crystals', crystals: 800,
    palette: { frame: '#1e3a8a', frameHi: '#93c5fd', glass: '#3b82f6', glassOpacity: 0.18, light: '#60a5fa', accent: '#38bdf8' },
    map: { filter: 'hue-rotate(32deg) saturate(1.55) brightness(.9)', glow: '#3b82f6', crest: 'ring' } , art: { file: 'abyssal_citadel', w: 720, h: 584 } },
  { id: 'leviathan_bastion', name: 'Leviathan Bastion', description: 'Spiked leviathan hide plated over the hull, twin turrets and sea-green life-tubes that breathe.', source: 'crystals', crystals: 1500,
    palette: { frame: '#0e7490', frameHi: '#a5f3fc', glass: '#22d3ee', glassOpacity: 0.2, light: '#67e8f9', accent: '#22d3ee' },
    map: { filter: 'hue-rotate(-14deg) saturate(1.35) brightness(1.08)', glow: '#22d3ee', crest: 'fins' } , art: { file: 'leviathan_bastion', w: 720, h: 566 } },
  { id: 'void_spire', name: 'Void Spire', description: 'Violet void glass caged in dark iron, crystal spires wreathed in orbiting energy rings.', source: 'crystals', crystals: 2500,
    palette: { frame: '#2e1065', frameHi: '#c4b5fd', glass: '#8b5cf6', glassOpacity: 0.2, light: '#a78bfa', accent: '#a78bfa' },
    map: { filter: 'hue-rotate(58deg) saturate(1.3) brightness(0.98)', glow: '#8b5cf6', crest: 'spire' } , art: { file: 'void_spire', w: 720, h: 576 } },
  // One of one, for ever: never sold, granted, rewarded, recoloured or renamed (docs/COSMETIC_GUIDELINES.md).
  { id: 'creators_citadel', name: "The Creator's Citadel", description: 'A royal castle of sapphire spires, gilded trim and a crowned glass dome, home of the architect of the Dominion. Creator Exclusive · 1 of 1 · permanently unobtainable. Looks only: no stats.', source: 'creator',
    palette: { frame: '#1e3a8a', frameHi: '#fde68a', glass: '#67e8f9', glassOpacity: 0.2, light: '#fcd34d', accent: '#fbbf24' }, art: { file: 'creators_citadel', w: 720, h: 669 } },
  { id: 'warden_aegis', name: 'Warden Aegis', description: 'Enforcer exclusive. A cyan and violet aegis that marks a dome under the Wardens\' watch.', source: 'exclusive',
    palette: { frame: '#172554', frameHi: '#e0f2fe', glass: '#67e8f9', glassOpacity: 0.22, light: '#a5f3fc', accent: '#67e8f9' },
    map: { filter: 'hue-rotate(30deg) saturate(1.45) brightness(1.1)', glow: '#67e8f9', crest: 'aegis' } },
];
export const SKIN_BY_ID = Object.fromEntries(DOME_SKINS.map((s) => [s.id, s])) as Record<string, DomeSkin>;

export function domePalette(tier: DomeTierDef, skinId: string): DomePalette {
  return { ...tier.palette, ...(SKIN_BY_ID[skinId]?.palette ?? {}) };
}
