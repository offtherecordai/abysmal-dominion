/**
 * Anti-bully rules for the Trench Map.
 *
 *  - Power gap: an attacker with more than 2.5x the defender's power is a bully. The plunder from such a raid is
 *    scaled down hard (`lootScale`), so farming small domes pays next to nothing beside equal rivals, Sentinels,
 *    Colossi or The Sunken Citadel.
 *  - Abyssal Predator: three bully raids inside 72 hours flag a commander. The flag shows as a pulsing badge on
 *    their map pin; Wardens hunt a flagged commander harder (sooner, stronger raids).
 *  - Guard Fleets: any commander can post a Guard Fleet on an allied or smaller dome. The dome shows a Guarded
 *    shield, and a predator that sails on it meets the guard first: the guard's subs, heroes and research fight.
 *  - Smaller domes and predators on the map (`state.warden.domes`): a couple of allied recruit domes stand near
 *    your own, and now and then an Abyssal Predator prowls in to raid them. A small dome raided to 0% hull is
 *    force-teleported to a safe Outer Shelf coordinate and gets a grace period, so nobody can camp on it.
 *
 * The rules live here so the browser and the game server agree on them. Nothing here uses the seeded RNG: every
 * roll is a hash of the save's birth time and a serial, so it does not disturb battles, recruits or relocation.
 */
import { hullAfterBattle, marchSub } from './drydock';
import { clusterPct } from './accord';
import { armyMods, checkFleet, takeFleet, totalPower } from './actions';
import { landingCheck } from './citadel';
import { armyPower, simulateBattle, type ArmyModifiers } from './combat';
import { addWounded, grantResources, marchTravel, magmaCoreLevel } from './economy';
import { CELL, MAP_SCALE, fromCoord, hash01, tilePos, toCoord, zoneAt, ZONE_NAME } from './mapgeo';
import { casualties, fileReport } from './reports';
import { HOUR, MIN, log, type GameState, type March } from './state';
import { homeTile } from './world';
import { TROOP_CLASSES, squadSize, type Squad } from '../data/troops';
import type { ResourceBag } from '../data/resources';

// ---------------- Power gap and plunder ----------------
/** An attacker this many times stronger than the defender is bullying. */
export const POWER_GAP = 2.5;
/** The least a bully's plunder is scaled to. */
export const LOOT_FLOOR = 0.1;
export const powerGap = (attacker: number, defender: number) => attacker / Math.max(1, defender);
export const isBullying = (attacker: number, defender: number) => powerGap(attacker, defender) > POWER_GAP;
/**
 * Share of the normal plunder a raid keeps. Up to a 2.5x power gap: all of it. Beyond: it falls with the square
 * of the gap (5x keeps a quarter, 8x and worse keep a tenth).
 */
export function lootScale(attacker: number, defender: number): number {
  const gap = powerGap(attacker, defender);
  if (!(gap > POWER_GAP)) return 1;
  return Math.max(LOOT_FLOOR, Math.min(1, (POWER_GAP / gap) ** 2));
}
export function scaleLoot(bag: ResourceBag, k: number): ResourceBag {
  const out: ResourceBag = {};
  for (const [r, v] of Object.entries(bag)) out[r as keyof ResourceBag] = Math.floor((v ?? 0) * k);
  return out;
}

// ---------------- Abyssal Predator ----------------
export const PREDATOR_STRIKES = 3;
export const PREDATOR_WINDOW = 72 * HOUR;
export const PREDATOR_TITLE = 'Abyssal Predator';
/** Wardens size their raids on a flagged commander this much bigger. */
export const PREDATOR_HUNT_MULT = 1.6;

