import { BUILDINGS, BUILDING_IDS, type BuildingId } from '../data/buildings';
import { RESEARCH, RESEARCH_BY_ID, type ResearchEffect } from '../data/research';
import { RESOURCE_IDS, emptyBag, type FullResourceBag, type ResourceBag } from '../data/resources';
import { TROOPS, TROOP_TIERS, type TroopClass } from '../data/troops';
import { vipPerks } from '../monetization/vip';
import type { GameState } from './state';

export function scaledCost(base: ResourceBag, growth: number, level: number): FullResourceBag {
  const out = emptyBag();
  for (const r of RESOURCE_IDS) out[r] = Math.round((base[r] ?? 0) * Math.pow(growth, level - 1));
  return out;
}

export function researchBonus(state: GameState, kind: ResearchEffect['kind']): number {
  let pct = 0;
  for (const def of RESEARCH) if (def.effect.kind === kind) pct += def.effect.pct * (state.research[def.id] ?? 0);
  return pct;
}

export function buildingCost(id: BuildingId, toLevel: number) {
  const d = BUILDINGS[id];
  return scaledCost(d.baseCost, d.costGrowth, toLevel);
}

export function buildingTime(state: GameState, id: BuildingId, toLevel: number): number {
  const d = BUILDINGS[id];
  const raw = d.baseTime * Math.pow(d.timeGrowth, toLevel - 1);
  const speed = researchBonus(state, 'buildSpeed') + vipPerks(state).buildSpeedPct;
  return Math.max(1, Math.round(raw / (1 + speed / 100)));
}

export function researchCost(id: string, toLevel: number) {
  const d = RESEARCH_BY_ID[id];
  return scaledCost(d.baseCost, d.costGrowth, toLevel);
}

export function researchTime(state: GameState, id: string, toLevel: number): number {
  const d = RESEARCH_BY_ID[id];
  const raw = d.baseTime * Math.pow(d.timeGrowth, toLevel - 1);
  const speed = researchBonus(state, 'researchSpeed') + vipPerks(state).researchSpeedPct;
  return Math.max(1, Math.round(raw / (1 + speed / 100)));
}

export function storageCap(state: GameState): number {
  let cap = 5000;
  for (const id of BUILDING_IDS) {
    const per = BUILDINGS[id].storagePerLevel;
    if (per) cap += per * state.buildings[id];
  }
  return Math.round(cap * (1 + researchBonus(state, 'storage') / 100));
}

/** Net per-hour production for each resource (rations already net of troop upkeep). */
export function productionPerHour(state: GameState): FullResourceBag {
  const out = emptyBag();
  const mult = 1 + (researchBonus(state, 'production') + vipPerks(state).productionPct) / 100;
  for (const id of BUILDING_IDS) {
    const p = BUILDINGS[id].produces;
    const lvl = state.buildings[id];
    if (!p || lvl <= 0) continue;
    out[p.resource] += p.perHour * lvl * (1 + 0.08 * (lvl - 1)) * mult;
  }
  // Territory income from held thermal vents / sanctum.
  for (const t of state.world.tiles) {
    if (t.owner !== 'player') continue;
    for (const r of RESOURCE_IDS) out[r] += t.income[r] ?? 0;
  }
  for (const cls of Object.keys(TROOPS) as TroopClass[]) out.rations -= TROOPS[cls].upkeep * state.troops[cls];
  return out;
}

export function canAfford(state: GameState, cost: ResourceBag): boolean {
  return RESOURCE_IDS.every((r) => state.resources[r] >= (cost[r] ?? 0));
}
export function spend(state: GameState, cost: ResourceBag) {
  for (const r of RESOURCE_IDS) state.resources[r] -= cost[r] ?? 0;
}
/** Adds resources. Rewards may exceed storage cap (like most SLGs); production cannot. */
export function grant(state: GameState, bag: ResourceBag) {
  for (const r of RESOURCE_IDS) state.resources[r] += bag[r] ?? 0;
}

export function accrueProduction(state: GameState, dtSec: number) {
  const prod = productionPerHour(state);
  const cap = storageCap(state);
  for (const r of RESOURCE_IDS) {
    const delta = (prod[r] * dtSec) / 3600;
    const cur = state.resources[r];
    if (delta >= 0) state.resources[r] = cur >= cap ? cur : Math.min(cap, cur + delta);
    else state.resources[r] = Math.max(0, cur + delta);
  }
}

export function troopTier(state: GameState) {
  const lvl = state.buildings.barracks;
  let best: (typeof TROOP_TIERS)[number] = TROOP_TIERS[0];
  for (const t of TROOP_TIERS) if (lvl >= t.barracksLevel) best = t;
  return best;
}

export function trainCost(state: GameState, cls: TroopClass, count: number): FullResourceBag {
  const tier = troopTier(state);
  const out = emptyBag();
  const c = TROOPS[cls].cost as ResourceBag;
  for (const r of RESOURCE_IDS) out[r] = Math.round((c[r] ?? 0) * tier.costMult * count);
  return out;
}

export function trainTime(state: GameState, cls: TroopClass, count: number): number {
  const speed = researchBonus(state, 'trainSpeed') + vipPerks(state).trainSpeedPct;
  return Math.max(1, Math.round((TROOPS[cls].trainTime * count) / (1 + speed / 100)));
}

export function maxTrainBatch(state: GameState): number {
  return 50 + state.buildings.barracks * 25;
}
