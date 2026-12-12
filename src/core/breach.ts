/**
 * Thermal Breach: what a lost Dome Siege defense does to your dome.
 *
 * A raid that gets through (there was no Ghost Veil up to bounce it) cracks the hull and lights a 30-minute burn.
 * While it burns, Base Hull Integrity (`state.thermal.integrity`, 0-100) drains and does not regenerate. The
 * commander can:
 *  - Extinguish: pay Crystals (by the minutes of burn left) and the breach is out at once;
 *  - Repair: pay Abyssal Ore and Hydrothermal Gas to patch hull points back, burning or not.
 * A further lost defense restarts the 30 minutes. If the hull reaches 0 the breach is cleared and the dome is
 * force-teleported at random to open water on Ring 3 or Ring 4, well out of the Dead Zone: every fleet sailing
 * on the old coordinate loses it, and a system notice with the new (X, Y) waits until it is acknowledged.
 *
 * The rules live here so the browser and the game server agree on them. The map art and the status screens are
 * ui/breach.ts.
 */
import { landingCheck } from './citadel';
import { magmaCoreLevel, researchBonus, spend } from './economy';
import { GRID, MAP_SCALE, R_CORE, R_DEAD, R_MID, centerDist, fromCoord, tilePos, toCoord } from './mapgeo';
import { nextRandom } from './rng';
import { rehomeMonsters } from './spawns';
import { HOUR, MIN, log, type GameState } from './state';
import { RESOURCES, type ResourceBag } from '../data/resources';
import { RECOVERY_VEIL_MIN, recoveryVeil, veiled } from './veil';
import { homeTile, type Tile } from './world';

/** How long a breach burns. */
export const BREACH_BURN_MIN = 30;
/** Hull points lost per minute of burn: 75 over a full window, so a sound hull survives one breach and a damaged one does not. */
export const BREACH_DRAIN_PER_MIN = 2.5;
/** Hull integrity the crew restores after a forced teleport. */
export const BREACH_REBUILT_HULL = 40;
/** Extinguishing costs this many Crystals per minute of burn left (rounded up), and never less than the floor. */
export const EXTINGUISH_CRYSTALS_PER_MIN = 4;
export const EXTINGUISH_MIN_CRYSTALS = 10;

export type BreachResult = { ok: true } | { ok: false; reason: string };
const fail = (reason: string): BreachResult => ({ ok: false, reason });

// ---------------- Rings ----------------
/**
 * The trench's rings, counted out from The Sunken Citadel: 1 is the Dead Zone (with the Citadel's core ring),
 * 2 the Abysmal Core, 3 the Mid-Trench, 4 the Outer Shelf.
 */
export const RING_NAME = ['', 'Dead Zone', 'Abysmal Core', 'Mid-Trench', 'Outer Shelf'] as const;
export type Ring = 1 | 2 | 3 | 4;
export const ringAt = (x: number, y: number): Ring => { const r = centerDist(x, y); return r < R_DEAD ? 1 : r < R_CORE ? 2 : r < R_MID ? 3 : 4; };
/** A forced teleport only ever lands out here. */
export const FORCED_TELEPORT_RINGS: readonly Ring[] = [3, 4];

// ---------------- The burn ----------------
/** True while your dome is burning: the map swaps the dome for its Thermal-Breach art. */
export const thermalBreachActive = (s: GameState) => s.breach.until > s.now;
export const breachLeft = (s: GameState) => Math.max(0, s.breach.until - s.now);
/** Base Hull Integrity as the gauges show it. */
export const hullPct = (s: GameState) => Math.max(0, Math.min(100, Math.round(s.thermal.integrity)));
/** Hull points lost per minute right now. Dome Integrity research slows the burn, by up to half. */
export const burnRate = (s: GameState) => BREACH_DRAIN_PER_MIN * Math.max(0.5, 1 - researchBonus(s, 'integrity') / 200);
/** Minutes until the hull gives out if nothing is done, or null when it will outlast the burn. */
export function hullFailsIn(s: GameState): number | null {
  if (!thermalBreachActive(s)) return null;
  const min = s.thermal.integrity / burnRate(s);
  return min * MIN <= breachLeft(s) ? min : null;
}

const clear = (s: GameState) => { s.breach.startedAt = 0; s.breach.until = 0; s.breach.attacker = ''; };

/**
 * A defense was just lost. Call this before the Emergency Ghost Veil goes up: a dome that was under a veil
 * cannot be breached. A dome already burning burns for a fresh 30 minutes.
 */
