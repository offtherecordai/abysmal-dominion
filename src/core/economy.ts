import { BUILDINGS, type BuildingId } from '../data/buildings';
import { domeTierFor } from '../data/dome';
import { RESEARCH, RESEARCH_BY_ID, type ResearchEffect } from '../data/research';
import { RESOURCE_IDS, emptyBag, type FullResourceBag, type ResourceBag } from '../data/resources';
import { TROOPS, TROOP_TIERS, type TroopClass } from '../data/troops';
import { vipPerks } from '../monetization/vip';
import type { GameState } from './state';

// ---------------- Pacing ----------------
/**
 * Magma Core upgrade time (seconds) to reach level L. Hand-tuned dopamine curve for the first session:
 * 10s → 1m → 5m → 15m → 1h, then multi-hour mid-game timers, then multi-day late game.
 */
export function obeliskSeconds(level: number): number {
  const table = [0, 5, 10, 60, 300, 900, 3600, 7200, 10800, 16200, 21600];
  if (level < table.length) return table[level];
  if (level <= 15) return Math.round(21600 * Math.pow(1.32, level - 10));
  return Math.round(obeliskSeconds(15) * Math.pow(1.22, level - 15));
}

/**
 * Cost multiplier for level L. Gentle 1.38× per level through L8 so early play flows, then 1.62× per level:
 * production grows roughly linearly, so this is where the intentional resource bottleneck appears.
 */
export function costCurve(level: number): number {
  return level <= 8 ? Math.pow(1.38, level - 1) : Math.pow(1.38, 7) * Math.pow(1.62, level - 8);
}

export function scaled(base: ResourceBag, level: number): FullResourceBag {
  const out = emptyBag();
  const m = costCurve(level);
  for (const r of RESOURCE_IDS) {
    let v = (base[r] ?? 0) * m;
    // Orichalcum only enters the bill from L6 — then it becomes the bottleneck resource.
    if (r === 'orichalcum' && level < 6) v = 0;
    out[r] = Math.round(v);
  }
  return out;
}

export function researchBonus(state: GameState, kind: ResearchEffect['kind']): number {
  let pct = 0;
  for (const def of RESEARCH) if (def.effect.kind === kind) pct += def.effect.pct * (state.research[def.id] ?? 0);
  return pct;
}

// ---------------- Building lookups ----------------
/** Highest level of a building across all plots (unique buildings live on one plot). */
export function level(state: GameState, id: BuildingId): number {
  let m = 0;
  for (const p of Object.values(state.plots)) if (p.building === id && p.level > m) m = p.level;
  return m;
}
export function totalLevels(state: GameState, id: BuildingId): number {
  let s = 0;
  for (const p of Object.values(state.plots)) if (p.building === id) s += p.level;
  return s;
}
export const obeliskLevel = (s: GameState) => level(s, 'obelisk');
export const domeTier = (s: GameState) => domeTierFor(obeliskLevel(s));

export function buildingCost(id: BuildingId, toLevel: number) { return scaled(BUILDINGS[id].baseCost, toLevel); }

export function buildingTime(state: GameState, id: BuildingId, toLevel: number): number {
  const raw = obeliskSeconds(toLevel) * BUILDINGS[id].timeScale;
  const speed = researchBonus(state, 'buildSpeed') + vipPerks(state).buildSpeedPct;
  return Math.max(3, Math.round(raw / (1 + speed / 100)));
}

export function researchCost(id: string, toLevel: number) { return scaled(RESEARCH_BY_ID[id].baseCost, toLevel + 2); }
export function researchTime(state: GameState, id: string, toLevel: number): number {
  const raw = RESEARCH_BY_ID[id].baseTime * Math.pow(1.7, toLevel - 1);
  const speed = researchBonus(state, 'researchSpeed') + vipPerks(state).researchSpeedPct + (state.skins.equipped === 'obelisk_eclipse' ? 2 : 0);
  return Math.max(3, Math.round(raw / (1 + speed / 100)));
}

export function storageCap(state: GameState): number {
  let cap = 6000;
  for (const p of Object.values(state.plots)) if (p.building) cap += (BUILDINGS[p.building].storagePerLevel ?? 0) * p.level;
  return Math.round(cap * (1 + researchBonus(state, 'storage') / 100));
}

