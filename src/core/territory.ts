/**
 * Covenant territory on the Trench Map.
 *
 * - **Abyssal Bastion**: the Covenant's anchor, raised by an officer (tier 4 or the Warlord) from the Covenant Alloy & Isotope Reserves.
 *   It projects the first Territory Perimeter.
 * - **Sonar Pylons**: each one stands within reach of the Bastion or another Pylon and widens the lit grid. A member whose
 *   Home Dome stands inside the grid forms a **Dome Cluster**: +15% dredging speed, +20% Guard Fleet speed, +10% Home Dome
 *   defense (core/accord.ts answers "am I clustered?").
 * - **Leviathan Lure**: members feed it Bio-Cores (0-100%). At full charge leadership calls a 30-minute **Abyssal Hunt**:
 *   a Trench Behemoth surfaces at the Lure, and every member launches 5-minute Covenant rallies at it for BioTags, Rig
 *   Plating and Abyssal Pearls.
 * - **Diplomacy & Accords**: officers tag other Covenants Allied, Truce / NAP, Neutral or Hostile.
 * - **Tactical Pins**: up to five officer pins (Cluster Anchor, Primary Target, Defend / Garrison) on every member's map.
 * - **Covenant Shop**: the personal merit shop, paid in Honor (shown in the Shop tab).
 *
 * Fellow members are simulated, deterministically from the Covenant and the clock, like the rest of core/covenant.ts:
 * in a Covenant you joined, its leadership has already raised a Bastion and two Pylons and pinned a Cluster Anchor.
 */
import { POCKET_RESERVES, pocketsInTerritory, tickBeaconRaids } from './beacons';
import { COVENANT_BY_ID } from '../data/covenant';
import { SEA_MONSTERS } from '../data/content';
import {
  ACCORDS, BEHEMOTH_FELLED, KRAKEN_ANCHOR, KRAKEN_COV_MILES, KRAKEN_EVERY, KRAKEN_MY_MILES, BEHEMOTH_NAME, BEHEMOTH_STRIKE, CHARTER_RESERVES, CONTRIBUTIONS_PER_DAY, LURE, PIN_KINDS, PIN_MAX, PIN_NAME, PYLON_MAX,
  PYLON_OVERLAP, QM_ITEMS, RESERVE_CAP, RESERVE_PACKETS, RESERVE_PER_MEMBER_HOUR, STRUCTURE_COST, STRUCTURE_GAP, STRUCTURE_NAME, STRUCTURE_RADIUS, TERR_SCALE,
  type Accord, type PinKind, type StructureKind,
} from '../data/territory';
import { TROOP_CLASSES, emptySquad, squadSize, type Squad } from '../data/troops';
import { ALLIED_BLOCK, canDo, permDenied, terrKey, huntSite, officersOnly, bastionOf, homeCoord, isOfficer, knownCovenants, lureOf, ownerTag, standing, terr } from './accord';
import { checkFleet, fleetPower, marchCapacity, takeFleet, type ActionResult } from './actions';
import { landingCheck } from './citadel';
import { canAttackTile, tileById, travelSeconds } from './world';
import { covMembers, isMember, rallyJoiners, teamCredit } from './covenant';
import { addWounded, marchTravel } from './economy';
import { applyGrants } from './grants';
import { CENTER, GRID, fromCoord, hash01, toCoord } from './mapgeo';
import { newTerritory, type TerrOp, type TerritoryState, type TerrStructure } from './fresh';
import { DAY, HOUR, MIN, dayIndex, log, uid, type GameState, type March } from './state';
import { tileVeil } from './veil';
import type { Grant } from '../monetization/catalog';

const fail = (reason: string): ActionResult => ({ ok: false, reason });
const OK: ActionResult = { ok: true };
const day = (s: GameState) => dayIndex(s.now);
const dist = (a: { X: number; Y: number }, b: { X: number; Y: number }) => Math.hypot(a.X - b.X, a.Y - b.Y);
const memberCount = (s: GameState) => { const d = s.covenant?.id ? COVENANT_BY_ID[s.covenant.id] : undefined; return d ? d.members - 1 : 11; };

// ---------------- Set-up and the passage of time ----------------
/** Make the territory follow your Covenant: a fresh one when you join, found or leave. */
export function syncTerritory(s: GameState): TerritoryState | null {
  const id = terrKey(s);
  if (!s.territory || s.territory.covId !== id) {
    s.territory = newTerritory(id, s.now);
    // A server Covenant's territory is the real shared board (mirrored by the server); nothing is simulated.
    if (s.pact?.id) s.territory.real = true;
    else if (id) seedTerritory(s, s.territory);
  }
  return terr(s);
}
const queue = (t: TerritoryState, op: TerrOp) => { if (t.real) (t.out ??= []).push(op); };