export interface WardenDome {
  id: string; name: string; tag: string; power: number;
  /** Grid coordinate on the 600 x 600 map. */
  X: number; Y: number;
  /** 'small': an allied or smaller dome that can be guarded. 'bully': a high-power aggressor. */
  role: 'small' | 'bully';
  /** Spawned by the owner tools for testing (raids come quickly). */
  test?: boolean;
  /** Bully: when it next sails on a small dome, and its bully raids so far (two flag it). */
  nextRaidAt: number; strikes: number;
  /** Small: hull integrity 0-100, and the grace period after a forced teleport (no raids until then). */
  hull: number; safeUntil: number;
}
export interface WardenState {
  /** When you raided a dome more than 2.5x weaker than you. */
  strikes: number[];
  /** Commanders seen bullying (their raids on you, by name). */
  rogues: Record<string, number[]>;
  domes: WardenDome[];
  /** Predators you drove off or sank while guarding. */
  honor: number;
  nextPredatorAt: number;
  serial: number;
}
export const newWarden = (now: number): WardenState => ({ strikes: [], rogues: {}, domes: [], honor: 0, nextPredatorAt: now + 6 * HOUR, serial: 0 });
const W = (s: GameState): WardenState => (s.warden ??= newWarden(s.now));

const recent = (times: number[] | undefined, now: number) => (times ?? []).filter((t) => t > now - PREDATOR_WINDOW);
/** Your bully raids that still count. */
export const predatorStrikes = (s: GameState) => recent(s.warden?.strikes, s.now).length;
/** You are flagged an Abyssal Predator. */
export const isPredator = (s: GameState) => predatorStrikes(s) >= PREDATOR_STRIKES;
/** When your flag lifts if you stop (0 when you are not flagged). */
export function predatorUntil(s: GameState): number {
  const r = recent(s.warden?.strikes, s.now);
  return r.length >= PREDATOR_STRIKES ? r[r.length - PREDATOR_STRIKES] + PREDATOR_WINDOW : 0;
}
/** You raided a far weaker dome. Returns true when this strike is the one that flags you. */
export function recordStrike(s: GameState): boolean {
  const w = W(s), before = isPredator(s);
  w.strikes = [...recent(w.strikes, s.now), s.now].slice(-12);
  if (!before && isPredator(s)) { log(s, `⚠ You are flagged an ${PREDATOR_TITLE}: ${PREDATOR_STRIKES} raids on far weaker domes in 72 hours. Your pin is marked and the Wardens are hunting you.`); return true; }
  return false;
}
/** Another commander bullied you (or an ally): two such raids inside 72 hours flag them. */
export function noteRogue(s: GameState, name: string) {
  const w = W(s);
  w.rogues[name] = [...recent(w.rogues[name], s.now), s.now].slice(-6);
  const keys = Object.keys(w.rogues);
  if (keys.length > 40) for (const k of keys) if (!recent(w.rogues[k], s.now).length) delete w.rogues[k];
}
export const ROGUE_STRIKES = 2;
export const isRogue = (s: GameState, name: string) => recent(s.warden?.rogues?.[name], s.now).length >= ROGUE_STRIKES;
/** A map dome is flagged once it has made two bully raids. */
export const domeIsPredator = (d: WardenDome) => d.role === 'bully' && d.strikes >= ROGUE_STRIKES;

// ---------------- Domes on the map ----------------
const SMALL_NAMES = ['Pale Lantern', 'Kelp Hollow', 'Tidewatch', 'Low Reef', 'Driftlight', 'Shoal Rest', 'Brinegate', 'Quiet Fathom'];
const BULLY_NAMES = ['Maw of Karn', 'Black Reaver', 'Gorehook', 'Deep Tyrant', 'Ironjaw', 'Night Trawler'];
export const GUARD_HOURS = 8;
/** Hull a small dome loses to each raid that gets through; at 0 it is force-teleported. */
export const SMALL_RAID_DAMAGE = 40;
/** Grace period for a small dome after its forced teleport. */
export const SMALL_GRACE_HOURS = 2;

const roll = (s: GameState, key: string) => hash01(`${s.createdAt}:${key}`, 91);
export const domeById = (s: GameState, id: string) => s.warden?.domes?.find((d) => d.id === id);
export const domePos = (d: WardenDome) => fromCoord(d.X, d.Y);
export const domePlace = (d: WardenDome) => { const p = domePos(d); return ZONE_NAME[zoneAt(p.x, p.y)]; };