// ---------------- Hospital & vault (PvP pressure) ----------------
/** Wounded beyond this capacity die outright — keeps healing (and infirmary upgrades) meaningful. */
export const hospitalCap = (s: GameState) => 300 + level(s, 'barracks') * 90 + level(s, 'dome') * 60;
/** Resources below this per-type amount can never be raided. */
export const vaultProtected = (s: GameState) => 4000 + level(s, 'vault') * 5000;
/** Add casualties to the infirmary, respecting its capacity. Returns how many died. */
export function addWounded(s: GameState, cls: TroopClass, n: number): number {
  const room = Math.max(0, hospitalCap(s) - (s.wounded.ironclad + s.wounded.rifleman + s.wounded.sapper));
  const w = Math.min(room, Math.max(0, Math.floor(n)));
  s.wounded[cls] += w;
  return Math.max(0, Math.floor(n)) - w;
}

// ---------------- Thermal survival ----------------
export interface ThermalStatus { heat: number; demand: number; gasBurn: number; surge: SurgeInfo | null; balance: number }
export interface SurgeInfo { name: string; startAt: number; endAt: number; active: boolean; intensity: number }

import { SURGE, SURGE_NAMES } from '../data/content';

/** Deterministic surge schedule: first ~25 min after start, then every 6h, 45 min long. */
export function surgeAt(state: GameState, t = state.now): SurgeInfo | null {
  const first = state.createdAt + SURGE.firstAfterMin * 60_000;
  const period = SURGE.periodHours * 3_600_000;
  const dur = SURGE.durationMin * 60_000;
  if (t < first - SURGE.warningMin * 60_000) return null;
  const k = Math.max(0, Math.floor((t - first) / period));
  // Current or next window.
  for (const i of [k, k + 1]) {
    const startAt = first + i * period, endAt = startAt + dur;
    if (t < endAt && t >= startAt - SURGE.warningMin * 60_000) {
      return { name: SURGE_NAMES[i % 2], startAt, endAt, active: t >= startAt, intensity: 1.6 + 0.15 * Math.min(6, i) };
    }
  }
  return null;
}

export function nextSurgeStart(state: GameState): number {
  const first = state.createdAt + SURGE.firstAfterMin * 60_000;
  if (state.now < first) return first;
  const period = SURGE.periodHours * 3_600_000;
  return first + Math.ceil((state.now - first) / period) * period;
}

export function thermal(state: GameState): ThermalStatus {
  let heat = 25, gasBurn = 0;
  for (const p of Object.values(state.plots)) {
    if (!p.building || !p.level) continue;
    const d = BUILDINGS[p.building];
    heat += (d.heatPerLevel ?? 0) * p.level;
    gasBurn += (d.gasBurnPerLevel ?? 0) * p.level;
  }
  heat *= 1 + (researchBonus(state, 'heat') + (state.skins.equipped === 'abyssal_ember' ? 3 : 0)) / 100;
  gasBurn *= Math.max(0.3, 1 - researchBonus(state, 'gasEfficiency') / 100);
  if (state.thermal.gasOut) heat *= 0.25;
  const tier = domeTier(state).tier;
  const surge = surgeAt(state);
  const base = [0, 32, 95, 175, 270, 390][tier] + obeliskLevel(state) * 2;
  const demand = Math.round(base * (surge?.active ? surge.intensity : 1));
  return { heat: Math.round(heat), demand, gasBurn: Math.round(gasBurn), surge, balance: Math.round(heat - demand) };
}

/** Production multiplier from dome integrity (cold & pressure damage slows the colony). */
export const integrityMult = (integrity: number) => (integrity >= 70 ? 1 : 0.35 + 0.65 * (integrity / 70));

// ---------------- Production ----------------
export function productionPerHour(state: GameState): FullResourceBag {
  const out = emptyBag();
  const mult = (1 + (researchBonus(state, 'production') + vipPerks(state).productionPct) / 100) * integrityMult(state.thermal.integrity);
  const templeBonus = 1 + level(state, 'temple') * 0.03;
  for (const p of Object.values(state.plots)) {
    if (!p.building || !p.level) continue;
    const pr = BUILDINGS[p.building].produces;
    if (!pr) continue;
    out[pr.resource] += pr.perHour * p.level * (1 + 0.1 * (p.level - 1)) * mult * (pr.resource === 'orichalcum' ? templeBonus : 1);
  }
  for (const t of state.world.tiles) if (t.owner === 'player') for (const r of RESOURCE_IDS) out[r] += t.income[r] ?? 0;
  const gather = vipPerks(state).autoGatherPerHour;
  if (gather) { out.obsidian += gather * 0.35; out.ventgas += gather * 0.3; out.rations += gather * 0.3; out.orichalcum += gather * 0.05; }
  for (const cls of Object.keys(TROOPS) as TroopClass[]) out.rations -= TROOPS[cls].upkeep * state.troops[cls];
  out.ventgas -= thermal(state).gasBurn;
  return out;
}