/** A Covenant you joined arrives with its leadership's work on the seabed; one you founded with its charter reserves. */
function seedTerritory(s: GameState, t: TerritoryState) {
  if (s.covenant.founded) { t.reserves = { ...CHARTER_RESERVES }; return; }
  const key = s.covenant.id!, leader = covMembers(s, 1000).find((m) => m.tier === 5)?.name ?? 'Covenant leadership';
  t.reserves = { orichalcum: 4000, isotope: 1000 };
  // The Bastion: a short sail from your dome, toward the Citadel, on clear seabed.
  const h = homeCoord(s), c = toCoord(CENTER, CENTER);
  const ang0 = Math.atan2(c.Y - h.Y, c.X - h.X) + (hash01(`${key}:bang`) - 0.5) * 0.9;
  const spot = findSpot(s, t, 'bastion', h, ang0, 34);
  if (!spot) return;
  const put = (kind: StructureKind, X: number, Y: number) => { const st: TerrStructure = { id: `st${t.serial++}`, kind, X, Y, builtAt: s.now - 3 * DAY, by: leader }; t.structures.push(st); return st; };
  const b = put('bastion', spot.X, spot.Y);
  for (let i = 0; i < 2; i++) {
    const p = findSpot(s, t, 'pylon', b, ang0 + (i ? 2.1 : -2.1) + (hash01(`${key}:p${i}`) - 0.5) * 0.6, STRUCTURE_RADIUS.bastion + STRUCTURE_RADIUS.pylon - PYLON_OVERLAP - 2);
    if (p) put('pylon', p.X, p.Y);
  }
  t.pins.push({ id: `pn${t.serial++}`, kind: 'anchor', X: b.X, Y: b.Y + 6, label: 'Cluster here', by: leader, at: s.now - DAY });
  // Leadership's standing Accords: the Ashen Covenant is Hostile, the Tidal Reavers hold a Truce.
  const pacts = s.world.pacts;
  if (pacts[0]) t.accords[pacts[0].tag] = 'hostile';
  if (pacts[1]) t.accords[pacts[1].tag] = 'truce';
}
/**
 * The nearest clear spot to a ring point round `from` (spiralling outward from the wanted bearing). Where the seabed
 * is crowded (Strata Pockets, monsters, domes, the abyss drop-off) every bearing is tried on rings stepping in
 * toward `from`.
 */
function findSpot(s: GameState, t: TerritoryState, kind: StructureKind, from: { X: number; Y: number }, ang: number, r: number): { X: number; Y: number } | null {
  const at = (a: number, rr: number) => { const X = Math.round(from.X + Math.cos(a) * rr), Y = Math.round(from.Y + Math.sin(a) * rr); return spotCheck(s, kind, X, Y, t).ok ? { X, Y } : null; };
  for (let k = 0; k < 48; k++) { const p = at(ang + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.22, r - (k % 3) * 2); if (p) return p; }
  for (let rr = r; rr >= STRUCTURE_GAP; rr -= 1) for (let k = 0; k < 72; k++) { const p = at(ang + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 36), rr); if (p) return p; }
  return null;
}

