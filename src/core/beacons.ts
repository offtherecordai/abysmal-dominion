/**
 * Contested territory: Covenant Beacons (the Abyssal Bastion and its Sonar Pylons) can be burned.
 *
 * - Rival beacons: every Covenant your leadership marks Hostile keeps a Bastion and two Pylons round its stronghold
 *   on the Trench Map (derived from the world, so every device agrees). Send a fleet to burn one: a burned beacon
 *   drops out of their perimeter for 24 hours.
 * - Your Pylons: a Hostile Covenant raids one now and then (at most once every three days, from a set hour). A burned
 *   Pylon drops out of your perimeter for 8 hours, or until an officer repairs it from the Covenant Reserves.
 * - Strata Pockets inside your perimeter add to the Covenant Reserves every hour, and so do Tech donations.
 */
import { STRUCTURE_RADIUS, PYLON_OVERLAP } from '../data/territory';
import { TROOP_CLASSES, type Squad } from '../data/troops';
import { armyPower } from './combat';
import { checkFleet, fleetPower, takeFleet, type ActionResult } from './actions';
import { canDo, inTerritory, permDenied, terr } from './accord';
import { addWounded, marchTravel } from './economy';
import { hash01, nodePos, tilePos, toCoord } from './mapgeo';
import { DAY, HOUR, log, uid, type GameState, type March } from './state';

const fail = (reason: string): ActionResult => ({ ok: false, reason });
export const RIVAL_BURN_MS = 24 * HOUR;
export const OWN_BURN_MS = 8 * HOUR;
export const REPAIR_ALLOY = 1500;
export const RAID_EVERY = 3 * DAY;
/** Covenant Reserves a Strata Pocket inside the perimeter adds every hour (Alloy, Isotope). */
export const POCKET_RESERVES = { orichalcum: 25, isotope: 6 } as const;
/** Covenant Reserves one Tech donation adds. */
export const DONATION_RESERVES = { orichalcum: 40, isotope: 10 } as const;

export interface RivalBeacon { id: string; kind: 'bastion' | 'pylon'; X: number; Y: number; tag: string; name: string; color: string; level: number; burnedUntil: number; /** Defenders' strength: a share of the stronghold's own garrison. */ power: number }

/** Every Hostile Covenant's beacons, round its stronghold. */
export function rivalBeacons(s: GameState): RivalBeacon[] {
  const t = terr(s);
  if (!t) return [];
  // A server Covenant sees real Hostile Covenants' beacons, mirrored from their boards (server/src/covterritory.ts).
  if (t.real) return (t.rivals ?? []).map((b) => ({ ...b }));
  const out: RivalBeacon[] = [];
  for (const [tag, acc] of Object.entries(t.accords)) {
    if (acc !== 'hostile') continue;
    const pact = s.world.pacts.find((p) => p.tag === tag);
    if (!pact) continue;
    const home = s.world.cells.find((c) => c.kind === 'rival' && c.owner === pact.id);
    if (!home) continue;
    const p = tilePos(home), c = toCoord(p.x, p.y);
    const a0 = hash01(`rb:${tag}`) * Math.PI * 2, rb = 12, rp = STRUCTURE_RADIUS.bastion + STRUCTURE_RADIUS.pylon - PYLON_OVERLAP;
    const bX = Math.round(c.X + Math.cos(a0) * rb), bY = Math.round(c.Y + Math.sin(a0) * rb);
    const put = (kind: 'bastion' | 'pylon', i: number, X: number, Y: number) => {
      const id = `rb:${tag}:${i}`;
      const power = Math.round(armyPower(home.garrison, { tier: home.garrisonTier, attackPct: 0, defensePct: 0, hpPct: 0 }) * (kind === 'bastion' ? 0.35 : 0.2));
      out.push({ id, kind, X: Math.max(0, Math.min(599, X)), Y: Math.max(0, Math.min(599, Y)), tag, name: pact.name, color: pact.color, level: Math.max(3, home.level), burnedUntil: t.burned?.[id] ?? 0, power });
    };
    put('bastion', 0, bX, bY);
    for (let i = 0; i < 2; i++) { const a = a0 + (i ? 2.2 : -2.2); put('pylon', i + 1, Math.round(bX + Math.cos(a) * rp), Math.round(bY + Math.sin(a) * rp)); }
  }
  return out;
}
export const beaconBurning = (s: GameState, b: { burnedUntil: number }) => s.now < b.burnedUntil;
export const beaconPower = (b: RivalBeacon) => b.power;

