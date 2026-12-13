/**
 * The Backpack: everything a commander is carrying, sorted into five folders. It reads the save and changes
 * nothing; using an item goes through the same commands as everywhere else in the game.
 */
import { BEACON_NAME, RARITY_NAME, GEAR_DEFS, GEAR_TIERS, gearTier, type Rarity } from '../data/heroes';
import { MATERIALS, type MaterialId } from '../data/materials';
import { RESOURCES, RESOURCE_IDS } from '../data/resources';
import type { Grant } from '../monetization/catalog';
import { CELL_CHARGE, HEAVY_CHARGE } from './economy';
import { exp } from './expstate';
import type { GameState } from './state';
import { VEILS, VEIL_TIERS, veilCount } from './veil';

export type PackTab = 'resources' | 'accel' | 'boosts' | 'gear' | 'other';
export const PACK_TABS: readonly PackTab[] = ['resources', 'accel', 'boosts', 'gear', 'other'];
/** Where a "GO" button on an item leads. */
export type PackGo = 'shop' | 'relay' | 'heroes' | 'forge' | 'map' | 'events';
export interface PackItem {
  id: string; name: string;
  /** One of it, for its picture and rarity colour. */ grant: Grant;
  /** The badge at the top of the square: what one is worth (60m, +30, 2h). */ unit?: string;
  count: number;
  /** How it is used from the Backpack: a slider of how many, on a timer for accelerators. */ use?: 'accel' | 'battery' | 'veil';
  /** For accelerators: minutes in one. */ minutes?: number;
  go?: PackGo;
}

/** Hydro-Accelerators are one pool of minutes; the Backpack shows it as the fewest pieces that add up to it. */
export const ACCEL_UNITS = [1440, 480, 180, 60, 15, 5, 1] as const;
export const accelUnitLabel = (m: number) => (m >= 60 ? `${m / 60}h` : `${m}m`);
export function accelStacks(minutes: number): { unit: number; count: number }[] {
  let left = Math.max(0, Math.floor(minutes));
  const out: { unit: number; count: number }[] = [];
  for (const unit of ACCEL_UNITS) { const count = Math.floor(left / unit); if (count) { out.push({ unit, count }); left -= count * unit; } }
  return out;
}

export function packItems(s: GameState): Record<PackTab, PackItem[]> {
  const e = exp(s);
  const resources: PackItem[] = [
    ...RESOURCE_IDS.map((r): PackItem => ({ id: `res:${r}`, name: RESOURCES[r].name, grant: { type: 'resources', bag: { [r]: 1 } }, count: Math.floor(s.resources[r]), go: 'shop' })),
    { id: 'crystals', name: 'Crystals', grant: { type: 'crystals', amount: 1 }, count: s.crystals, go: 'shop' },
  ];
  const accel: PackItem[] = accelStacks(s.acceleratorMinutes).map(({ unit, count }) => ({ id: `acc:${unit}`, name: `Hydro-Accelerator ${accelUnitLabel(unit)}`, grant: { type: 'acceleratorMinutes', amount: unit }, unit: accelUnitLabel(unit), count, use: 'accel', minutes: unit }));
  const boosts: PackItem[] = [
    { id: 'cell', name: 'Small Oxygen Canister', grant: { type: 'batteryCells', amount: 1 }, unit: `+${CELL_CHARGE}`, count: s.batteryCells, use: 'battery' },
    { id: 'pack', name: 'Large Oxygen Canister', grant: { type: 'batteryPacks', amount: 1 }, unit: `+${HEAVY_CHARGE}`, count: s.batteryPacks, use: 'battery' },
    ...VEIL_TIERS.map((t): PackItem => ({ id: `veil:${t}`, name: VEILS[t].name, grant: { type: 'veil', tier: t, amount: 1 }, unit: t, count: veilCount(s, t), use: 'veil' })),
    { id: 'fuel', name: 'Core Fuel Cell', grant: { type: 'fuelCells', amount: 1 }, count: s.storm?.fuelCells ?? 0, go: 'events' },
  ];
  const gear: PackItem[] = [
    ...s.armory.map((g, i): PackItem => ({ id: `gear:${i}`, name: `${GEAR_TIERS[gearTier(g.level) - 1].name} ${GEAR_DEFS[g.slot].label}`, grant: { type: 'gear', heroId: '', slot: g.slot, level: g.level, stars: g.stars }, unit: `+${g.level}`, count: 1, go: 'heroes' })),
    { id: 'blueprints', name: 'Gear Blueprint', grant: { type: 'blueprints', amount: 1 }, count: e.blueprints, go: 'forge' },
    { id: 'filament', name: 'Pulse Filament', grant: { type: 'relicEssence', amount: 1 }, count: s.relicEssence, go: 'heroes' },
    ...(Object.keys(MATERIALS) as MaterialId[]).map((id): PackItem => ({ id: `mat:${id}`, name: MATERIALS[id].name, grant: { type: 'material', id, amount: 1 }, count: Math.floor(s.materials?.[id] ?? 0) })),
  ];
  const other: PackItem[] = [
    { id: 'key:silver', name: BEACON_NAME.silver, grant: { type: 'silverKeys', amount: 1 }, count: s.silverKeys, go: 'relay' },
    { id: 'key:gold', name: BEACON_NAME.gold, grant: { type: 'goldKeys', amount: 1 }, count: s.goldKeys, go: 'relay' },
    ...(['rare', 'epic', 'mythic'] as Rarity[]).map((r): PackItem => ({ id: `tag:${r}`, name: `${RARITY_NAME[r]} Blank BioTag`, grant: { type: 'blankTags', rarity: r, amount: 1 }, count: s.blankTags?.[r] ?? 0, go: 'heroes' })),
    { id: 'skill', name: 'Skill Manual', grant: { type: 'skillManuals', amount: 1 }, count: s.skillManuals, go: 'heroes' },
    { id: 'combat', name: 'Combat Manual', grant: { type: 'combatManuals', amount: 1 }, count: s.combatManuals, go: 'heroes' },
    { id: 'sortie', name: 'Sortie Manual', grant: { type: 'expManuals', amount: 1 }, count: e.manuals, go: 'forge' },
    { id: 'tp:random', name: 'Random Teleport', grant: { type: 'teleport', kind: 'random', amount: 1 }, count: s.teleports?.random ?? 0, go: 'map' },
    { id: 'tp:exact', name: 'Exact Teleport', grant: { type: 'teleport', kind: 'exact', amount: 1 }, count: s.teleports?.exact ?? 0, go: 'map' },
  ];
  const held = (xs: PackItem[]) => xs.filter((x) => x.count > 0);
  return { resources, accel: held(accel), boosts: held(boosts), gear: held(gear), other: held(other) };
}

export const packItem = (s: GameState, id: string): PackItem | undefined => PACK_TABS.flatMap((t) => packItems(s)[t]).find((x) => x.id === id);