export function igniteBreach(s: GameState, attacker: string): boolean {
  if (veiled(s)) return false;
  const again = thermalBreachActive(s);
  s.breach.startedAt = s.now; s.breach.until = s.now + BREACH_BURN_MIN * MIN; s.breach.attacker = attacker;
  log(s, again ? `Thermal Breach reignited by ${attacker}: the ${BREACH_BURN_MIN}-minute burn starts over.`
    : `⚠ THERMAL BREACH: ${attacker} cracked the hull. Integrity drains for ${BREACH_BURN_MIN} minutes: extinguish it or repair before the hull reaches 0.`);
  return true;
}

/** Drain the hull for the burn between the state's clock and `to`. The tick calls this before it moves the clock. */
export function burnHull(s: GameState, to: number) {
  const ms = Math.min(to, s.breach.until) - s.now;
  if (ms > 0) s.thermal.integrity = Math.max(0, s.thermal.integrity - burnRate(s) * (ms / MIN));
}

/**
 * After the clock moved: a hull at 0 abandons the site (forced teleport), and a burn that ran its 30 minutes is
 * logged once. Returns true when either happened, so the HUD and the map redraw.
 */
export function settleBreach(s: GameState): boolean {
  if (!s.breach.startedAt) return false;
  if (s.thermal.integrity <= 0) { forcedTeleport(s); return true; }
  if (thermalBreachActive(s)) return false;
  clear(s);
  log(s, `The Thermal Breach burned out: hull integrity ${hullPct(s)}%. Repair it before the next siege.`);
  return true;
}

// ---------------- Extinguish and Repair ----------------
export const extinguishCost = (s: GameState) => (thermalBreachActive(s) ? Math.max(EXTINGUISH_MIN_CRYSTALS, Math.ceil(breachLeft(s) / MIN) * EXTINGUISH_CRYSTALS_PER_MIN) : 0);

/** Put the breach out at once. The hull keeps what integrity it has left. */
export function extinguish(s: GameState): BreachResult {
  if (!thermalBreachActive(s)) return fail('There is no Thermal Breach to extinguish');
  const cost = extinguishCost(s);
  if (s.crystals < cost) return fail(`Extinguishing costs ${cost} Crystals`);
  s.crystals -= cost;
  clear(s);
  log(s, `Thermal Breach extinguished: hull integrity holds at ${hullPct(s)}%.`);
  return { ok: true };
}

/** Abyssal Ore and Hydrothermal Gas for one hull point: bigger domes have more hull to patch. */
export const repairRate = (s: GameState) => { const lv = Math.max(1, magmaCoreLevel(s)); return { obsidian: 8 + 4 * lv, ventgas: 5 + 3 * lv }; };

export interface RepairQuote {
  /** Hull points missing, and how many of them the stores on hand can pay for. */
  missing: number; points: number;
  /** The bill for `points`, and for the whole repair. */
  cost: ResourceBag; fullCost: ResourceBag;
}
export function repairQuote(s: GameState): RepairQuote {
  const missing = Math.max(0, 100 - s.thermal.integrity), rate = repairRate(s);
  const bill = (p: number): ResourceBag => ({ obsidian: Math.ceil(p * rate.obsidian), ventgas: Math.ceil(p * rate.ventgas) });
  const afford = Math.min(s.resources.obsidian / rate.obsidian, s.resources.ventgas / rate.ventgas);
  // Whole points only when the stores fall short, so the bill is never a fraction over what is in the vault.
  const points = afford >= missing ? missing : Math.max(0, Math.floor(afford));
  return { missing, points, cost: bill(points), fullCost: bill(missing) };
}

/** Patch the hull: as many of the missing points as the stores can pay for. Works during a burn (it keeps draining) and after one. */
export function repairHull(s: GameState): BreachResult {
  const q = repairQuote(s);
  if (q.missing < 0.5) return fail('The hull is already at full integrity');
  if (q.points < 1 && q.points < q.missing) return fail(`Not enough ${RESOURCES.obsidian.name} and ${RESOURCES.ventgas.name} to patch the hull`);
  spend(s, q.cost);
  s.thermal.integrity = Math.min(100, s.thermal.integrity + q.points);
  log(s, `Hull repaired to ${hullPct(s)}%${thermalBreachActive(s) ? ': the breach is still burning' : ''}.`);
  return { ok: true };
}

