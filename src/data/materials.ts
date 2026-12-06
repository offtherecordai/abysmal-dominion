/**
 * Crafting and progression materials kept in one inventory bag (GameState.materials). The Pressure Rig, Trench
 * Isotopes, Benthic Symbionts and Recon Probes, the Observation Vault and the Sunken Freighter Escort all spend them;
 * they arrive through the `material` grant.
 */
export type MaterialId =
  | 'transitVouchers' | 'rigPlating' | 'isotopeSlivers' | 'schematics'
  | 'probeCatalysts' | 'helixSamples' | 'nutrientSlurry' | 'boreDrills' | 'bioCores';

export interface MaterialDef { id: MaterialId; name: string; short: string; icon: string; tier: 'rare' | 'epic' | 'mythic'; blurb: string }

export const MATERIALS: Record<MaterialId, MaterialDef> = {
  transitVouchers: { id: 'transitVouchers', name: 'Transit Vouchers', short: 'Voucher', icon: '🎫', tier: 'rare', blurb: 'Upgrade a Sunken Freighter cargo manifest.' },
  rigPlating: { id: 'rigPlating', name: 'Rig Plating', short: 'Plating', icon: '🛡', tier: 'epic', blurb: 'Raises Pressure Rig pieces a level.' },
  isotopeSlivers: { id: 'isotopeSlivers', name: 'Isotope Slivers', short: 'Slivers', icon: '🔷', tier: 'epic', blurb: 'Refines Trench Isotopes.' },
  schematics: { id: 'schematics', name: 'Fabrication Schematics', short: 'Schematics', icon: '📐', tier: 'mythic', blurb: 'Lifts a Pressure Rig piece to its next Mark.' },
  probeCatalysts: { id: 'probeCatalysts', name: 'Probe Catalysts', short: 'Catalysts', icon: '⚗', tier: 'epic', blurb: 'Primes Recon Probes and Symbionts for mutation.' },
  helixSamples: { id: 'helixSamples', name: 'Helix Samples', short: 'Helix', icon: '🧬', tier: 'mythic', blurb: 'Advances a companion\'s mutation tier.' },
  nutrientSlurry: { id: 'nutrientSlurry', name: 'Nutrient Slurry', short: 'Slurry', icon: '🧪', tier: 'rare', blurb: 'Levels Symbionts and Recon Probes.' },
  boreDrills: { id: 'boreDrills', name: 'Bore Drills', short: 'Drills', icon: '🪛', tier: 'rare', blurb: 'Clears new sectors of the Observation Vault.' },
  bioCores: { id: 'bioCores', name: 'Bio-Cores', short: 'Cores', icon: '🧿', tier: 'rare', blurb: 'Glowing cores cut from sea monsters. Feed them to your Covenant\'s Leviathan Lure.' },
};
export const MATERIAL_IDS = Object.keys(MATERIALS) as MaterialId[];
export const isMaterial = (v: unknown): v is MaterialId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(MATERIALS, v);