/** Reserves pour in from the other members, the Lure charges, and a running Abyssal Hunt plays out. */
export function tickTerritory(s: GameState) {
  const t = syncTerritory(s);
  if (!t) return;
  const hours = Math.max(0, Math.min(72, (s.now - t.tickAt) / HOUR));
  t.tickAt = s.now;
  // A server Covenant's reserves grow only from real contributions; no simulated rivals, Lure or Hunt run here.
  if (t.real) return;
  if (hours > 0) {
    const n = memberCount(s);
    t.reserves.orichalcum = Math.min(RESERVE_CAP.orichalcum, Math.max(t.reserves.orichalcum, t.reserves.orichalcum + RESERVE_PER_MEMBER_HOUR.orichalcum * n * hours));
    t.reserves.isotope = Math.min(RESERVE_CAP.isotope, Math.max(t.reserves.isotope, t.reserves.isotope + RESERVE_PER_MEMBER_HOUR.isotope * n * hours));
    if (lureOf(s) && !t.lure.hunt) t.lure.charge = Math.min(100, t.lure.charge + LURE.membersPerHour * hours);
    // Strata Pockets inside the perimeter feed the Covenant Reserves every hour.
    const pk = pocketsInTerritory(s);
    if (pk) {
      t.reserves.orichalcum = Math.min(RESERVE_CAP.orichalcum, t.reserves.orichalcum + POCKET_RESERVES.orichalcum * pk * hours);
      t.reserves.isotope = Math.min(RESERVE_CAP.isotope, t.reserves.isotope + POCKET_RESERVES.isotope * pk * hours);
    }
  }
  tickBeaconRaids(s);
  // Kraken Hunt: the Kraken surfaces on its own every 48 hours for 30 minutes (no back-fill for a missed one).
  const k = krakenStart(s.now), cur = t.lure.hunt;
  if (huntSite(s) && s.now >= k && s.now < k + LURE.huntMs && (!cur || (cur.over && cur.startAt < k))) {
    t.lure.hunt = { startAt: k, endAt: k + LURE.huntMs, maxHp: 1000, hp: 1000, tickAt: k, strikes: 0, auto: true };
    log(s, `KRAKEN HUNT! The ${BEHEMOTH_NAME} has surfaced. 30 minutes: launch Covenant rallies at it.`);
  }
  const h = t.lure.hunt;
  if (h && !h.over) {
    // The other members' rallies land every five minutes.
    while (h.tickAt + LURE.rallyMs <= Math.min(s.now, h.endAt) && h.hp > 0) { h.tickAt += LURE.rallyMs; h.hp = Math.max(0, h.hp - Math.round(h.maxHp * LURE.membersShare)); }
    if (h.hp <= 0 || s.now >= h.endAt) endHunt(s, t);
  }
  if (h?.over && s.now >= h.endAt + HOUR) t.lure.hunt = null; // the results stay on the Lure for an hour
}
/** The most recent scheduled Kraken surfacing at or before t (every 48 hours from 19:00 UTC). */
export const krakenStart = (t: number) => Math.floor((t - KRAKEN_ANCHOR) / KRAKEN_EVERY) * KRAKEN_EVERY + KRAKEN_ANCHOR;
export const nextKraken = (t: number) => krakenStart(t) + KRAKEN_EVERY;
/** Milestones a Hunt reached: Covenant (hull stripped) and yours (strikes). */
export function huntMilestones(h: { hp: number; maxHp: number; strikes: number }) {
  const stripped = 1 - h.hp / h.maxHp;
  return { stripped, cov: KRAKEN_COV_MILES.filter((m) => stripped >= m.at - 1e-9).length, mine: KRAKEN_MY_MILES.filter((m) => h.strikes >= m.at).length };
}
/** What one member is paid when a Hunt ends: milestone chests by hull stripped (Covenant) and by their own strikes,
 *  plus the Behemoth's spoils if it fell and they struck it. Used by the game server for a server Covenant's Hunt. */
export function huntPayout(h: { hp: number; maxHp: number }, myStrikes: number): { grants: Grant[]; text: string } {
  const m = huntMilestones({ hp: h.hp, maxHp: h.maxHp, strikes: myStrikes }), grants: Grant[] = [];
  for (const x of KRAKEN_COV_MILES.slice(0, m.cov)) grants.push(...x.reward);
  for (const x of KRAKEN_MY_MILES.slice(0, m.mine)) grants.push(...x.reward);
  const felled = h.hp <= 0 && myStrikes > 0;
  if (felled) grants.push(...BEHEMOTH_FELLED);
  const text = h.hp <= 0 ? (myStrikes > 0 ? `The ${BEHEMOTH_NAME} is down! You struck it ${myStrikes}× and share the spoils.` : `Your Covenant felled the ${BEHEMOTH_NAME} without you. Join the next Hunt to share the spoils.`)
    : `The ${BEHEMOTH_NAME} sank back into the trench with ${Math.round((h.hp / h.maxHp) * 100)}% of its hull left.`;
  return { grants, text: m.cov + m.mine ? `${text} Hunt chests: ${m.cov} Covenant and ${m.mine} personal milestone${m.mine === 1 ? '' : 's'}.` : text };
}
function endHunt(s: GameState, t: TerritoryState) {
  const h = t.lure.hunt!;
  h.over = true; h.endAt = Math.min(h.endAt, s.now);
  // Kraken Hunt milestone chests pay the moment the Hunt ends.
  if (!h.paid) {
    const m = huntMilestones(h);
    for (const x of KRAKEN_COV_MILES.slice(0, m.cov)) applyGrants(s, x.reward);
    for (const x of KRAKEN_MY_MILES.slice(0, m.mine)) applyGrants(s, x.reward);
    h.paid = { cov: m.cov, mine: m.mine };
    if (m.cov + m.mine) log(s, `Kraken Hunt chests: ${m.cov} Covenant milestone${m.cov === 1 ? '' : 's'} and ${m.mine} personal milestone${m.mine === 1 ? '' : 's'} paid out.`);
  }
  if (h.hp <= 0) {
    if (h.strikes > 0) { applyGrants(s, BEHEMOTH_FELLED); log(s, `The ${BEHEMOTH_NAME} is down! Every member who struck it shares the spoils: 3 Veteran BioTags, 8 Rig Plating and 15 Abyssal Pearls are yours.`); }
    else log(s, `Your Covenant felled the ${BEHEMOTH_NAME} without you. Join the next Abyssal Hunt to share the spoils.`);
  } else log(s, `The ${BEHEMOTH_NAME} sank back into the trench with ${Math.round((h.hp / h.maxHp) * 100)}% of its hull left.`);
}

