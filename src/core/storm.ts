/**
 * The Abyssal Pressure Storm front: the weather of the calendar's Week A Saturday (core/calendar.ts). On that day each
 * Covenant also fights the storm's 20 waves (core/systems/covenantSurge.ts) at a time its officers lock in.
 *
 *   Forecast  the 24 hours before a storm: a countdown, the rules, and one free Core Fuel Cell to prepare with.
 *   Active    the whole Saturday (UTC): trench pressure strains the Magma Core (it burns a little more Hydrothermal Gas), high winds
 *             and violent currents slow every march by 10%, five storm bosses surface (core/spawns.ts; they are
 *             gone when it ends), some Gas and Kelp nodes surge, and Core Overdrive can be lit.
 *   Recovery  the rest of the cycle: the storm's rewards are logged once and the cycle resets.
 *
 * Nothing here ever destroys buildings, troops or progress. A dome short of fuel during a storm drops into
 * Low-Heat Conservation: build and training jobs started meanwhile take a little longer, and that is all.
 *
 * The schedule is the same for every player (it hangs off the clock, not the save); `shift` only exists so
 * playtesters can jump straight to a phase.
 */
import { currentOrNext, nextSlot } from './calendar';
import { hash01 } from './mapgeo';
import { log, type GameState } from './state';

const HOUR = 3_600_000;
export const STORM_ACTIVE_MS = 24 * HOUR, STORM_FORECAST_MS = 24 * HOUR;
/** High winds and violent currents: every march sails this much slower while the storm is overhead. */
export const STORM_MARCH_SLOW_PCT = 10;
export const OVERDRIVE_MS = 2 * HOUR;
/** Core Overdrive: +25% march speed, +20% hunt and dredging yield, Searchlight recharges half again as fast. */
export const OVERDRIVE = { marchPct: 25, yieldPct: 20, chargeMult: 1.5 } as const;
/** Extra Hydrothermal Gas the Magma Core burns while a storm is overhead. */
export const STORM_GAS_PCT = 10;
/** Low-Heat Conservation: under this much Gas or Kelp during a storm, new build and training jobs run this much slower. */
export const LOW_FUEL = 400, LOW_HEAT_SLOW_PCT = 10;
/** Share of Gas and Kelp nodes that surge during a storm. */
export const SURGE_NODE_SHARE = 0.3;
/** A surging node gathers this much faster and yields this much more. */
export const SURGE_NODE = { speedPct: 50, yieldPct: 50 } as const;
export const MAX_FREE_CELLS = 3;
export const SURGE_NODE_NAME = { gas: 'Exposed Thermal Vent', kelp: 'Sunken Salvage Pod' } as const;

export interface StormState {
  /** Playtest clock shift (ms) added to the schedule; 0 in normal play. */
  shift: number;
  overdriveUntil: number;
  /** Core Fuel Cells in the inventory: each lights Core Overdrive once. */
  fuelCells: number;
  /** The storm whose free forecast cell has been issued. */
  cellFor: number;
  /** The storm `score` counts for, and the storm whose rewards have been logged. */
  scoreFor: number; rewardedFor: number;
  /** Surge targets cleared or gathered during the scored storm. */
  score: number;
  /** Covenant Supply Crates received. */
  crates: number;
}
const FRESH: StormState = { shift: 0, overdriveUntil: 0, fuelCells: 0, cellFor: -1, scoreFor: -1, rewardedFor: -1, score: 0, crates: 0 };
/** Read-only view (older saves have no storm record yet). */
export const stormOf = (s: GameState): Readonly<StormState> => s.storm ?? FRESH;
const mut = (s: GameState): StormState => (s.storm ??= { ...FRESH });

export type StormPhase = 'forecast' | 'active' | 'cooldown';
export interface StormInfo {
  phase: StormPhase;
  /** The storm this refers to: the one overhead, the one forecast, or (in recovery) the one that just passed. */
  id: number;
  /** When that storm starts and ends (for recovery: the next storm). */
  startAt: number; endAt: number;
  /** When the current phase ends. */
  until: number;
}
export function stormInfo(s: GameState, t = s.now): StormInfo {
  const shift = stormOf(s).shift, T = t + shift, sl = currentOrNext(T, 'storm');
  const startAt = sl.startAt - shift, endAt = sl.endAt - shift;
  if (T >= sl.startAt) return { phase: 'active', id: sl.weekIdx, startAt, endAt, until: endAt };
  if (T >= sl.startAt - STORM_FORECAST_MS) return { phase: 'forecast', id: sl.weekIdx, startAt, endAt, until: startAt };
  return { phase: 'cooldown', id: sl.weekIdx - 1, startAt, endAt, until: startAt - STORM_FORECAST_MS };
}
export const stormActive = (s: GameState) => stormInfo(s).phase === 'active';
export const overdriveOn = (s: GameState) => stormOf(s).overdriveUntil > s.now;
/** Low-Heat Conservation: a storm is overhead and the dome is nearly out of Gas or Kelp. */
export const lowHeat = (s: GameState) => stormActive(s) && (s.resources.ventgas < LOW_FUEL || s.resources.rations < LOW_FUEL);
/** Multiplier on build and training time for jobs started now. */
export const conservationMult = (s: GameState) => (lowHeat(s) ? 1 + LOW_HEAT_SLOW_PCT / 100 : 1);

