import { badgePct } from './covorder';
import { outpostPct } from './outposts';
import { gatherPct as sysGatherPct, marchPct as sysMarchPct, productionPct as sysProductionPct, repairPct as sysRepairPct } from './systems/bonuses';
import { clusterPct } from './accord';
import { OVERDRIVE, STORM_GAS_PCT, STORM_MARCH_SLOW_PCT, conservationMult, overdriveOn, stormActive } from './storm';
import { BAY_TROOPS, BUILDINGS, type BuildingId } from '../data/buildings';
import { domeTierFor } from '../data/dome';
import { RESEARCH, RESEARCH_BY_ID, type EffectKind } from '../data/research';
import { RESOURCE_IDS, emptyBag, type FullResourceBag, type ResourceBag, type ResourceId } from '../data/resources';
import { TROOPS, TROOP_TIERS, squadSize, squadSpeed, type Squad, type TroopClass } from '../data/troops';
import { DOCTRINE_BY_ID, type DoctrineId } from '../data/covenant';
import { reignPct } from './reign';
import { heroBonus } from './heroes';
import { prestigePerks } from '../monetization/prestige';
import type { GameState } from './state';

// ---------------- Pacing ----------------
/**
 * Magma Core upgrade time (seconds) to reach level L. Hand-tuned dopamine curve for the first session:
 * 10s → 1m → 5m → 15m → 1h, then multi-hour mid-game timers, then multi-day late game.
 */