/** Send a fleet to burn a Hostile Covenant's beacon. */
export function burnBeacon(s: GameState, id: string, squad: Squad, heroIds: string[]): ActionResult {
  const b = rivalBeacons(s).find((x) => x.id === id);
  if (!b) return fail('That beacon is gone');
  if (beaconBurning(s, b)) return fail('That beacon is already burning');
  if (s.marches.some((m) => m.target.type === 'beacon' && m.target.id === id && !m.resolved)) return fail('A fleet of yours is already on its way');
  const chk = checkFleet(s, squad, heroIds);
  if (!chk.ok) return chk;
  const home = s.world.cells.find((c) => c.kind === 'home');
  const hc = home ? toCoord(tilePos(home).x, tilePos(home).y) : { X: 300, Y: 300 };
  const travel = marchTravel(s, 30 + Math.hypot(hc.X - b.X, hc.Y - b.Y) * 0.6, squad, heroIds);
  const m = takeFleet(s, { type: 'beacon', id }, squad, heroIds, { arriveAt: s.now + travel * 1000, returnAt: s.now + travel * 2000 });
  m.targetName = `[${b.tag}] ${b.kind === 'bastion' ? 'Abyssal Bastion' : 'Sonar Pylon'}`;
  log(s, `Fleet sails to burn [${b.tag}]'s ${b.kind === 'bastion' ? 'Abyssal Bastion' : 'Sonar Pylon'}.`);
  return { ok: true };
}
/** The fleet lands: stronger than the defenders and the beacon burns for 24 hours. */
export function resolveBeaconBurn(s: GameState, m: March) {
  const t = terr(s), b = rivalBeacons(s).find((x) => x.id === m.target.id);
  if (!t || !b) { log(s, 'The beacon was gone when your fleet arrived.'); return; }
  const mine = fleetPower(s, m.squad, m.heroIds ?? []), theirs = beaconPower(b);
  const won = mine >= theirs;
  const hit = won ? 0.05 : 0.15;
  for (const c of TROOP_CLASSES) { const n = Math.floor((m.squad[c] ?? 0) * hit); m.squad[c] -= n; addWounded(s, c, n); }
  if (won && t.real) {
    // The burn lands on the Hostile Covenant's own board (the server applies it and pays the salvage to yours).
    const r = t.rivals?.find((x) => x.id === b.id); if (r) r.burnedUntil = s.now + RIVAL_BURN_MS;
    (t.out ??= []).push({ id: uid('to'), op: 'burn', target: b.id });
    s.stats.raidsWon = (s.stats.raidsWon ?? 0) + 1;
    log(s, `[${b.tag}]'s ${b.kind === 'bastion' ? 'Abyssal Bastion' : 'Sonar Pylon'} is burning! Their perimeter shrinks for 24 hours; salvage goes to your Covenant Reserves.`);
  } else if (won) {
    t.burned = { ...(t.burned ?? {}), [b.id]: s.now + RIVAL_BURN_MS };
    t.reserves.orichalcum += 600; t.reserves.isotope += 150;
    s.covenant.honor = (s.covenant.honor ?? 0) + 40;
    s.stats.raidsWon = (s.stats.raidsWon ?? 0) + 1;
    log(s, `[${b.tag}]'s ${b.kind === 'bastion' ? 'Abyssal Bastion' : 'Sonar Pylon'} is burning! Their perimeter shrinks for 24 hours. +40 Honor, salvage to the Covenant Reserves.`);
  } else log(s, `Your fleet could not break [${b.tag}]'s beacon defenders (⚔ ${theirs.toLocaleString('en-US')}). The fleet turns for home.`);
  m.loot = [];
}

// ---------------- Your Pylons under fire ----------------
export const ownBurning = (s: GameState, id: string) => s.now < (terr(s)?.scorched?.[id] ?? 0);
/** A Hostile Covenant's raid on one of your Pylons: at most once every three days, from a set hour. */
export function tickBeaconRaids(s: GameState) {
  const t = terr(s);
  if (!t) return;
  t.since ??= s.now; // a territory from before contested beacons: no raid from the past
  if (!Object.values(t.accords).includes('hostile')) return;
  const pylons = t.structures.filter((x) => x.kind === 'pylon');
  if (!pylons.length) return;
  const slot = Math.floor(s.now / RAID_EVERY), at = slot * RAID_EVERY + Math.floor(hash01(`raid:${t.covId}:${slot}`) * RAID_EVERY);
  if (s.now < at || (t.raidSlot ?? -1) >= slot || at < (t.since ?? 0)) return;
  t.raidSlot = slot;
  const target = pylons[Math.floor(hash01(`raidp:${slot}`) * pylons.length)];
  const tag = Object.entries(t.accords).find(([, a]) => a === 'hostile')![0];
  t.scorched = { ...(t.scorched ?? {}), [target.id]: at + OWN_BURN_MS };
  log(s, `[${tag}] raided your Sonar Pylon at (${target.X}, ${target.Y}): it burns for 8 hours. An officer can repair it from the Covenant Reserves.`);
}
export function repairPylon(s: GameState, id: string): ActionResult {
  const t = terr(s);
  if (!t) return fail('Join a Covenant first');
  if (!canDo(s, 'repair')) return fail(permDenied(s, 'repair'));
  if (!ownBurning(s, id)) return fail('That Pylon is not burning');
  if (t.reserves.orichalcum < REPAIR_ALLOY) return fail(`The Covenant Reserves need ${REPAIR_ALLOY.toLocaleString('en-US')} Abyssal Alloy`);
  t.reserves.orichalcum -= REPAIR_ALLOY;
  delete t.scorched![id];
  if (t.real) (t.out ??= []).push({ id: uid('to'), op: 'repair', sid: id });
  log(s, 'Sonar Pylon repaired: the perimeter is whole again.');
  return { ok: true };
}

// ---------------- Covenant Reserves ----------------
/** Strata Pockets inside your perimeter. */
export function pocketsInTerritory(s: GameState): number {
  let n = 0;
  for (const nd of s.gather?.nodes ?? []) { const p = nodePos(s.world, nd); if (!p) continue; const c = toCoord(p.x, p.y); if (inTerritory(s, c.X, c.Y)) n++; }
  return n;
}