/** Open water for a dome: clear of every location and other warden dome, on the Outer Shelf (or the Mid-Trench when allowed). */
function openSpot(s: GameState, near: { x: number; y: number }, minR: number, maxR: number, key: string, shelfOnly = false): { X: number; Y: number } | null {
  const clear = (X: number, Y: number) => {
    const p = fromCoord(X, Y), zone = zoneAt(p.x, p.y);
    if (zone === 'core' || (shelfOnly && zone !== 'outer')) return false;
    if (!landingCheck(s, X, Y).ok) return false;
    return !(s.warden?.domes ?? []).some((d) => { const q = domePos(d); return Math.hypot(q.x - p.x, q.y - p.y) < 220; });
  };
  // Open water near a dome in a corner of the map can be scarce (map edge, abyss, Strata Pockets, monsters): look widely.
  for (let i = 0; i < 400; i++) {
    const ang = roll(s, `${key}:a${i}`) * Math.PI * 2, r = minR + roll(s, `${key}:r${i}`) * (maxR - minR) + Math.min(i, 160) * 3 * MAP_SCALE;
    const c = toCoord(near.x + Math.cos(ang) * r, near.y + Math.sin(ang) * r);
    if (clear(c.X, c.Y)) return c;
  }
  return null;
}

/** A safe Outer Shelf coordinate for a dome that lost its hull: the nearest clear spot well away from its attacker. */
function shelfRefuge(s: GameState, from: { x: number; y: number }, attacker: { x: number; y: number }, key: string): { X: number; Y: number } | null {
  const turn = roll(s, key) * Math.PI * 2;
  for (let r = 500 * MAP_SCALE; r <= 2600 * MAP_SCALE; r += 70 * MAP_SCALE) for (let k = 0; k < 24; k++) {
    const ang = turn + (k / 24) * Math.PI * 2, c = toCoord(from.x + Math.cos(ang) * r, from.y + Math.sin(ang) * r), p = fromCoord(c.X, c.Y);
    if (zoneAt(p.x, p.y) !== 'outer' || Math.hypot(p.x - attacker.x, p.y - attacker.y) < 700 * MAP_SCALE || !landingCheck(s, c.X, c.Y).ok) continue;
    if ((s.warden?.domes ?? []).some((d) => { const q = domePos(d); return Math.hypot(q.x - p.x, q.y - p.y) < 220; })) continue;
    return c;
  }
  return null;
}

/** Put a dome on the map near your own. `test` domes (owner tools) raid within minutes. */
export function spawnDome(s: GameState, role: WardenDome['role'], test = false): WardenDome | null {
  const w = W(s), n = ++w.serial, home = tilePos(homeTile(s.world));
  const at = openSpot(s, home, (role === 'bully' ? 420 : 240) * MAP_SCALE, (role === 'bully' ? 720 : 460) * MAP_SCALE, `spawn${n}`);
  if (!at) return null;
  const mine = Math.max(1200, totalPower(s));
  const names = role === 'bully' ? BULLY_NAMES : SMALL_NAMES;
  // Every dome on the map answers to its own name: take the next unused one, and number it once the list runs out.
  const used = new Set(w.domes.map((x) => x.name)), first = Math.floor(roll(s, `name${n}`) * names.length);
  let name = names[first];
  for (let i = 1; used.has(name) && i < names.length; i++) name = names[(first + i) % names.length];
  if (used.has(name)) name = `${names[first]} ${n}`;
  const d: WardenDome = {
    id: `wd${n}`, name, tag: role === 'bully' ? 'KRK' : (s.pact?.tag ?? (s.covenant?.id ? s.covenant.tag : s.world.playerPact.tag)),
    // A test bully towers over everyone; a prowling predator is sized so a well-led Guard Fleet can beat it.
    power: Math.round(role === 'bully' ? mine * (test ? 3 : 0.9 + roll(s, `pow${n}`) * 0.5) : mine * 0.2),
    X: at.X, Y: at.Y, role, test: test || undefined,
    nextRaidAt: role === 'bully' ? s.now + (test ? 1 : 20 + roll(s, `first${n}`) * 20) * MIN : 0, strikes: 0, hull: 100, safeUntil: 0,
  };
  w.domes.push(d);
  return d;
}
export function removeDome(s: GameState, id: string) {
  const w = W(s);
  w.domes = w.domes.filter((d) => d.id !== id);
  // Fleets posted there or sailing on it come home.
  for (const m of s.marches) if (m.guard?.domeId === id && m.returnAt > s.now) sendHome(s, m);
}

