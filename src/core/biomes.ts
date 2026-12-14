/**
 * The Trench Map's six biomes (Art Batch 24): regions of the sea floor with their own look. Each biome appears as
 * three broad fields set round the Citadel at its own depth: the Forbidden Depths and the Volcanic Fields inside the
 * Abysmal Core, the Midnight Rift and the Lost Empire in the Mid-Trench, the Graveyard and the Bioluminescent
 * Forests on the Outer Shelf. Placement is fixed geometry (no state), so every client draws the same fields.
 *
 * Biomes change the picture only: in a field, Strata Pockets of the biome's signature kind wear its deposit art
 * (a magma vent in the Volcanic Fields, wreck salvage in the Graveyard), and the biome's own props and creature live there. Yields,
 * levels and march times are exactly as anywhere else in their ring.
 */
import { CENTER, MAP_SCALE } from './mapgeo';
import type { NodeKind } from './fresh';

export type BiomeId = 'forest' | 'volcanic' | 'graveyard' | 'rift' | 'empire' | 'depths';
export interface BiomeDef {
  id: BiomeId; name: string; blurb: string;
  /** The Strata Pocket kind that wears the biome's deposit art inside its fields. */
  node: NodeKind; nodeName: string;
  creature: string;
  /** Distance of its fields from the Citadel, their radius (world units) and the first field's bearing (degrees). */
  ring: number; radius: number; bearing: number;
  /** How strongly its floor covers the depth ring's own floor (0-1). */
  floor: number;
}
const R = (n: number) => n * MAP_SCALE;
export const BIOMES: BiomeDef[] = [
  { id: 'depths', name: 'Forbidden Depths', blurb: 'The deepest ground on the map: pale, pressure-cracked rock and an eerie red glow from the vents below.',
    node: 'isotope', nodeName: 'Red Crystal Vein', creature: 'Crimson Lantern-Fish', ring: R(725), radius: R(210), bearing: 47, floor: 0.45 },
  { id: 'volcanic', name: 'Volcanic Fields', blurb: 'Black basalt split by lava seams; hydrothermal chimneys breathe orange smoke into the water.',
    node: 'gas', nodeName: 'Magma Vent', creature: 'Ember Crab', ring: R(850), radius: R(210), bearing: 107, floor: 0.8 },
  { id: 'rift', name: 'Midnight Rift', blurb: 'A near-black canyon edge falling into darkness, lit only by a faint blue glow from below.',
    node: 'isotope', nodeName: 'Rift Crystal Seam', creature: 'Rift Eel', ring: R(1075), radius: R(240), bearing: 17, floor: 0.82 },
  { id: 'empire', name: 'Lost Empire', blurb: 'The drowned ruins of an ancient civilisation: carved stone, toppled statues and faint golden glyph light.',
    node: 'ore', nodeName: 'Glyph-Gold Seam', creature: 'Gilded Nautilus', ring: R(1075), radius: R(240), bearing: 77, floor: 0.82 },
  { id: 'graveyard', name: 'The Graveyard', blurb: 'A field of sunken wrecks and old submarines: rust, torn hulls and a ghostly light.',
    node: 'alloy', nodeName: 'Wreck Salvage', creature: 'Bone-Fin', ring: R(1350), radius: R(280), bearing: 47, floor: 0.85 },
  { id: 'forest', name: 'Bioluminescent Forests', blurb: 'Towering glowing kelp and coral in soft cyan and violet light, with spores drifting through it all.',
    node: 'kelp', nodeName: 'Glow-Pearl Bed', creature: 'Lantern Angelfish', ring: R(1380), radius: R(280), bearing: 107, floor: 0.85 },
];
export const BIOME_BY_ID = Object.fromEntries(BIOMES.map((b) => [b.id, b])) as Record<BiomeId, BiomeDef>;

/** One field of a biome on the map. */
export interface BiomeField { id: string; biome: BiomeId; x: number; y: number; r: number }
/** Every field: three per biome, 120 degrees apart. */
export const BIOME_FIELDS: BiomeField[] = BIOMES.flatMap((b) => [0, 1, 2].map((k) => {
  const a = ((b.bearing + k * 120) * Math.PI) / 180;
  return { id: `${b.id}-${k}`, biome: b.id, x: Math.round(CENTER + Math.cos(a) * b.ring), y: Math.round(CENTER + Math.sin(a) * b.ring), r: b.radius };
}));
export const fieldById = (id: string) => BIOME_FIELDS.find((f) => f.id === id);

/** The field a point lies in (inside its rim), if any. */
export function biomeAt(x: number, y: number): BiomeField | null {
  for (const f of BIOME_FIELDS) if (Math.hypot(x - f.x, y - f.y) < f.r) return f;
  return null;
}
/** A Strata Pocket of a field's signature kind, inside the field's inner part, wears the biome's deposit art. */
export function pocketBiome(kind: NodeKind, x: number, y: number): BiomeId | null {
  const f = biomeAt(x, y);
  return f && Math.hypot(x - f.x, y - f.y) < f.r * 0.85 && BIOME_BY_ID[f.biome].node === kind ? f.biome : null;
}