export function magmaCoreSeconds(level: number): number {
  const table = [0, 5, 10, 60, 300, 900, 3600, 7200, 10800, 16200, 21600];
  if (level < table.length) return table[level];
  if (level <= 15) return Math.round(21600 * Math.pow(1.32, level - 10));
  return Math.round(magmaCoreSeconds(15) * Math.pow(1.22, level - 15));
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

/** Total Trench Engineering bonus (percent) of one kind; for resource output, optionally for one resource only. */
export function researchBonus(state: GameState, kind: EffectKind, res?: ResourceId): number {
  let pct = 0;
  for (const def of RESEARCH) {
    const lv = state.research[def.id] ?? 0;
    if (!lv) continue;
    for (const e of def.effects) if (e.kind === kind && (!res || (e.kind === 'resProduction' && e.res === res))) pct += e.pct * lv;
  }
  return pct;
}
/** % from the Observation Catalogue: +0.5% production per species photographed (core/minigames/discovery.ts). */
export const catalogueBonus = (state: GameState) => (state.mini?.disc ? Object.values(state.mini.disc.best).filter((v) => v > 0).length * 0.5 : 0);
/** % from a Covenant Doctrine (0 outside a Covenant). */
export function covenantBonus(state: GameState, id: DoctrineId): number {
  if (state.pact?.id) return (state.pactDoctrines?.[id]?.level ?? 0) * DOCTRINE_BY_ID[id].pctPerLevel;
  if (!state.covenant?.id) return 0;
  return (state.covenant.doctrines[id]?.level ?? 0) * DOCTRINE_BY_ID[id].pctPerLevel;
}
/**
 * Fleet travel time: Cavitation-Free Propellers, Swift Currents and the heroes' march bonuses (Rebreathers and
 * march skills) speed it up; a fleet sails at its slowest troop (Divers are fastest).
 */
export function marchTravel(state: GameState, seconds: number, squad?: Partial<Squad>, heroIds: (string | null | undefined)[] = []): number {
  const heroPct = heroIds.filter(Boolean).slice(0, 3).reduce((a, id, i) => a + heroBonus(state.heroes[id!], 'march') * (i === 0 ? 1 : 0.5), 0);
  const pct = researchBonus(state, 'marchSpeed') + outpostPct(state, 'marchPct') + covenantBonus(state, 'currents') + reignPct(state, 'march') + heroPct + sysMarchPct(state) + (overdriveOn(state) ? OVERDRIVE.marchPct : 0) + badgePct(state, 'march') + crewPct(state, 'subcrew') + setBonus(heroIds).march + factionStanding(state).march;
  const hull = squad && squadSize(squad) > 0 ? squadSpeed(squad) : 1;
  // High winds and violent currents: an Abyssal Pressure Storm slows every march.
  const storm = stormActive(state) ? 1 - STORM_MARCH_SLOW_PCT / 100 : 1;
  return Math.max(5, Math.round(seconds / ((1 + pct / 100) * hull * storm)));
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
export const magmaCoreLevel = (s: GameState) => level(s, 'magmacore');
/** The flat per-level bonus a building gives (BuildingDef.bonus), at its current level: 0 when it is not built. */
export const buildingBonus = (s: GameState, id: BuildingId) => (BUILDINGS[id].bonus?.perLevel ?? 0) * level(s, id);
/** Training speed (%) the bays add for one troop class: Hullguard Bay, Spearhead & Diver Bay, Goliath Hangar. */
export function bayTrainPct(s: GameState, cls: TroopClass): number {
  let pct = 0;
  for (const [b, troops] of Object.entries(BAY_TROOPS) as [BuildingId, readonly TroopClass[]][]) if (troops.includes(cls)) pct += buildingBonus(s, b);
  return pct;
}
export const domeTier = (s: GameState) => domeTierFor(magmaCoreLevel(s));

export function buildingCost(id: BuildingId, toLevel: number) { return scaled(BUILDINGS[id].baseCost, toLevel); }

export function buildingTime(state: GameState, id: BuildingId, toLevel: number): number {
  const raw = magmaCoreSeconds(toLevel) * BUILDINGS[id].timeScale;
  const speed = researchBonus(state, 'buildSpeed') + prestigePerks(state).buildSpeedPct + reignPct(state, 'build') + buildingBonus(state, 'quarters') + crewPct(state, 'worker');
  return Math.max(3, Math.round((raw / (1 + speed / 100)) * conservationMult(state)));
}

export function researchCost(id: string, toLevel: number) { return scaled(RESEARCH_BY_ID[id].baseCost, toLevel + 2); }
export function researchTime(state: GameState, id: string, toLevel: number): number {
  const raw = RESEARCH_BY_ID[id].baseTime * Math.pow(1.7, toLevel - 1);
  const speed = researchBonus(state, 'researchSpeed') + outpostPct(state, 'researchPct') + prestigePerks(state).researchSpeedPct + (state.skins.equipped === 'magmacore_eclipse' ? 2 : 0) + reignPct(state, 'research') + crewPct(state, 'scientist') + gridPct(state, 'research');
  return Math.max(3, Math.round(raw / (1 + speed / 100)));
}

export function storageCap(state: GameState): number {
  let cap = 6000;
  for (const p of Object.values(state.plots)) if (p.building) cap += (BUILDINGS[p.building].storagePerLevel ?? 0) * p.level;
  return Math.round(cap * (1 + researchBonus(state, 'storage') / 100));
}

// ---------------- Trench Medbay & vault (PvP pressure) ----------------
/**
 * Drydock Capacity: damaged Units beyond it sink outright, which keeps repairs (and upgrades) meaningful. Each Medbay
 * level adds 160 berths and each Magma Core level 40 more; Hyperbaric Triage research expands it further.
 */
export const hospitalCap = (s: GameState) => Math.round((250 + level(s, 'dome') * 160 + level(s, 'magmacore') * 40) * (1 + researchBonus(s, 'hospitalCap') / 100));
/** Repair speed bonus: +3% per Medbay level, Field Medics doctrine. */
export const repairSpeedPct = (s: GameState) => level(s, 'dome') * 3 + covenantBonus(s, 'medbay') + sysRepairPct(s);
/** Seconds to repair a batch of damaged subs. */
export function repairTime(s: GameState, squad: Partial<Squad>): number {
  const tier = troopTier(s);
  let raw = 0;
  for (const c of Object.keys(TROOPS) as TroopClass[]) raw += (squad[c] ?? 0) * TROOPS[c].trainTime * 0.6 * tier.costMult;
  return raw <= 0 ? 0 : Math.max(2, Math.round(raw / (1 + repairSpeedPct(s) / 100)));
}
/** Kelp Rations and Abyssal Alloy to repair n damaged subs, after Hyperbaric Triage. */
export function healCost(s: GameState, n: number): FullResourceBag {
  const m = Math.max(0.4, 1 - researchBonus(s, 'healCost') / 100);
  return { ...emptyBag(), rations: Math.round(n * 12 * m), orichalcum: Math.ceil(n * 0.4 * m) };
}
/** Resources below this per-type amount can never be raided. */
export const vaultProtected = (s: GameState) => 4000 + level(s, 'vault') * 5000;
/** Add casualties to the Medbay, respecting its capacity. Returns how many died. */
export function addWounded(s: GameState, cls: TroopClass, n: number): number {
  const inBay = squadSize(s.wounded) + (s.queues.repair?.squad ? squadSize(s.queues.repair.squad) : 0);
  const room = Math.max(0, hospitalCap(s) - inBay);
  const w = Math.min(room, Math.max(0, Math.floor(n)));
  s.wounded[cls] = (s.wounded[cls] ?? 0) + w;
  return Math.max(0, Math.floor(n)) - w;
}

// ---------------- Thermal survival ----------------
export interface ThermalStatus { heat: number; demand: number; gasBurn: number; surge: SurgeInfo | null; balance: number }
export interface SurgeInfo { name: string; startAt: number; endAt: number; active: boolean; intensity: number }

import { SURGE, SURGE_NAMES } from '../data/content';
import { crewPct } from './crewstate';
import { setBonus, standing as factionStanding } from './factions';
import { gridPct } from './powergrid';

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
  // An Abyssal Pressure Storm strains the core: it burns a little more gas, and nothing else.
  if (stormActive(state)) gasBurn *= 1 + STORM_GAS_PCT / 100;
  if (state.thermal.gasOut) heat *= 0.25;
  const tier = domeTier(state).tier;
  const surge = surgeAt(state);
  const base = [0, 32, 95, 175, 270, 390][tier] + magmaCoreLevel(state) * 2;
  const demand = Math.round(base * (surge?.active ? surge.intensity : 1));
  return { heat: Math.round(heat), demand, gasBurn: Math.round(gasBurn), surge, balance: Math.round(heat - demand) };
}

/** Production multiplier from dome integrity (cold & pressure damage slows the colony). */
export const integrityMult = (integrity: number) => (integrity >= 70 ? 1 : 0.35 + 0.65 * (integrity / 70));

// ---------------- Production ----------------
/** The multipliers every producer shares (research, Prestige, the Reign, systems, badges, Mess Hall, dome integrity). */
function producerMults(state: GameState) {
  const mult = (1 + (researchBonus(state, 'production') + prestigePerks(state).productionPct + reignPct(state, 'prod') + sysProductionPct(state) + badgePct(state, 'yield') + buildingBonus(state, 'messhall') + catalogueBonus(state) + crewPct(state, 'engineer') + gridPct(state, 'industry')) / 100) * integrityMult(Math.min(100, state.thermal.integrity + buildingBonus(state, 'sickbay')));
  const templeBonus = 1 + level(state, 'temple') * 0.03;
  const resMult = Object.fromEntries(RESOURCE_IDS.map((r) => [r, 1 + researchBonus(state, 'resProduction', r) / 100])) as Record<ResourceId, number>;
  return { mult, templeBonus, resMult };
}
function plotOutput(p: { building: BuildingId | null; level: number }, m: ReturnType<typeof producerMults>): { resource: ResourceId; perHour: number } | null {
  if (!p.building || !p.level) return null;
  const pr = BUILDINGS[p.building].produces;
  if (!pr) return null;
  return { resource: pr.resource, perHour: pr.perHour * p.level * (1 + 0.1 * (p.level - 1)) * m.mult * m.resMult[pr.resource] * (pr.resource === 'orichalcum' ? m.templeBonus : 1) };
}
/** What one building on a plot produces per hour (null for a plot that produces nothing). */
export function plotYield(state: GameState, plotId: string): { resource: ResourceId; perHour: number } | null {
  const p = state.plots[plotId];
  return p ? plotOutput(p, producerMults(state)) : null;
}
export function productionPerHour(state: GameState): FullResourceBag {
  const out = emptyBag();
  const m = producerMults(state);
  for (const p of Object.values(state.plots)) {
    const o = plotOutput(p, m);
    if (o) out[o.resource] += o.perHour;
  }
  const gatherMult = 1 + researchBonus(state, 'tileYield') / 100;
  for (const t of state.world.cells) if (t.owner === 'player') for (const r of RESOURCE_IDS) out[r] += (t.income[r] ?? 0) * gatherMult;
  const gather = prestigePerks(state).autoGatherPerHour;
  if (gather) { out.obsidian += gather * 0.35; out.ventgas += gather * 0.3; out.rations += gather * 0.3; out.orichalcum += gather * 0.05; }
  for (const cls of Object.keys(TROOPS) as TroopClass[]) out.rations -= TROOPS[cls].upkeep * (state.troops[cls] ?? 0);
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
  // A burning Thermal Breach (core/breach.ts) holds the hull where it is: no regeneration until it is out.
  if (th.heat >= th.demand) { if (!(state.breach?.until > state.now)) state.thermal.integrity = Math.min(100, state.thermal.integrity + 12 * h); }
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
  if (state.charge < cap3) state.charge = Math.min(cap3, state.charge + (dtSec / chargeRegenSec(state)) * (overdriveOn(state) ? OVERDRIVE.chargeMult : 1));
}

// ---------------- Searchlight Charge ----------------
/** The Searchlight pool: 120 Charge. */
export const CHARGE_BASE_CAP = 120;
export const CHARGE_REGEN_SEC = 300; // +1 Charge every 5 minutes
export const SCAN_COST = 10; // circular light pulse round the view
export const SWEEP_COST = 20; // 360° pulse ring
export const SCAN_SECONDS = 45; // how long one Scan keeps its circle lit
export const CELL_CHARGE = 30; // Small Battery Cell
export const HEAVY_CHARGE = 100; // Heavy Battery Pack
export const REFILL_CHARGE = 100; // Instant Crystal Refill
/** Crystal price of each Instant Refill in one UTC day: it climbs with every refill, and resets at midnight UTC. */
export const REFILL_COSTS = [60, 90, 120, 180, 240, 300, 400, 500, 650, 800] as const;
/** 120, plus any Prestige stamina-cap perk. */
/** Seconds per point of Searchlight Charge: the Trench Runner badge recovers it faster. */
export const chargeRegenSec = (s: GameState) => CHARGE_REGEN_SEC / (1 + badgePct(s, 'charge') / 100);
export const chargeCap = (s: GameState) => CHARGE_BASE_CAP + prestigePerks(s).staminaCapBonus;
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
  return { next: Math.ceil((1 - frac) * chargeRegenSec(s)), full: Math.ceil((cap - charge) * chargeRegenSec(s)) };
}

