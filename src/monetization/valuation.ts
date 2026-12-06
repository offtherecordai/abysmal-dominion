import { HERO_BY_ID } from '../data/heroes';
import { VEILS, tierForHours } from '../core/veil';
import type { Grant } from './catalog';

/**
 * Gem-equivalent valuation used for honest "XXX% value" labels.
 * Baseline: $1 buys 100 gems in the base gem pack. value% = contents ÷ (price × 100).
 */
export const GEM_VALUE = {
  speedupMinute: 1, batteryPack: 100, batteryCell: 30, silverKey: 60, goldKey: 300, shard: 30, mythicShard: 45, stamina: 2, skillManual: 8, combatManual: 3, relicEssence: 10, fuelCell: 60, troop: 0.6,
  resource: { obsidian: 0.01, ventgas: 0.012, rations: 0.008, orichalcum: 0.12 },
  heroUnlock: { rare: 400, epic: 1200, mythic: 3000 }, gearPerLevel: 30, gearPerStar: 250,
  builderDroneDay: 40, builderDronePermanent: 2500, skin: 1500, seasonPass: 6000,
} as const;

export function grantValue(g: Grant): number {
  switch (g.type) {
    case 'gems': return g.amount;
    case 'batteryPacks': return g.amount * GEM_VALUE.batteryPack;
    case 'batteryCells': return g.amount * GEM_VALUE.batteryCell;
    case 'speedupMinutes': return g.amount * GEM_VALUE.speedupMinute;
    case 'silverKeys': return g.amount * GEM_VALUE.silverKey;
    case 'goldKeys': return g.amount * GEM_VALUE.goldKey;
    case 'heroShards': return g.amount * (g.heroId !== 'universal' && HERO_BY_ID[g.heroId]?.rarity === 'mythic' ? GEM_VALUE.mythicShard : GEM_VALUE.shard);
    case 'heroUnlock': return GEM_VALUE.heroUnlock[HERO_BY_ID[g.heroId]?.rarity ?? 'rare'];
    case 'gear': return g.level * GEM_VALUE.gearPerLevel + (g.stars ?? 0) * GEM_VALUE.gearPerStar;
    case 'stamina': return g.amount * GEM_VALUE.stamina;
    case 'skillManuals': return g.amount * GEM_VALUE.skillManual;
    case 'combatManuals': return g.amount * GEM_VALUE.combatManual;
    case 'relicEssence': return g.amount * GEM_VALUE.relicEssence;
    case 'expManuals': return g.amount * GEM_VALUE.skillManual * 0.5;
    case 'blueprints': return g.amount * GEM_VALUE.relicEssence;
    case 'gearChest': return g.level * GEM_VALUE.gearPerLevel;
    case 'depthPass': return GEM_VALUE.seasonPass / 2;
    case 'fuelCells': return g.amount * GEM_VALUE.fuelCell;
    case 'troops': return Object.values(g.squad).reduce((a, n) => a + (n ?? 0), 0) * GEM_VALUE.troop;
    case 'resources': return Object.entries(g.bag).reduce((a, [r, n]) => a + (n ?? 0) * GEM_VALUE.resource[r as keyof typeof GEM_VALUE.resource], 0);
    case 'builderDrone': return g.days === 'permanent' ? GEM_VALUE.builderDronePermanent : g.days * GEM_VALUE.builderDroneDay;
    case 'monthlyCard': return g.tier === 'elite' ? g.days * (300 + 120 + 60 + 48) : g.days * (100 + 60 + 15);
    case 'seasonPass': return GEM_VALUE.seasonPass;
    case 'skin': return GEM_VALUE.skin;
    case 'vipPoints': return 0;
    case 'veil': return (VEILS[g.tier]?.value ?? 0) * g.amount;
    case 'teleport': return (g.kind === 'exact' ? 1500 : 200) * g.amount;
    case 'shield': return VEILS[tierForHours(g.hours)].value;
  }
}

export const bundleValue = (grants: Grant[]) => Math.round(grants.reduce((a, g) => a + grantValue(g), 0));
/** Displayed badges never exceed this, so "value" claims stay credible (and always understate the real ratio). */
export const VALUE_PCT_DISPLAY_CAP = 1000;
/** Percent value vs. the base gem rate, rounded down to the nearest 50% and capped for display. */
export function valuePct(grants: Grant[], usd: number): number {
  if (usd <= 0) return 0;
  return Math.min(VALUE_PCT_DISPLAY_CAP, Math.floor((bundleValue(grants) / (usd * 100)) * 100 / 50) * 50);
}
