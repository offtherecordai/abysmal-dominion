/**
 * Crafting and progression materials kept in one inventory bag (GameState.materials). The Pressure Rig, Trench
 * Isotopes, Benthic Symbionts and Recon Probes, the Observation Vault and the Sunken Freighter Escort all spend them;
 * they arrive through the `material` grant.
 */
export type MaterialId =
  | 'transitVouchers' | 'rigPlating' | 'isotopeSlivers' | 'schematics'
  | 'probeCatalysts' | 'helixSamples' | 'nutrientSlurry' | 'boreDrills' | 'bioCores';

/** `icon` is the plain-text glyph (logs, toasts); `art` names the painted icon in public/sprites/ui used in the UI. */
export interface MaterialDef { id: MaterialId; name: string; short: string; icon: string; art: string; tier: 'rare' | 'epic' | 'mythic'; blurb: string }

export const MATERIALS: Record<MaterialId, MaterialDef> = {
  transitVouchers: { id: 'transitVouchers', name: 'Transit Vouchers', short: 'Voucher', icon: '🎫', art: 'mat_transit_voucher', tier: 'rare', blurb: 'Upgrade a Sunken Freighter cargo manifest.' },
  rigPlating: { id: 'rigPlating', name: 'Rig Plating', short: 'Plating', icon: '🛡', art: 'mat_rig_plating', tier: 'epic', blurb: 'Raises Pressure Rig pieces a level.' },
  isotopeSlivers: { id: 'isotopeSlivers', name: 'Isotope Slivers', short: 'Slivers', icon: '🔷', art: 'mat_isotope_slivers', tier: 'epic', blurb: 'Refines Trench Isotopes.' },
  schematics: { id: 'schematics', name: 'Fabrication Schematics', short: 'Schematics', icon: '📐', art: 'mat_schematics', tier: 'mythic', blurb: 'Lifts a Pressure Rig piece to its next Mark.' },
  probeCatalysts: { id: 'probeCatalysts', name: 'Probe Catalysts', short: 'Catalysts', icon: '⚗', art: 'mat_probe_catalyst', tier: 'epic', blurb: 'Primes Recon Probes and Symbionts for mutation.' },
  helixSamples: { id: 'helixSamples', name: 'Helix Samples', short: 'Helix', icon: '🧬', art: 'mat_helix_sample', tier: 'mythic', blurb: 'Advances a companion\'s mutation tier.' },
  nutrientSlurry: { id: 'nutrientSlurry', name: 'Nutrient Slurry', short: 'Slurry', icon: '🧪', art: 'mat_nutrient_slurry', tier: 'rare', blurb: 'Levels Symbionts and Recon Probes.' },
  boreDrills: { id: 'boreDrills', name: 'Bore Drills', short: 'Drills', icon: '🪛', art: 'mat_bore_drill', tier: 'rare', blurb: 'Clears new sectors of the Observation Vault.' },
  bioCores: { id: 'bioCores', name: 'Bio-Cores', short: 'Cores', icon: '🧿', art: 'mat_bio_core', tier: 'rare', blurb: 'Glowing cores cut from sea monsters. Feed them to your Covenant\'s Leviathan Lure.' },
};
/** The material's name for a count: "1 Bore Drill", "3 Bore Drills" (names are stored plural). */
export const materialName = (id: MaterialId, n: number) => (n === 1 && MATERIALS[id].name.endsWith('s') ? MATERIALS[id].name.slice(0, -1) : MATERIALS[id].name);
export const MATERIAL_IDS = Object.keys(MATERIALS) as MaterialId[];
export const isMaterial = (v: unknown): v is MaterialId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(MATERIALS, v);