// ---------------- Guard Fleets and strikes ----------------
export const travelToDome = (s: GameState, d: WardenDome) => { const h = tilePos(homeTile(s.world)), p = domePos(d); return 20 + 15 * (Math.hypot(p.x - h.x, p.y - h.y) / CELL); };
/** The Guard Fleet standing on a dome at time `at` (it has arrived and its watch is not over). */
export function guardOn(s: GameState, domeId: string, at = s.now): March | undefined {
  return s.marches.find((m) => m.guard?.domeId === domeId && m.guard.mode === 'guard' && m.arriveAt <= at && (m.holdUntil ?? 0) > at && squadSize(m.squad) > 0);
}
/** A Guard Fleet posted on the dome or still sailing to it. */
export const guardBound = (s: GameState, domeId: string) => s.marches.find((m) => m.guard?.domeId === domeId && m.guard.mode === 'guard' && (m.holdUntil ?? 0) > s.now);

export type WardenResult = { ok: true } | { ok: false; reason: string };
const fail = (reason: string): WardenResult => ({ ok: false, reason });

/** Post a Guard Fleet on an allied or smaller dome for up to eight hours. */
export function sendGuard(s: GameState, domeId: string, squad: Squad, heroIds: string[]): WardenResult {
  const d = domeById(s, domeId);
  if (!d) return fail('That dome is gone');
  if (d.role !== 'small') return fail('Only allied or smaller domes can be guarded');
  if (guardBound(s, domeId)) return fail('A Picket Fleet of yours already protects this dome');
  const chk = checkFleet(s, squad, heroIds, 'sentinel');
  if (!chk.ok) return fail(chk.reason ?? 'Fleet unavailable');
  // A Dome Cluster sends its Guard Fleets out faster (+20% garrison reinforcement speed).
  const travel = Math.max(5, Math.round(marchTravel(s, travelToDome(s, d), squad, heroIds) / (1 + clusterPct(s, 'garrisonPct') / 100)));
  const arriveAt = s.now + travel * 1000, holdUntil = arriveAt + GUARD_HOURS * HOUR;
  const m = takeFleet(s, { type: 'dome', id: domeId }, squad, heroIds, { arriveAt, holdUntil, returnAt: holdUntil + travel * 1000 });
  m.guard = { domeId, mode: 'guard', at: domePos(d) };
  log(s, `Picket Fleet dispatched to [${d.tag}] ${d.name} (${d.X}, ${d.Y}): ${squadSize(squad)} subs will stand watch for ${GUARD_HOURS} hours.`);
  return { ok: true };
}
/** Sail on an Abyssal Predator's dome to drive it off the shelf. */
export function sendStrike(s: GameState, domeId: string, squad: Squad, heroIds: string[]): WardenResult {
  const d = domeById(s, domeId);
  if (!d) return fail('That dome is gone');
  if (d.role !== 'bully') return fail('Only a predator can be struck');
  const chk = checkFleet(s, squad, heroIds, 'striker');
  if (!chk.ok) return fail(chk.reason ?? 'Fleet unavailable');
  const travel = marchTravel(s, travelToDome(s, d), squad, heroIds);
  const m = takeFleet(s, { type: 'dome', id: domeId }, squad, heroIds, { arriveAt: s.now + travel * 1000, returnAt: s.now + travel * 2000 });
  m.guard = { domeId, mode: 'strike', at: domePos(d) };
  log(s, `Strike fleet launched at ${d.name} [${d.tag}] (${d.X}, ${d.Y}).`);
  return { ok: true };
}
/** Turn a posted or sailing fleet for home from wherever it is. */
function sendHome(s: GameState, m: March) {
  const leg = Math.max(1000, m.arriveAt - m.departAt);
  if (s.now < m.arriveAt) { const out = s.now - m.departAt; m.arriveAt = s.now; m.returnAt = s.now + out; }
  else m.returnAt = s.now + leg;
  m.holdUntil = undefined; m.resolved = true;
}
/** Recall a Guard Fleet that is on station (a fleet still sailing out is recalled like any other). */
export function recallGuard(s: GameState, m: March) {
  sendHome(s, m);
  const d = domeById(s, m.guard!.domeId);
  log(s, `Picket Fleet recalled${d ? ` from [${d.tag}] ${d.name}` : ''}.`);
}