// ---------------- Structures ----------------
/** Can a structure of this kind stand at (X, Y)? Clear seabed, and the grid rules for each kind. */
/** The structure rules alone (no map): used by the game server to apply a member's build to the shared board. */
export function boardCheck(t: Pick<TerritoryState, 'structures'>, kind: StructureKind, X: number, Y: number): ActionResult {
  if (!Number.isInteger(X) || !Number.isInteger(Y) || X < 0 || Y < 0 || X >= GRID || Y >= GRID) return fail(`Coordinates run from 0 to ${GRID - 1}`);
  const has = (k: StructureKind) => t.structures.filter((x) => x.kind === k);
  if (kind === 'bastion' && has('bastion').length) return fail('Your Covenant already has an Abyssal Bastion');
  if (kind !== 'bastion' && !has('bastion').length) return fail('Raise the Abyssal Bastion first');
  if (kind === 'pylon' && has('pylon').length >= PYLON_MAX) return fail(`The grid holds at most ${PYLON_MAX} Sonar Pylons`);
  if (kind === 'lure' && has('lure').length) return fail('Your Covenant already has a Leviathan Lure');
  for (const x of t.structures) if (dist(x, { X, Y }) < STRUCTURE_GAP) return fail(`Too close to the ${STRUCTURE_NAME[x.kind]}`);
  if (kind === 'pylon') {
    const chained = t.structures.some((x) => STRUCTURE_RADIUS[x.kind] > 0 && dist(x, { X, Y }) <= STRUCTURE_RADIUS[x.kind] + STRUCTURE_RADIUS.pylon - PYLON_OVERLAP);
    if (!chained) return fail('A Sonar Pylon must stand next to the Bastion or another Pylon');
  }
  if (kind === 'lure' && !t.structures.some((x) => STRUCTURE_RADIUS[x.kind] > 0 && dist(x, { X, Y }) <= STRUCTURE_RADIUS[x.kind] - 4 * TERR_SCALE)) return fail('The Leviathan Lure must stand inside your grid');
  return OK;
}
export function spotCheck(s: GameState, kind: StructureKind, X: number, Y: number, t: TerritoryState | null = terr(s)): ActionResult {
  if (!t) return fail('Join a Covenant first');
  const b = boardCheck(t, kind, X, Y);
  if (!b.ok) return b;
  const h = homeCoord(s);
  if (dist(h, { X, Y }) < 14 * TERR_SCALE) return fail('Your Home Dome stands there');
  const land = landingCheck(s, X, Y, kind);
  if (!land.ok && land.reason !== 'Your dome already stands here') return fail(land.reason!);
  return OK;
}
/** An officer raises a structure from the Covenant reserves. */
export function buildStructure(s: GameState, kind: StructureKind, X: number, Y: number): ActionResult {
  const t = terr(s);
  if (!t) return fail('Join a Covenant first');
  if (!canDo(s, 'build')) return fail(permDenied(s, 'build'));
  const chk = spotCheck(s, kind, X, Y, t);
  if (!chk.ok) return chk;
  const c = STRUCTURE_COST[kind];
  if (t.reserves.orichalcum < c.orichalcum || t.reserves.isotope < c.isotope) return fail(`The reserves need ${c.orichalcum.toLocaleString('en-US')} Alloy and ${c.isotope.toLocaleString('en-US')} Isotope`);
  t.reserves.orichalcum -= c.orichalcum; t.reserves.isotope -= c.isotope;
  t.structures.push({ id: `st${t.serial++}`, kind, X, Y, builtAt: s.now, by: s.commander });
  queue(t, { id: uid('to'), op: 'build', kind, X, Y });
  log(s, `${STRUCTURE_NAME[kind]} raised at (${X}, ${Y}).${kind === 'bastion' ? ' The Territory Perimeter glows on the seabed.' : kind === 'pylon' ? ' The grid widens.' : ' Feed it Bio-Cores to call an Abyssal Hunt.'}`);
  return OK;
}
/** An officer takes a Pylon or the Lure down (half its cost back). The Bastion stays while anything chains to it. */
export function dismantle(s: GameState, id: string): ActionResult {
  const t = terr(s);
  if (!t) return fail('Join a Covenant first');
  if (!canDo(s, 'build')) return fail(permDenied(s, 'build'));
  const st = t.structures.find((x) => x.id === id);
  if (!st) return fail('That structure is gone');
  if (st.kind === 'bastion' && t.structures.length > 1) return fail('Dismantle the Pylons and the Lure first');
  if (st.kind === 'lure' && t.lure.hunt && !t.lure.hunt.over) return fail('An Abyssal Hunt is running at the Lure');
  t.structures = t.structures.filter((x) => x !== st);
  // Pylons left with no chain back to the Bastion go dark too.
  if (st.kind === 'pylon') t.structures = linked(t.structures);
  const c = STRUCTURE_COST[st.kind];
  t.reserves.orichalcum = Math.min(RESERVE_CAP.orichalcum, t.reserves.orichalcum + Math.floor(c.orichalcum / 2));
  t.reserves.isotope = Math.min(RESERVE_CAP.isotope, t.reserves.isotope + Math.floor(c.isotope / 2));
  if (st.kind === 'lure') t.lure.charge = 0;
  queue(t, { id: uid('to'), op: 'dismantle', sid: st.id });
  log(s, `${STRUCTURE_NAME[st.kind]} at (${st.X}, ${st.Y}) dismantled: half its cost returned to the reserves.`);
  return OK;
}
/** Structures still chained to the Bastion (Pylon to Pylon); the Lure stays if it is inside what is left. */
function linked(list: TerrStructure[]): TerrStructure[] {
  const b = list.find((x) => x.kind === 'bastion');
  if (!b) return list.filter((x) => x.kind !== 'pylon' && x.kind !== 'lure');
  const keep = new Set([b]);
  for (let grew = true; grew;) {
    grew = false;
    for (const p of list) if (p.kind === 'pylon' && !keep.has(p) && [...keep].some((k) => dist(k, p) <= STRUCTURE_RADIUS[k.kind] + STRUCTURE_RADIUS.pylon - PYLON_OVERLAP)) { keep.add(p); grew = true; }
  }
  const lure = list.find((x) => x.kind === 'lure');
  if (lure && [...keep].some((k) => dist(k, lure) <= STRUCTURE_RADIUS[k.kind] - 4 * TERR_SCALE)) keep.add(lure);
  return list.filter((x) => keep.has(x));
}