export const staminaCap = (s: GameState) => 120 + prestigePerks(s).staminaCapBonus;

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
  const speed = researchBonus(state, 'trainSpeed') + outpostPct(state, 'trainPct') + prestigePerks(state).trainSpeedPct + covenantBonus(state, 'drydock') + reignPct(state, 'train') + bayTrainPct(state, cls) + crewPct(state, 'guard') + gridPct(state, 'shipyard');
  return Math.max(2, Math.round(((TROOPS[cls].trainTime * troopTier(state).costMult * count) / (1 + speed / 100)) * conservationMult(state)));
}
export const maxTrainBatch = (s: GameState) => 40 + level(s, 'barracks') * 30;

/** Dredging speed bonus (%): Deep Harvest doctrine, Abyssal Dredge Hydraulics, and the fleet's heroes' gather skills. */
export function gatherBonus(state: GameState, heroIds: (string | null | undefined)[] = []): number {
  const heroPct = heroIds.filter(Boolean).slice(0, 3).reduce((a, id, i) => a + heroBonus(state.heroes[id!], 'gather') * (i === 0 ? 1 : 0.5), 0);
  return covenantBonus(state, 'harvest') + researchBonus(state, 'tileYield') + reignPct(state, 'gather') + heroPct + sysGatherPct(state) + clusterPct(state, 'dredgePct') + outpostPct(state, 'dredgePct') + badgePct(state, 'dredge') + crewPct(state, 'diver') + setBonus(heroIds).dredge + factionStanding(state).dredge;
}