/** The fleet a dome of a given power can put to sea, and the mods it fights with. */
export function domeFleet(d: WardenDome): { squad: Squad; mods: ArmyModifiers } {
  const tier = Math.max(1, Math.min(5, Math.round(Math.log10(Math.max(1000, d.power)) - 1.6)));
  const mods: ArmyModifiers = { tier, attackPct: 0, defensePct: 0, hpPct: 0, fortified: true };
  const per = armyPower({ ironclad: 1, rifleman: 1, sapper: 1, rally: 0 }, mods) / 3;
  const n = Math.max(12, Math.round((d.power * 0.6) / per));
  return { squad: { ironclad: Math.round(n * 0.4), rifleman: Math.round(n * 0.35), sapper: Math.max(0, n - Math.round(n * 0.4) - Math.round(n * 0.35)), rally: 0 }, mods };
}

const heroesOf = (m: March) => m.heroIds ?? (m.heroId ? [m.heroId] : []);
function loseSubs(s: GameState, m: March, end: Squad) {
  for (const c of TROOP_CLASSES) addWounded(s, c, Math.max(0, (m.squad[c] ?? 0) - (end[c] ?? 0)) * 0.6);
}
const wardenReward = (s: GameState) => { const lv = Math.max(1, magmaCoreLevel(s)); grantResources(s, { orichalcum: 30 * lv }); s.relicEssence += 8; W(s).honor++; };

/** The tick calls this when a fleet bound for a dome arrives. */
export function resolveDomeMarch(s: GameState, m: March) {
  const d = m.guard ? domeById(s, m.guard.domeId) : undefined;
  if (!d || !m.guard) { m.holdUntil = undefined; m.returnAt = Math.min(m.returnAt, s.now + Math.max(1000, m.arriveAt - m.departAt)); log(s, 'The dome is gone from that coordinate: the fleet is returning.'); return; }
  if (m.guard.mode === 'guard') { log(s, `Picket Fleet on station at [${d.tag}] ${d.name}: the dome is Guarded.`); return; }
  const foe = domeFleet(d), start = { ...m.squad };
  const rep = simulateBattle(s, m.squad, { ...armyMods(s, heroesOf(m)), sub: marchSub(m) }, foe.squad, foe.mods);
  const won = rep.winner === 'attacker';
  loseSubs(s, m, rep.attackerEnd);
  m.squad = { ...rep.attackerEnd };
  const cas = casualties(start, rep.attackerEnd);
  if (won) {
    // Striking a predator is fair game: full plunder, whatever the gap, and it leaves the shelf.
    const lv = Math.max(1, magmaCoreLevel(s)), bag: ResourceBag = { obsidian: 900 * lv, ventgas: 700 * lv, rations: 900 * lv, orichalcum: 40 * lv };
    m.loot = [{ type: 'resources', bag }];
    wardenReward(s);
    log(s, `${d.name} [${d.tag}] was driven off the shelf. The small domes nearby are safe for now.`);
    removeDome(s, d.id);
    W(s).nextPredatorAt = s.now + (4 + roll(s, `gap${W(s).serial}`) * 4) * HOUR;
  } else log(s, `The strike on ${d.name} [${d.tag}] was repelled.`);
  hullAfterBattle(s, 'striker', won, start, cas, `strike on ${d.name}`);
  fileReport(s, 'assault', `Strike: ${d.name}`, rep, { lost: cas, loot: m.loot ?? [], scene: { mode: 'siege', name: d.name, tile: 'rival' } });
}