// ---------------- Reserves ----------------
export const contributionsLeft = (s: GameState) => { const t = terr(s); return CONTRIBUTIONS_PER_DAY - (t && t.contrib.day === day(s) ? t.contrib.count : 0); };
/** Pour Alloy or Isotope from your stores into the Covenant reserves, for Honor. */
export function contribute(s: GameState, packetId: string): ActionResult {
  const t = terr(s);
  if (!t) return fail('Join a Covenant first');
  const p = RESERVE_PACKETS.find((x) => x.id === packetId);
  if (!p) return fail('Unknown contribution');
  if (contributionsLeft(s) <= 0) return fail('No contributions left today');
  if (s.resources[p.res] < p.amount) return fail(`Needs ${p.amount} ${p.res === 'isotope' ? 'Abyssal Isotope' : 'Abyssal Alloy'}`);
  if (t.reserves[p.res] + p.amount > RESERVE_CAP[p.res]) return fail('The reserves are full');
  s.resources[p.res] -= p.amount; t.reserves[p.res] += p.amount;
  queue(t, { id: uid('to'), op: 'contribute', res: p.res as 'orichalcum' | 'isotope', amount: p.amount });
  if (t.contrib.day !== day(s)) t.contrib = { day: day(s), count: 0 };
  t.contrib.count++;
  s.covenant.honor += p.honor; teamCredit(s, 'honor', p.honor);
  return OK;
}