// ---------------- Forced teleport ----------------
/** Random open water on Ring 3 or Ring 4. */
function landingSpot(s: GameState): { X: number; Y: number } | null {
  const fits = (X: number, Y: number) => { const p = fromCoord(X, Y); return FORCED_TELEPORT_RINGS.includes(ringAt(p.x, p.y)) && landingCheck(s, X, Y).ok; };
  // The Outer Shelf (Ring 4) first: the safest water. The first fit on Ring 3 is kept in case the shelf is crowded.
  let inner: { X: number; Y: number } | null = null;
  for (let i = 0; i < 240; i++) {
    const X = Math.floor(nextRandom(s) * GRID), Y = Math.floor(nextRandom(s) * GRID);
    if (!fits(X, Y)) continue;
    const p = fromCoord(X, Y);
    if (ringAt(p.x, p.y) === 4) return { X, Y };
    inner ??= { X, Y };
  }
  if (inner) return inner;
  // Crowded water: sweep the outer rings from a random corner.
  const step = 7 * MAP_SCALE, ox = Math.floor(nextRandom(s) * step), oy = Math.floor(nextRandom(s) * step);
  for (let Y = oy; Y < GRID; Y += step) for (let X = ox; X < GRID; X += step) if (fits(X, Y)) return { X, Y };
  return null;
}

/**
 * The hull gave out: clear the breach and jump the dome to random open water on Ring 3 or Ring 4. Every fleet
 * sailing on the old coordinate loses it (your own fleets at sea come home to the new one), and a system notice
 * with the new coordinates is left for the commander.
 */
export function forcedTeleport(s: GameState): { X: number; Y: number } | null {
  const home = homeTile(s.world), hp = tilePos(home), from = toCoord(hp.x, hp.y);
  const to = landingSpot(s);
  clear(s);
  s.thermal.integrity = BREACH_REBUILT_HULL;
  if (!to) { log(s, `Hull integrity reached 0, but no open water was in reach: the crew sealed the breach in place at ${BREACH_REBUILT_HULL}% integrity.`); return null; }
  const at = fromCoord(to.X, to.Y);
  home.at = at;
  rehomeMonsters(s);
  // Marches aimed at the old coordinate: the simulated raid, and real commanders' raids (the server reads `movedAt`).
  let lost = 0;
  if (s.pvp.incoming) { lost++; s.pvp.incoming = null; s.pvp.nextIncomingAt = s.now + 3 * HOUR; }
  lost += s.pvp.realIncoming?.length ?? 0;
  if (s.pvp.realIncoming) s.pvp.realIncoming = [];
  s.breach.movedAt = s.now;
  const ring = ringAt(at.x, at.y), place = `Ring ${ring} · ${RING_NAME[ring]}`;
  // Recovery grace: nobody can camp on the new coordinate and zero the dome again straight away.
  recoveryVeil(s);
  s.breach.notice = { at: s.now, from, to, place };
  log(s, `⚠ Hull integrity reached 0: your dome was force-teleported from (${from.X}, ${from.Y}) to (${to.X}, ${to.Y}) · ${place}.${lost ? ` ${lost} hostile fleet${lost === 1 ? '' : 's'} lost your trail.` : ''} A ${RECOVERY_VEIL_MIN}-minute Recovery Ghost Veil covers the new site.`);
  return to;
}

/** A raid that sailed before the defender was force-teleported arrives at empty water. */
export const lostTrail = (def: GameState, departAt: number) => departAt < (def.breach?.movedAt ?? 0);

/** The commander has read the forced-teleport notice. */
export function ackBreachNotice(s: GameState): BreachResult {
  s.breach.notice = null;
  return { ok: true };
}

// ---------------- On the map ----------------
export interface TileBreach { until: number; startedAt: number; attacker: string; hull: number }
/** The Thermal Breach burning on a dome, if there is one. Only your Home Dome carries a hull gauge. */
export function tileBreach(s: GameState, t: Tile): TileBreach | null {
  return t.kind === 'home' && thermalBreachActive(s) ? { until: s.breach.until, startedAt: s.breach.startedAt, attacker: s.breach.attacker, hull: hullPct(s) } : null;
}
/** Is the dome standing on grid coordinate (X, Y) in a Thermal Breach? Returns the tile and its burn, or null. */
export function breachAt(s: GameState, X: number, Y: number): (TileBreach & { tile: Tile }) | null {
  const home = homeTile(s.world), p = tilePos(home), c = toCoord(p.x, p.y);
  if (c.X !== X || c.Y !== Y) return null;
  const b = tileBreach(s, home);
  return b ? { ...b, tile: home } : null;
}