export function canAfford(state: GameState, cost: ResourceBag): boolean {
  return RESOURCE_IDS.every((r) => state.resources[r] >= (cost[r] ?? 0));
}
export function shortfall(state: GameState, cost: ResourceBag): ResourceBag {
  const out: ResourceBag = {};
  for (const r of RESOURCE_IDS) { const d = (cost[r] ?? 0) - state.resources[r]; if (d > 0) out[r] = Math.ceil(d); }
  return out;
}
export function spend(state: GameState, cost: ResourceBag) { for (const r of RESOURCE_IDS) state.resources[r] -= cost[r] ?? 0; }
export function grantResources(state: GameState, bag: ResourceBag) { for (const r of RESOURCE_IDS) state.resources[r] += bag[r] ?? 0; }

export function accrue(state: GameState, dtSec: number) {
  if (dtSec <= 0) return;
  // Thermal integrity
  const th = thermal(state);
  const h = dtSec / 3600;
  if (th.heat >= th.demand) state.thermal.integrity = Math.min(100, state.thermal.integrity + 12 * h);
  else {
    const deficit = (th.demand - th.heat) / th.demand;
    const resist = Math.max(0.2, 1 - researchBonus(state, 'integrity') / 100);
    state.thermal.integrity = Math.max(0, state.thermal.integrity - deficit * 45 * resist * h);
  }
  // Resources
  const prod = productionPerHour(state);
  const cap = storageCap(state);
  for (const r of RESOURCE_IDS) {
    const delta = prod[r] * h;
    const cur = state.resources[r];
    if (delta >= 0) state.resources[r] = cur >= cap ? cur : Math.min(cap, cur + delta);
    else state.resources[r] = Math.max(0, cur + delta);
  }
  state.thermal.gasOut = state.resources.ventgas <= 0.5;
  // Stamina: 1 per 3 minutes up to cap (6h from empty → brings players back 3-4×/day).
  const cap2 = staminaCap(state);
  if (state.stamina < cap2) state.stamina = Math.min(cap2, state.stamina + dtSec / 180);
  // Searchlight Charge: +1 every 5 minutes, only while below the cap (items can push it past the cap).
  const cap3 = chargeCap(state);
  if (state.charge < cap3) state.charge = Math.min(cap3, state.charge + dtSec / CHARGE_REGEN_SEC);
}

// ---------------- Searchlight Charge ----------------
/** Charge pool at Magma Core 1; each Magma Core level adds 2 more. */
export const CHARGE_BASE_CAP = 120;
export const CHARGE_REGEN_SEC = 300; // +1 Charge every 5 minutes
export const SCAN_COST = 10; // focused beam for an aiming window
export const SWEEP_COST = 20; // 360° pulse ring
export const SCAN_SECONDS = 18; // how long one Scan keeps the beam on
export const CELL_CHARGE = 30; // Small Battery Cell
export const HEAVY_CHARGE = 100; // Heavy Battery Pack
export const REFILL_CHARGE = 100; // Instant Crystal Refill
/** Crystal price of each Instant Refill in one UTC day: it climbs with every refill, and resets at midnight UTC. */
export const REFILL_COSTS = [60, 90, 120, 180, 240, 300, 400, 500, 650, 800] as const;
export const chargeCap = (s: GameState) => CHARGE_BASE_CAP + 2 * Math.max(0, obeliskLevel(s) - 1);
export const utcDay = (ms: number) => Math.floor(ms / 86_400_000);
/** Refills used today, and what the next one costs (null when today's refills are used up). */
export function refillInfo(s: GameState): { used: number; cost: number | null } {
  const used = s.chargeRefills.day === utcDay(s.now) ? s.chargeRefills.count : 0;
  return { used, cost: used < REFILL_COSTS.length ? REFILL_COSTS[used] : null };
}
/** Seconds until the next +1 and until the pool is full again (0 when at or above the cap). */
export function chargeTimers(s: GameState, charge = s.charge): { next: number; full: number } {
  const cap = chargeCap(s);
  if (charge >= cap) return { next: 0, full: 0 };
  const frac = charge - Math.floor(charge);
  return { next: Math.ceil((1 - frac) * CHARGE_REGEN_SEC), full: Math.ceil((cap - charge) * CHARGE_REGEN_SEC) };
}

export const staminaCap = (s: GameState) => 120 + vipPerks(s).staminaCapBonus;

// ---------------- Troops ----------------
export function troopTier(state: GameState) {
  const lvl = level(state, 'barracks');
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
  return Math.max(2, Math.round((TROOPS[cls].trainTime * troopTier(state).costMult * count) / (1 + speed / 100)));
}
export const maxTrainBatch = (s: GameState) => 40 + level(s, 'barracks') * 30;