// ---------------- Diplomacy & Accords ----------------
export function setAccord(s: GameState, tag: string, accord: Accord): ActionResult {
  const t = terr(s);
  if (!t) return fail('Join a Covenant first');
  if (!isOfficer(s)) return fail(officersOnly(s));
  if (!ACCORDS.includes(accord)) return fail('Unknown accord');
  const c = knownCovenants(s).find((x) => x.tag === tag);
  if (!c) return fail('Unknown Covenant');
  if (accord === 'neutral') delete t.accords[tag]; else t.accords[tag] = accord;
  log(s, `Accord set: [${tag}] ${c.name} is now ${accord === 'truce' ? 'under Truce / NAP' : accord[0].toUpperCase() + accord.slice(1)}.`);
  return OK;
}

// ---------------- Tactical Pins ----------------
export function dropPin(s: GameState, kind: PinKind, X: number, Y: number, label: string): ActionResult {
  const t = terr(s);
  if (!t) return fail('Join a Covenant first');
  if (!canDo(s, 'pins')) return fail(permDenied(s, 'pins'));
  if (!PIN_KINDS.includes(kind)) return fail('Unknown pin');
  if (!Number.isInteger(X) || !Number.isInteger(Y) || X < 0 || Y < 0 || X >= GRID || Y >= GRID) return fail(`Coordinates run from 0 to ${GRID - 1}`);
  if (t.pins.length >= PIN_MAX) return fail(`At most ${PIN_MAX} Tactical Pins: remove one first`);
  const text = label.replace(/[<>]/g, '').trim().slice(0, 24);
  t.pins.push({ id: `pn${t.serial++}`, kind, X, Y, label: text, by: s.commander, at: s.now });
  queue(t, { id: uid('to'), op: 'pin', kind, X, Y, label: text });
  log(s, `${PIN_NAME[kind]} pinned at (${X}, ${Y})${text ? `: ${text}` : ''}.`);
  return OK;
}
export function clearPin(s: GameState, id: string): ActionResult {
  const t = terr(s);
  if (!t) return fail('Join a Covenant first');
  if (!canDo(s, 'pins')) return fail(permDenied(s, 'pins'));
  if (!t.pins.some((p) => p.id === id)) return fail('That pin is gone');
  t.pins = t.pins.filter((p) => p.id !== id);
  queue(t, { id: uid('to'), op: 'unpin', pid: id });
  return OK;
}