/** A bully sails on a small dome at time `at`: the Guard Fleet meets it first, or the dome takes the raid. */
function bullyRaid(s: GameState, b: WardenDome, v: WardenDome, at: number) {
  const g = guardOn(s, v.id, at);
  const unguarded = g ? '' : ' A Picket Fleet would have met it first.';
  if (g) {
    const foe = domeFleet(b), start = { ...g.squad };
    const rep = simulateBattle(s, foe.squad, foe.mods, g.squad, armyMods(s, heroesOf(g)));
    const held = rep.winner === 'defender';
    loseSubs(s, g, rep.defenderEnd);
    g.squad = { ...rep.defenderEnd };
    const r = fileReport(s, 'defense', `Intercept: ${b.name} at ${v.name}`, rep, { lost: casualties(start, rep.defenderEnd) });
    r.won = held;
    hullAfterBattle(s, 'sentinel', held, start, casualties(start, rep.defenderEnd), `intercept at ${v.name}`);
    if (held) { wardenReward(s); log(s, `Your Picket Fleet intercepted ${b.name} [${b.tag}] at [${v.tag}] ${v.name} and drove it off. The dome is untouched.`); return; }
    log(s, `Your Picket Fleet at [${v.tag}] ${v.name} was broken by ${b.name} [${b.tag}]. What is left of it is coming home.`);
    sendHome(s, g);
  }
  // The raid lands: a bully raid by the rules above, so it counts toward the predator flag and pays the bully little.
  if (isBullying(b.power, v.power)) b.strikes++;
  v.hull = Math.max(0, v.hull - SMALL_RAID_DAMAGE);
  if (b.strikes === ROGUE_STRIKES) log(s, `⚠ ${b.name} [${b.tag}] is flagged an ${PREDATOR_TITLE} at (${b.X}, ${b.Y}): it keeps raiding far weaker domes.`);
  if (v.hull > 0) { log(s, `${b.name} [${b.tag}] raided [${v.tag}] ${v.name}: hull ${v.hull}%.${unguarded}`); return; }
  // Thermal Breach at 0%: the emergency teleport to a safe Outer Shelf coordinate, with a grace period.
  const to = shelfRefuge(s, domePos(v), domePos(b), `flee${W(s).serial++}`) ?? openSpot(s, domePos(v), 500 * MAP_SCALE, 900 * MAP_SCALE, `flee${W(s).serial++}`);
  const from = { X: v.X, Y: v.Y };
  if (to) { v.X = to.X; v.Y = to.Y; }
  v.hull = 40; v.safeUntil = at + SMALL_GRACE_HOURS * HOUR;
  for (const m of s.marches) if (m.guard?.domeId === v.id && m.returnAt > s.now) sendHome(s, m);
  log(s, `[${v.tag}] ${v.name} lost its hull to ${b.name}: it was force-teleported from (${from.X}, ${from.Y}) to (${v.X}, ${v.Y}) on the ${domePlace(v)} and is safe for ${SMALL_GRACE_HOURS} hours.`);
}

/** Each tick: keep a couple of allied recruit domes near you, bring in a predator now and then, and run its raids. */
export function tickWarden(s: GameState) {
  const w = W(s);
  const natural = w.domes.filter((d) => !d.test);
  if (s.tutorial?.done) {
    for (let n = natural.filter((d) => d.role === 'small').length; n < 2; n++) if (!spawnDome(s, 'small')) break;
    if (!natural.some((d) => d.role === 'bully') && s.now >= w.nextPredatorAt) {
      const b = spawnDome(s, 'bully');
      w.nextPredatorAt = s.now + 8 * HOUR;
      if (b) log(s, `A high-power raider, ${b.name} [${b.tag}], has anchored at (${b.X}, ${b.Y}) near the small domes of your Covenant.`);
    }
  }
  for (const b of w.domes.filter((d) => d.role === 'bully')) {
    for (let guard = 0; guard < 12 && b.nextRaidAt <= s.now && domeById(s, b.id); guard++) {
      const at = b.nextRaidAt, bp = domePos(b);
      const victims = w.domes.filter((d) => d.role === 'small' && d.safeUntil <= at && !!d.test === !!b.test)
        .sort((x, y) => Math.hypot(domePos(x).x - bp.x, domePos(x).y - bp.y) - Math.hypot(domePos(y).x - bp.x, domePos(y).y - bp.y));
      b.nextRaidAt = at + (b.test ? 3 : 35 + roll(s, `${b.id}:${b.strikes}:${at}`) * 25) * MIN;
      if (victims[0]) bullyRaid(s, b, victims[0], at);
    }
    // A prowling predator moves on after a day.
    if (!b.test && s.now > w.nextPredatorAt + 16 * HOUR) { removeDome(s, b.id); w.nextPredatorAt = s.now + 6 * HOUR; }
  }
}