/** Playtest: jump the schedule to the start of a phase. Never offered in normal play. */
export function stormDebugSet(s: GameState, phase: StormPhase) {
  const st = mut(s), T = s.now + st.shift, cur = stormInfo(s);
  const next = nextSlot(T, 'storm');
  const want = phase === 'active' ? (cur.phase === 'active' ? T : next.startAt)
    : phase === 'forecast' ? (cur.phase === 'forecast' ? T : next.startAt - STORM_FORECAST_MS)
    : (cur.phase === 'cooldown' ? T : (cur.phase === 'active' ? cur.endAt + st.shift : next.endAt) + HOUR);
  st.shift += want - T;
  tickStorm(s);
}

/** Light Core Overdrive: one Core Fuel Cell, during an active storm, for two hours. */
export function activateOverdrive(s: GameState): { ok: true } | { ok: false; reason: string } {
  if (!stormActive(s)) return { ok: false, reason: 'Core Overdrive can only be lit during an Abyssal Pressure Storm' };
  if (overdriveOn(s)) return { ok: false, reason: 'Core Overdrive is already running' };
  const st = mut(s);
  if (st.fuelCells < 1) return { ok: false, reason: 'Needs 1 Core Fuel Cell' };
  st.fuelCells--; st.overdriveUntil = s.now + OVERDRIVE_MS;
  log(s, `Core Overdrive lit for 2 hours: +${OVERDRIVE.marchPct}% march speed, +${OVERDRIVE.yieldPct}% hunt and dredging yield, faster Searchlight recharge.`);
  return { ok: true };
}

export const addFuelCells = (s: GameState, n: number) => { mut(s).fuelCells += n; };
/** A storm boss on the map (or one a fleet is still sailing at): it surfaced with a storm and leaves with it. */
export const isSurgeSpawn = (s: GameState, spawnId: string | undefined): boolean => !!spawnId && s.monsters?.spawns.find((x) => x.id === spawnId)?.storm !== undefined;
/** A Gas or Kelp node the storm has laid bare: faster to gather, richer to haul. */
export function isSurgeNode(s: GameState, n: { id: string; kind: string } | undefined): n is { id: string; kind: 'gas' | 'kelp' } {
  const i = stormInfo(s);
  return !!n && i.phase === 'active' && (n.kind === 'gas' || n.kind === 'kelp') && hash01(`${s.rngSeed}:storm${i.id}:${n.id}`, 42) < SURGE_NODE_SHARE;
}
/** Count a surge target cleared or gathered toward this storm's recovery rewards. */
export function scoreSurge(s: GameState) {
  const i = stormInfo(s);
  if (i.phase !== 'active') return;
  const st = mut(s);
  if (st.scoreFor !== i.id) { st.scoreFor = i.id; st.score = 0; }
  st.score++;
}
/** What the recovery log pays for a storm's score. */
export function stormReward(score: number): { ventgas: number; rations: number; filament: number; cells: number } {
  const n = Math.min(10, score);
  return { ventgas: 400 * n, rations: 400 * n, filament: Math.floor(n / 2), cells: n >= 3 ? 1 : 0 };
}

/** Called from advance(): issues the forecast cell, announces the storm, and logs its rewards afterwards. */
export function tickStorm(s: GameState): boolean {
  const i = stormInfo(s), cur = stormOf(s);
  let changed = false;
  if (i.phase === 'forecast' && cur.cellFor < i.id) {
    const st = mut(s); st.cellFor = i.id;
    const free = st.fuelCells < MAX_FREE_CELLS;
    if (free) st.fuelCells++;
    log(s, `Abyssal Pressure Storm forecast: the surge arrives within 24 hours.${free ? ' A free Core Fuel Cell was issued for Core Overdrive.' : ''}`);
    changed = true;
  }
  if (i.phase === 'active' && cur.scoreFor !== i.id) {
    const st = mut(s); st.scoreFor = i.id; st.score = 0;
    log(s, 'The Abyssal Pressure Storm is overhead until midnight UTC. High winds and violent currents slow every march by 10%. Storm bosses have surfaced on the Trench Map; Core Overdrive can be lit.');
    changed = true;
  }
  if (i.phase !== 'active' && cur.scoreFor >= 0 && cur.rewardedFor < cur.scoreFor) {
    const st = mut(s), r = stormReward(st.score);
    st.rewardedFor = st.scoreFor;
    s.resources.ventgas += r.ventgas; s.resources.rations += r.rations; s.relicEssence += r.filament; st.fuelCells += r.cells;
    log(s, st.score
      ? `The Abyssal Pressure Storm has passed. Recovery log: ${st.score} surge target${st.score === 1 ? '' : 's'} cleared: +${r.ventgas} Hydrothermal Gas, +${r.rations} Kelp${r.filament ? `, +${r.filament} Pulse Filament${r.filament === 1 ? '' : 's'}` : ''}${r.cells ? ', +1 Core Fuel Cell' : ''}.`
      : 'The Abyssal Pressure Storm has passed. The dome held; no surge targets were cleared this time.');
    changed = true;
  }
  return changed;
}

/** A Covenant Supply Crate: a small gift every other member gets when one of them buys a Surge Supply pack. Purchased packs are the only source. */
export const COVENANT_CRATE = { ventgas: 300, rations: 300, charge: 10 } as const;
export function receiveCrate(s: GameState, from: string, pack: string) {
  s.resources.ventgas += COVENANT_CRATE.ventgas; s.resources.rations += COVENANT_CRATE.rations; s.charge += COVENANT_CRATE.charge;
  mut(s).crates++;
  log(s, `Covenant Supply Crate from ${from} (${pack}): +${COVENANT_CRATE.ventgas} Hydrothermal Gas, +${COVENANT_CRATE.rations} Kelp, +${COVENANT_CRATE.charge} Searchlight Charge.`);
}
/** SKUs that light the Covenant Supply Beacon. */
export const SURGE_PACKS = ['surge_overdrive_kit', 'abyssal_fleet_supply'];
