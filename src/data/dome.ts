import type { BuildingId } from './buildings';

export type DomeTier = 1 | 2 | 3 | 4 | 5;

export interface DomeTierDef {
  tier: DomeTier;
  name: string;
  minObelisk: number;
  maxObelisk: number;
  /** Dome radius in world units — the dome physically grows. */
  radius: number;
  description: string;
  features: string[];
  /** Default palette (skins override). */
  palette: DomePalette;
}

export interface DomePalette { frame: string; frameHi: string; glass: string; glassOpacity: number; light: string; floor: string; accent: string }

export const DOME_TIERS: DomeTierDef[] = [
  { tier: 1, name: 'Salvage Bathysphere', minObelisk: 1, maxObelisk: 5, radius: 220,
    description: 'A cramped riveted-iron sphere of patched glass, lit by dim amber lamps.',
    features: ['Riveted iron ribs', 'Patched glass panels', 'Dim amber lighting', '8 inner plots'],
    palette: { frame: '#4a4740', frameHi: '#8a8274', glass: '#5fa3a8', glassOpacity: 0.16, light: '#ffb347', floor: '#3b342a', accent: '#c47a2c' } },
  { tier: 2, name: 'Pressurized Brass Habitat', minObelisk: 6, maxObelisk: 10, radius: 300,
    description: 'A wider ribbed glass-and-brass dome with twin airlock gates and warm lanterns.',
    features: ['Ribbed brass frame', 'Twin airlock gates', 'Warm lantern ring', '+6 plots'],
    palette: { frame: '#9c7428', frameHi: '#f0cf7e', glass: '#7fd3e6', glassOpacity: 0.18, light: '#ffc870', floor: '#4a3f2e', accent: '#d9b45a' } },
  { tier: 3, name: 'Sunken Vault Sanctuary', minObelisk: 11, maxObelisk: 15, radius: 380,
    description: 'The perimeter pushes outward to enclose carved sandstone temple ruins, raised stone walkways and a submersible berth.',
    features: ['Encloses temple ruins', 'Elevated stone walkways', 'Submersible berth', '+6 plots'],
    palette: { frame: '#a88a52', frameHi: '#ecd3a0', glass: '#8fe0ea', glassOpacity: 0.17, light: '#ffd890', floor: '#5a4a32', accent: '#e2c594' } },
  { tier: 4, name: 'Orichalcum Spire Citadel', minObelisk: 16, maxObelisk: 20, radius: 450,
    description: 'Concentric geodesic glass-and-gold domes, glowing thermal mirror arrays and radiant golden light.',
    features: ['Concentric geodesic domes', 'Thermal mirror arrays', 'Radiant gold interior', '+4 plots'],
    palette: { frame: '#c9973c', frameHi: '#fff0b8', glass: '#a8f0ff', glassOpacity: 0.15, light: '#ffe08a', floor: '#5e4c2c', accent: '#ffd34d' } },
  { tier: 5, name: 'Sovereign Abyssal Metropolis', minObelisk: 21, maxObelisk: 30, radius: 520,
    description: 'A colossal golden-and-sandstone palace dome — the crown of the trench, visible across the world map.',
    features: ['Palace dome & spires', 'Customizable Dome Skins', 'World-map landmark', '+4 plots'],
    palette: { frame: '#e0b04a', frameHi: '#fff6d0', glass: '#b8f6ff', glassOpacity: 0.14, light: '#fff0b0', floor: '#6a5636', accent: '#ffe27a' } },
];

