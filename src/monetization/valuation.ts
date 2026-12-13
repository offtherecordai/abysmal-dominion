import { HERO_BY_ID } from '../data/heroes';
import type { MaterialId } from '../data/materials';
import { VEILS, tierForHours } from '../core/veil';
import type { Grant } from './catalog';

/**
 * Crystal-equivalent valuation used for honest "XXX% value" labels.
 * Baseline: $1 buys 100 crystals in the base crystal pack. value% = contents ÷ (price × 100).
 */
export const CRYSTAL_VALUE = {
  acceleratorMinute: 1, batteryPack: 100, batteryCell: 30, silverKey: 60, goldKey: 300, signature: 30, mythicSignature: 45, tag: { rare: 40, epic: 60, mythic: 75 }, stamina: 2, skillManual: 8, combatManual: 3, relicEssence: 10, fuelCell: 60, troop: 0.6,
  resource: { obsidian: 0.01, ventgas: 0.012, rations: 0.008, orichalcum: 0.12, isotope: 0.2 },
  heroUnlock: { rare: 400, epic: 1200, mythic: 3000 }, gearPerLevel: 30, gearPerStar: 250,
  builderDroneDay: 40, builderDronePermanent: 2500, skin: 1500, seasonPass: 6000,
} as const;

/** Crystal value of one unit of each crafting material. */
export const MATERIAL_VALUE: Record<MaterialId, number> = { transitVouchers: 40, rigPlating: 6, isotopeSlivers: 4, schematics: 120, probeCatalysts: 25, helixSamples: 60, nutrientSlurry: 2, boreDrills: 30, bioCores: 3 };

export function grantValue(g: Grant): number {
  switch (g.type) {
    case 'crystals': return g.amount;
    case 'batteryPacks': return g.amount * CRYSTAL_VALUE.batteryPack;
    case 'batteryCells': return g.amount * CRYSTAL_VALUE.batteryCell;
    case 'acceleratorMinutes': return g.amount * CRYSTAL_VALUE.acceleratorMinute;
    case 'silverKeys': return g.amount * CRYSTAL_VALUE.silverKey;
    case 'goldKeys': return g.amount * CRYSTAL_VALUE.goldKey;
    case 'bioSignatures': return g.amount * (g.heroId !== 'universal' && HERO_BY_ID[g.heroId]?.rarity === 'mythic' ? CRYSTAL_VALUE.mythicSignature : CRYSTAL_VALUE.signature);
    case 'heroUnlock': return CRYSTAL_VALUE.heroUnlock[HERO_BY_ID[g.heroId]?.rarity ?? 'rare'];
    case 'blankTags': return g.amount * CRYSTAL_VALUE.tag[g.rarity];
    case 'tagDraw': return g.amount * CRYSTAL_VALUE.tag[g.rarity] * 0.8;
    case 'gear': return g.level * CRYSTAL_VALUE.gearPerLevel + (g.stars ?? 0) * CRYSTAL_VALUE.gearPerStar;
    case 'stamina': return g.amount * CRYSTAL_VALUE.stamina;
    case 'skillManuals': return g.amount * CRYSTAL_VALUE.skillManual;
    case 'combatManuals': return g.amount * CRYSTAL_VALUE.combatManual;
    case 'relicEssence': return g.amount * CRYSTAL_VALUE.relicEssence;
    case 'expManuals': return g.amount * CRYSTAL_VALUE.skillManual * 0.5;
    case 'blueprints': return g.amount * CRYSTAL_VALUE.relicEssence;
    case 'gearChest': return g.level * CRYSTAL_VALUE.gearPerLevel;
    case 'depthPass': return CRYSTAL_VALUE.seasonPass / 2;
    case 'fuelCells': return g.amount * CRYSTAL_VALUE.fuelCell;
    case 'troops': return Object.values(g.squad).reduce((a, n) => a + (n ?? 0), 0) * CRYSTAL_VALUE.troop;
    case 'resources': return Object.entries(g.bag).reduce((a, [r, n]) => a + (n ?? 0) * CRYSTAL_VALUE.resource[r as keyof typeof CRYSTAL_VALUE.resource], 0);
    case 'builderDrone': return g.days === 'permanent' ? CRYSTAL_VALUE.builderDronePermanent : g.days * CRYSTAL_VALUE.builderDroneDay;
    case 'marchQueue': return g.amount * 1200; // a permanent march queue, priced a little under a permanent Builder Drone
    case 'monthlyCard': return g.tier === 'elite' ? g.days * (300 + 120 + 60 + 48) : g.days * (100 + 60 + 15);
    case 'seasonPass': return CRYSTAL_VALUE.seasonPass;
    case 'skin': return CRYSTAL_VALUE.skin;
    case 'prestigePoints': return 0;
    case 'veil': return (VEILS[g.tier]?.value ?? 0) * g.amount;
    case 'teleport': return (g.kind === 'exact' ? 1500 : 200) * g.amount;
    case 'shield': return VEILS[tierForHours(g.hours)].value;
    case 'material': return g.amount * MATERIAL_VALUE[g.id];
    case 'pearls': return g.amount * 3;
    case 'frame': return 1500;
    case 'autoPass': return g.days * 150;
    case 'chips': return g.amount * 120;
  }
}

export const bundleValue = (grants: Grant[]) => Math.round(grants.reduce((a, g) => a + grantValue(g), 0));
/** Displayed badges never exceed this, so "value" claims stay credible (and always understate the real ratio). */
export const VALUE_PCT_DISPLAY_CAP = 1000;
/** Percent value vs. the base crystal rate, rounded down to the nearest 50% and capped for display. */
export function valuePct(grants: Grant[], usd: number): number {
  if (usd <= 0) return 0;
  return Math.min(VALUE_PCT_DISPLAY_CAP, Math.floor((bundleValue(grants) / (usd * 100)) * 100 / 50) * 50);
}