// ---------------- Leviathan Lure and the Abyssal Hunt ----------------
export const coresFedLeft = (s: GameState) => { const t = terr(s); return LURE.coresPerDay - (t && t.lure.fed.day === day(s) ? t.lure.fed.count : 0); };
/** Feed Bio-Cores to the Lure: +0.5% charge each, +1 Honor each. */
export function feedLure(s: GameState, n: number): ActionResult {
  const t = terr(s);
  if (!t) return fail('Join a Covenant first');
  if (!lureOf(s)) return fail('Your Covenant has no Leviathan Lure yet');
  if (t.lure.hunt && !t.lure.hunt.over) return fail('An Abyssal Hunt is already running');
  if (t.lure.charge >= 100) return fail('The Lure is fully charged');
  const want = Math.min(Math.floor(n), coresFedLeft(s), Math.ceil((100 - t.lure.charge) / LURE.perCore));
  if (!(want > 0)) return fail(coresFedLeft(s) <= 0 ? 'No more Bio-Cores today' : 'Feed at least one Bio-Core');
  if ((s.materials?.bioCores ?? 0) < want) return fail(`You hold ${s.materials?.bioCores ?? 0} Bio-Cores`);
  s.materials.bioCores = (s.materials.bioCores ?? 0) - want;
  t.lure.charge = Math.min(100, t.lure.charge + want * LURE.perCore);
  if (t.lure.fed.day !== day(s)) t.lure.fed = { day: day(s), count: 0 };
  t.lure.fed.count += want;
  queue(t, { id: uid('to'), op: 'feed', n: want });
  s.covenant.honor += want; teamCredit(s, 'honor', want);
  return OK;
}
/** Leadership calls the Hunt at full charge: the Trench Behemoth surfaces at the Lure for 30 minutes. */
export function startHunt(s: GameState): ActionResult {
  const t = terr(s);
  if (!t) return fail('Join a Covenant first');
  if (!canDo(s, 'hunt')) return fail(permDenied(s, 'hunt'));
  if (!lureOf(s)) return fail('Your Covenant has no Leviathan Lure yet');
  if (t.lure.hunt && !t.lure.hunt.over) return fail('An Abyssal Hunt is already running');
  if (t.lure.charge < 100) return fail(`The Lure is at ${Math.floor(t.lure.charge)}%: it must be fully charged`);
  t.lure.charge = 0;
  t.lure.hunt = { startAt: s.now, endAt: s.now + LURE.huntMs, maxHp: 1000, hp: 1000, tickAt: s.now, strikes: 0 };
  queue(t, { id: uid('to'), op: 'hunt' });
  log(s, `ABYSSAL HUNT! The ${BEHEMOTH_NAME} has surfaced at the Leviathan Lure. 30 minutes: launch Covenant rallies at it.`);
  return OK;
}
export const huntLive = (s: GameState) => { const h = terr(s)?.lure.hunt; return h && !h.over && s.now < h.endAt ? h : null; };
export const behemothBound = (s: GameState) => s.marches.find((m) => m.target.type === 'lure' && m.returnAt > s.now && !m.resolved);
/** Launch a 5-minute Covenant rally at the Behemoth. One of yours at a time. */
export function rallyBehemoth(s: GameState, squad: Squad, heroIds: string[]): ActionResult {
  const t = terr(s), lure = huntSite(s), h = huntLive(s);
  if (!t || !lure) return fail('Your Covenant has no Leviathan Lure');
  if (!h) return fail('No Kraken Hunt is running');
  if (behemothBound(s)) return fail('One of your rallies is already on its way to the Behemoth');
  const chk = checkFleet(s, squad, heroIds, 'rally');
  if (!chk.ok) return chk;
  const travel = marchTravel(s, 20 + dist(homeCoord(s), lure) * 0.5, squad, heroIds);
  // A server Covenant's members strike for real, each with their own fleet: no muster, no simulated joiners.
  const launchAt = t.real ? s.now : s.now + LURE.rallyMs, arriveAt = launchAt + travel * 1000;
  if (arriveAt > h.endAt) return fail('This rally would land after the Hunt ends');
  const joiners = t.real ? [] : rallyJoiners(s, `bh:${h.startAt}:${h.strikes}:${s.marches.length}`, s.now, fleetPower(s, squad, heroIds));
  const m = takeFleet(s, { type: 'lure', id: lure.id }, squad, heroIds, { departAt: launchAt, arriveAt, returnAt: arriveAt + travel * 1000 });
  m.allies = joiners.length; m.targetName = BEHEMOTH_NAME;
  m.rally = { leader: s.commander, you: true, startAt: s.now, launchAt, joiners };
  log(s, t.real ? `Your fleet sails at the ${BEHEMOTH_NAME}.` : `Rally on the ${BEHEMOTH_NAME} is mustering: ${joiners.length} Covenant members answering, launch in 5:00.`);
  return OK;
}
/** A Behemoth rally lands: it strips hull in proportion to the fleet you sent, and brings back spoils. */
export function resolveBehemoth(s: GameState, m: March) {
  const t = terr(s), h = t?.lure.hunt;
  if (!t || !h || h.over || s.now > h.endAt) { log(s, `The ${BEHEMOTH_NAME} was gone when your rally arrived. The fleet turns for home.`); return; }
  const share = Math.min(1.5, squadSize(m.squad) / Math.max(1, marchCapacity(s)));
  const dmg = Math.max(10, Math.round(80 * (1 + (m.allies ?? 0) * 0.25) * share));
  h.hp = Math.max(0, h.hp - dmg); h.strikes++;
  // The Behemoth thrashes: a few subs limp home to the Medbay; none are lost.
  const damaged = emptySquad();
  for (const c of TROOP_CLASSES) { const hit = Math.floor((m.squad[c] ?? 0) * 0.06); damaged[c] = hit - addWounded(s, c, hit); m.squad[c] -= hit; }
  m.loot = [...BEHEMOTH_STRIKE];
  log(s, `Your rally struck the ${BEHEMOTH_NAME} for ${dmg} hull (${Math.round((h.hp / h.maxHp) * 100)}% left). Spoils are on the way home.`);
  // A server Covenant's Hunt lives on the shared board: the server applies the strike and ends and pays the Hunt.
  if (t.real) { queue(t, { id: uid('to'), op: 'strike', dmg, hunt: h.startAt }); return; }
  if (h.hp <= 0) endHunt(s, t);
}