export function domeTierFor(obeliskLevel: number): DomeTierDef {
  return DOME_TIERS.find((t) => obeliskLevel >= t.minObelisk && obeliskLevel <= t.maxObelisk) ?? DOME_TIERS[DOME_TIERS.length - 1];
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

export const PLOTS: PlotDef[] = [
  // Tier 1 — Salvage Bathysphere
  { id: 'p_obelisk', tier: 1, x: 0, z: -20, fixed: 'obelisk' },
  { id: 'p_barracks', tier: 1, x: -125, z: -70, fixed: 'barracks' },
  { id: 'p_furnace', tier: 1, x: -82, z: 62, fixed: 'furnace' },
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
  { id: 'o7', tier: 2, x: 120, z: 150 },
  // Tier 3 — Sunken Vault Sanctuary
  { id: 'p_temple', tier: 3, x: 0, z: -190, fixed: 'temple' },
  { id: 'p_subdock', tier: 3, x: 318, z: -10, fixed: 'subdock' },
  { id: 'p_hall', tier: 3, x: -318, z: -10, fixed: 'hall' },
  { id: 'o8', tier: 3, x: -245, z: 160 },
  { id: 'o9', tier: 3, x: 245, z: 160 },
  { id: 'o10', tier: 3, x: 0, z: 196 },
  // Tier 4 — Orichalcum Spire Citadel
  { id: 'p_mirror', tier: 4, x: -340, z: -140, fixed: 'mirror' },
  { id: 'o11', tier: 4, x: 340, z: -140 },
  { id: 'o12', tier: 4, x: -380, z: 110 },
  { id: 'o13', tier: 4, x: 380, z: 110 },
  // Tier 5 — Sovereign Abyssal Metropolis
  { id: 'o14', tier: 5, x: -440, z: -40 },
  { id: 'o15', tier: 5, x: 440, z: -40 },
  { id: 'o16', tier: 5, x: -210, z: 250 },
  { id: 'o17', tier: 5, x: 210, z: 250 },
];
export const PLOT_BY_ID = Object.fromEntries(PLOTS.map((p) => [p.id, p])) as Record<string, PlotDef>;
export const plotsForTier = (tier: number) => PLOTS.filter((p) => p.tier <= tier);
export const newPlotsAtTier = (tier: number) => PLOTS.filter((p) => p.tier === tier);

// ---------------- Cosmetic Dome Skins ----------------
export interface DomeSkin {
  id: string;
  name: string;
  description: string;
  source: 'default' | 'store' | 'pass' | 'event';
  sku?: string;
  palette?: Partial<DomePalette>;
  /** Extra stat flavor (small, cosmetic-first). */
  bonus?: string;
}

export const DOME_SKINS: DomeSkin[] = [
  { id: 'default', name: 'Standard Issue', description: 'The tier\'s native architecture.', source: 'default' },
  { id: 'leviathan_bone', name: 'Leviathan Bone', description: 'Ivory ribs from a fallen leviathan, teal bioluminescent glass.', source: 'store', sku: 'skin_leviathan',
    palette: { frame: '#d8d0b8', frameHi: '#fffbea', glass: '#3fe0c8', glassOpacity: 0.2, light: '#7ff3e0', accent: '#9ffcff' }, bonus: '+2% troop HP' },
  { id: 'abyssal_ember', name: 'Abyssal Ember', description: 'Blackened iron frame veined with molten-red vent light.', source: 'store', sku: 'skin_ember',
    palette: { frame: '#2a1a14', frameHi: '#ff7a3d', glass: '#ff9a5a', glassOpacity: 0.14, light: '#ff6a2a', accent: '#ff5a1f' }, bonus: '+3% heat output' },
  { id: 'sovereign_gold', name: 'Sovereign Gilded Crown', description: 'Season Relic Pass exclusive. Solid orichalcum lattice and a crown spire.', source: 'pass',
    palette: { frame: '#ffcc33', frameHi: '#fffbe0', glass: '#ffe9a8', glassOpacity: 0.16, light: '#fff3b0', accent: '#ffd700' }, bonus: '+2% march speed' },
  { id: 'obelisk_eclipse', name: 'Obelisk Eclipse', description: 'Season Relic Pass exclusive Obelisk + Dome set. Midnight glass, cold blue core.', source: 'pass',
    palette: { frame: '#1d2a4a', frameHi: '#8fb8ff', glass: '#4a6aff', glassOpacity: 0.16, light: '#9fc4ff', accent: '#6fa0ff' }, bonus: '+2% research speed' },
];
export const SKIN_BY_ID = Object.fromEntries(DOME_SKINS.map((s) => [s.id, s])) as Record<string, DomeSkin>;

export function domePalette(tier: DomeTierDef, skinId: string): DomePalette {
  return { ...tier.palette, ...(SKIN_BY_ID[skinId]?.palette ?? {}) };
}