// ---------------- Rallies on Hostile strongholds ----------------
/** One-tap Covenant rally on an outpost held by a Hostile Covenant: musters for five minutes, then sails with the members. */
export function rallyHostile(s: GameState, tileId: string, squad: Squad, heroIds: string[]): ActionResult {
  if (!isMember(s)) return fail('Join a Covenant to lead rallies');
  const tile = tileById(s.world, tileId);
  if (!tile) return fail('Unknown location');
  const tag = ownerTag(s, tile.owner);
  if (!tag || standing(s, tag) !== 'hostile') return fail('Rallies in one tap are for Hostile Covenants: set the Accord first');
  if (tileVeil(s, tile)) return fail('That stronghold is behind a Ghost Veil');
  const ok = canAttackTile(s.world, tile);
  if (!ok.ok) return fail(ok.reason!);
  const chk = checkFleet(s, squad, heroIds, 'rally');
  if (!chk.ok) return chk;
  const launchAt = s.now + LURE.rallyMs, travel = marchTravel(s, travelSeconds(s.world, tile), squad, heroIds);
  const joiners = rallyJoiners(s, `hr:${tile.id}:${Math.floor(s.now / MIN)}`, s.now, fleetPower(s, squad, heroIds));
  const m = takeFleet(s, { type: 'tile', id: tile.id }, squad, heroIds, { departAt: launchAt, arriveAt: launchAt + travel * 1000, returnAt: launchAt + travel * 2000 });
  m.allies = joiners.length; m.targetName = tile.name;
  m.rally = { leader: s.commander, you: true, startAt: s.now, launchAt, joiners };
  log(s, `Rally on [${tag}] ${tile.name} is mustering: ${joiners.length} Covenant members answering, launch in 5:00.`);
  return OK;
}
/** Allied Covenants are off-limits: the reason to refuse an attack on one, if any. */
export function alliedBlock(s: GameState, tag: string | undefined | null): string | null {
  return tag && standing(s, tag) === 'allied' ? ALLIED_BLOCK(tag) : null;
}

// ---------------- Covenant Shop (Honor) ----------------
/**
 * The Covenant Shop ledger. It lives on your Covenant record (so server-mode members, who have no offline territory,
 * have one too); a save from before the move carries its territory ledger over once.
 */
function meritOf(s: GameState) {
  const c = s.covenant;
  if (!c.merit) { const old = terr(s)?.merit; c.merit = old ? { spent: old.spent, day: old.day, bought: { ...old.bought } } : { spent: 0, day: -1, bought: {} }; }
  return c.merit;
}
export const meritLeft = (s: GameState) => Math.max(0, (s.covenant?.honor ?? 0) - (s.covenant?.merit?.spent ?? terr(s)?.merit.spent ?? 0));
export const boughtToday = (s: GameState, id: string) => { const m = s.covenant?.merit ?? terr(s)?.merit; return m && m.day === day(s) ? m.bought[id] ?? 0 : 0; };
export function qmBuy(s: GameState, itemId: string): ActionResult {
  // The same membership answer the Covenant screen uses: a real (server) Covenant counts as much as an offline one.
  if (!isMember(s)) return fail('Join a Covenant first');
  const t = meritOf(s);
  const it = QM_ITEMS.find((x) => x.id === itemId);
  if (!it) return fail('Unknown item');
  if (boughtToday(s, it.id) >= it.perDay) return fail('Sold out for today');
  if (meritLeft(s) < it.honor) return fail(`Needs ${it.honor} Honor`);
  if (t.day !== day(s)) { t.day = day(s); t.bought = {}; }
  t.spent += it.honor; t.bought[it.id] = (t.bought[it.id] ?? 0) + 1;
  applyGrants(s, [it.grant]);
  log(s, `Covenant Shop: ${it.name} for ${it.honor} Honor.`);
  return OK;
}

/** Bio-Cores a sea monster yields: more from big ones and Kraken rallies. */
export const bioCoresFor = (monsterId: string, level?: number) => { const b = SEA_MONSTERS.find((x) => x.id === monsterId); return b ? (b.rally ? 30 : 2 + Math.ceil((level ?? b.level) / 2)) : 0; };
/** Where the Lure stands, in world units (for the map). */
export const structurePos = (st: { X: number; Y: number }) => fromCoord(st.X, st.Y);
export { bastionOf, lureOf };
