/**
 * The Covenant for offline play: join an open Covenant or found your own, Assist All on your allies'
 * construction / research / repair timers, donate to Covenant Doctrines (shared buffs), and coordinate Trench Kraken
 * rallies that gather for 5 minutes before launching. Fellow members are simulated, deterministically from the
 * Covenant id and the clock, so the game server computes the same thing. Server mode uses the real Covenant instead.
 */
import { huntTarget } from './spawns';
import {
  ASSISTS_PER_DAY, COVENANT_BY_ID, DOCTRINES, DOCTRINE_BY_ID, DOCTRINE_MAX, DONATIONS, DONATIONS_PER_DAY, FOUNDED_COLOR, FOUND_COST_GEMS,
  HONOR_PER_ASSIST, RALLY_WINDOW_MS, doctrineXpNeed, type DoctrineId,
} from '../data/covenant';
import { SEA_MONSTERS } from '../data/content';
import { TROOP_CLASSES, type Squad } from '../data/troops';
import { canAfford, marchTravel, spend } from './economy';
import { checkFleet, fleetPower, takeFleet, type ActionResult } from './actions';
import { contactById } from './intel';
import { validName } from './moderation';
import { DAY, HOUR, MIN, log, uid, type GameState, type March } from './state';

export { newCovenant, type CovenantState } from './fresh';
import { newCovenant } from './fresh';
export const inCovenant = (s: GameState) => !!s.covenant?.id;

const FIRST = ['Mara', 'Oskel', 'Vesper', 'Jory', 'Talia', 'Brune', 'Cassor', 'Wren', 'Ilka', 'Dov', 'Sable', 'Rook', 'Nyra', 'Fenn', 'Halden', 'Quill', 'Zeph', 'Orla', 'Garrick', 'Lumen', 'Teodor', 'Isla', 'Corin', 'Maeve'];
const LAST = ['Deepwell', 'Brinehart', 'Kettle', 'Ashgrove', 'Marrow', 'Coldhook', 'Rivet', 'Fathom', 'Silt', 'Tidewright', 'Gloam', 'Keelson'];
function hash(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}
const h01 = (key: string) => (hash(key) % 100000) / 100000;

export interface CovMember { id: string; name: string; role: 'R5' | 'R4' | 'R3' | 'R2'; power: number; online: boolean }
/** The simulated roster: one leader, three officers, the rest. Power is pegged to yours so the roster feels like peers. */
export function covMembers(s: GameState, yourPower: number): CovMember[] {
  const c = s.covenant; if (!c?.id) return [];
  const def = COVENANT_BY_ID[c.id];
  const n = def ? def.members - 1 : 11;
  const mult = def?.powerMult ?? 0.8;
  const hourSlot = Math.floor(s.now / HOUR);
  const used = new Set<string>();
  return Array.from({ length: n }, (_, i) => {
    const k = `${c.id}:${i}`;
    // No two members share a name: on a clash, step to the next surname (then first name) until it is free.
    const f = hash(k) % FIRST.length, l = hash(`${k}l`) % LAST.length;
    let name = `${FIRST[f]} ${LAST[l]}`;
    for (let j = 1; used.has(name) && j < FIRST.length * LAST.length; j++) name = `${FIRST[(f + Math.floor(j / LAST.length)) % FIRST.length]} ${LAST[(l + j) % LAST.length]}`;
    used.add(name);
    const role: CovMember['role'] = c.founded ? (i < 2 ? 'R4' : i < 6 ? 'R3' : 'R2') : i === 0 ? 'R5' : i < 4 ? 'R4' : i < 12 ? 'R3' : 'R2';
    return { id: k, name, role, power: Math.round(Math.max(800, yourPower) * mult * (0.35 + h01(`${k}p`) * 1.6)), online: h01(`${k}o${hourSlot}`) < 0.45 };
  }).sort((a, b) => (a.role === b.role ? b.power - a.power : a.role < b.role ? 1 : -1));
}

// ---------------- Join / found / leave ----------------
export function joinCovenant(s: GameState, id: string): ActionResult {
  if (inCovenant(s)) return { ok: false, reason: 'Leave your current Covenant first' };
  const def = COVENANT_BY_ID[id];
  if (!def) return { ok: false, reason: 'Unknown Covenant' };
  s.covenant = { ...newCovenant(), id: def.id, name: def.name, tag: def.tag, color: def.color, joinedAt: s.now, lastTick: s.now };
  s.world.playerAlliance = { ...s.world.playerAlliance, name: def.name, tag: def.tag, members: def.members, color: def.color };
  log(s, `You joined the Covenant [${def.tag}] ${def.name}.`);
  return { ok: true };
}
export function foundCovenant(s: GameState, name: string, tag: string): ActionResult {
  if (inCovenant(s)) return { ok: false, reason: 'Leave your current Covenant first' };
  const v = validName(name, 3, 24), t = String(tag ?? '').trim().toUpperCase();
  if (!v.ok) return { ok: false, reason: `Covenant name: ${v.reason}` };
  const n = v.value;
  if (!/^[A-Z0-9]{2,4}$/.test(t)) return { ok: false, reason: 'Tag: 2–4 letters or numbers' };
  if (s.gems < FOUND_COST_GEMS) return { ok: false, reason: `Founding costs ${FOUND_COST_GEMS} Crystals` };
  s.gems -= FOUND_COST_GEMS;
  s.covenant = { ...newCovenant(), id: `own_${t}`, name: n, tag: t, color: FOUNDED_COLOR, joinedAt: s.now, founded: true, lastTick: s.now };
  s.world.playerAlliance = { ...s.world.playerAlliance, name: n, tag: t, members: 12, color: FOUNDED_COLOR };
  log(s, `You founded the Covenant [${t}] ${n}. Recruits are already signing on.`);
  return { ok: true };
}
export function leaveCovenant(s: GameState): ActionResult {
  if (!inCovenant(s)) return { ok: false, reason: 'You are not in a Covenant' };
  if (s.marches.some((m) => m.rally && m.departAt > s.now)) return { ok: false, reason: 'Finish or cancel your gathering rally first' };
  log(s, `You left [${s.covenant.tag}] ${s.covenant.name}.`);
  s.covenant = { ...newCovenant(), honor: s.covenant.honor };
  return { ok: true };
}

// ---------------- Assist All ----------------
export interface AllyRequest { id: string; member: string; kind: 'build' | 'research' | 'repair'; label: string; startAt: number; endAt: number; helps: number; maxHelps: number; helpedByYou: boolean; left: number }
const REQ_WINDOW = 15 * MIN;
const BUILD_LABELS = ['Magma Core', 'Submarine Drydock', 'Trench Medbay', 'Abyssal Ore Crusher', 'Hydrothermal Gas Extractor', 'Research Archive', 'Pressure Vault', 'Sonar Radar Array'];
const RESEARCH_LABELS = ['Hydrothermal Manifold', 'Cathodic Hull Coating', 'Cavitation-Free Propellers', 'Bulkhead Pressurization', 'Magnetic Harpoon Reels', 'Rivet-Seal Silos'];
const today = (s: GameState) => Math.floor(s.now / DAY);

/** Help requests open right now: five per 15-minute window, each live for one to eight hours. */
export function allyRequests(s: GameState, yourPower = 1000): AllyRequest[] {
  const c = s.covenant; if (!c?.id) return [];
  const members = covMembers(s, yourPower);
  if (!members.length) return [];
  const w = Math.floor(s.now / REQ_WINDOW);
  const out: AllyRequest[] = [];
  for (let back = 0; back < 4; back++) {
    for (let i = 0; i < 3; i++) {
      const id = `${c.id}:${w - back}:${i}`;
      const m = members[hash(`${id}m`) % members.length];
      const kindRoll = h01(`${id}k`);
      const kind: AllyRequest['kind'] = kindRoll < 0.5 ? 'build' : kindRoll < 0.8 ? 'research' : 'repair';
      const lv = 4 + (hash(`${id}l`) % 18);
      const label = kind === 'build' ? `${BUILD_LABELS[hash(`${id}b`) % BUILD_LABELS.length]} → Lv ${lv}`
        : kind === 'research' ? `${RESEARCH_LABELS[hash(`${id}r`) % RESEARCH_LABELS.length]} Lv ${1 + (lv % 5)}` : `Repairing ${40 + (hash(`${id}n`) % 400)} damaged subs`;
      const startAt = (w - back) * REQ_WINDOW + Math.floor(h01(`${id}s`) * REQ_WINDOW);
      if (startAt > s.now) continue;
      const endAt = startAt + Math.round((1 + h01(`${id}d`) * 7) * HOUR);
      const maxHelps = 10 + (hash(`${id}h`) % 10);
      const helps = Math.min(maxHelps - 1, Math.floor((s.now - startAt) / (4 * MIN)));
      const helpedByYou = c.assist.helped.includes(id);
      // Every help (theirs and yours) cut max(1 min, 1%) of what was left.
      let left = endAt - s.now;
      for (let k = 0; k < helps + (helpedByYou ? 1 : 0) && left > 0; k++) left -= Math.max(MIN, left * 0.01);
      if (left <= 0) continue;
      out.push({ id, member: m.name, kind, label, startAt, endAt, helps: helps + (helpedByYou ? 1 : 0), maxHelps, helpedByYou, left });
    }
  }
  return out.sort((a, b) => Number(a.helpedByYou) - Number(b.helpedByYou) || b.startAt - a.startAt);
}
export function assistsLeft(s: GameState) { return ASSISTS_PER_DAY - (s.covenant.assist.day === today(s) ? s.covenant.assist.count : 0); }

/** Help every open request you haven't helped yet (daily cap). Returns how many and how much time you shaved. */
export function assistAll(s: GameState, yourPower = 1000): ActionResult & { helped?: number; shavedMs?: number } {
  if (!inCovenant(s)) return { ok: false, reason: 'Join a Covenant first' };
  const c = s.covenant;
  if (c.assist.day !== today(s)) c.assist = { day: today(s), count: 0, helped: c.assist.helped.slice(-60) };
  const open = allyRequests(s, yourPower).filter((r) => !r.helpedByYou && r.helps < r.maxHelps);
  if (!open.length) return { ok: false, reason: 'No open help requests right now' };
  let helped = 0, shavedMs = 0;
  for (const r of open) {
    if (c.assist.count >= ASSISTS_PER_DAY) break;
    c.assist.helped.push(r.id); c.assist.count++; helped++;
    shavedMs += Math.max(MIN, r.left * 0.01);
  }
  if (!helped) return { ok: false, reason: `Daily assist limit reached (${ASSISTS_PER_DAY})` };
  c.assist.helped = c.assist.helped.slice(-120);
  c.honor += helped * HONOR_PER_ASSIST;
  log(s, `Assisted ${helped} Covenant member${helped === 1 ? '' : 's'}: +${helped * HONOR_PER_ASSIST} Honor.`);
  return { ok: true, helped, shavedMs };
}

// ---------------- Doctrines ----------------
export const focusDoctrine = (s: GameState): DoctrineId => DOCTRINES[(today(s) + hash(s.covenant?.id ?? '')) % DOCTRINES.length].id;
function addDoctrineXp(s: GameState, id: DoctrineId, xp: number): number {
  const d = (s.covenant.doctrines[id] ??= { level: 0, xp: 0 });
  let ups = 0;
  if (d.level >= DOCTRINE_MAX) return 0;
  d.xp += xp;
  while (d.level < DOCTRINE_MAX && d.xp >= doctrineXpNeed(d.level)) { d.xp -= doctrineXpNeed(d.level); d.level++; ups++; }
  if (d.level >= DOCTRINE_MAX) d.xp = 0;
  if (ups) log(s, `Covenant Doctrine upgraded: ${DOCTRINE_BY_ID[id].name} Lv ${d.level}.`);
  return ups;
}
export function donationsLeft(s: GameState) { return DONATIONS_PER_DAY - (s.covenant.donations.day === today(s) ? s.covenant.donations.count : 0); }
export function donate(s: GameState, doctrine: string, packet: string): ActionResult {
  if (!inCovenant(s)) return { ok: false, reason: 'Join a Covenant first' };
  const d = DOCTRINE_BY_ID[doctrine as DoctrineId], p = DONATIONS.find((x) => x.id === packet);
  if (!d || !p) return { ok: false, reason: 'Unknown donation' };
  if ((s.covenant.doctrines[d.id]?.level ?? 0) >= DOCTRINE_MAX) return { ok: false, reason: 'Doctrine is maxed' };
  if (donationsLeft(s) <= 0) return { ok: false, reason: `Daily donation limit reached (${DONATIONS_PER_DAY})` };
  const bill = { [p.res]: p.amount };
  if (!canAfford(s, bill)) return { ok: false, reason: 'Not enough resources' };
  spend(s, bill);
  const c = s.covenant;
  if (c.donations.day !== today(s)) c.donations = { day: today(s), count: 0 };
  c.donations.count++;
  const focus = focusDoctrine(s) === d.id ? 2 : 1;
  c.honor += p.honor * focus;
  addDoctrineXp(s, d.id, p.xp * focus);
  return { ok: true };
}
/** Fellow members donate too: each online-ish member adds Doctrine XP to today's focus doctrine every hour. */
export function tickCovenant(s: GameState) {
  const c = s.covenant; if (!c?.id) return;
  if (!c.lastTick) c.lastTick = s.now;
  const hours = Math.floor((s.now - c.lastTick) / HOUR);
  if (hours <= 0) return;
  c.lastTick += hours * HOUR;
  const members = COVENANT_BY_ID[c.id]?.members ?? 12;
  addDoctrineXp(s, focusDoctrine(s), Math.min(48, hours) * members * 2);
}

// ---------------- Trench Kraken rallies ----------------
export interface OpenRally { id: string; leader: string; bossId: string; startAt: number; launchAt: number; joiners: { name: string; power: number; at: number }[]; joined: boolean }
const RALLY_SLOT = 10 * MIN;
/** Members who answer a rally, and when (all within the 5-minute window). */
function rallyJoiners(s: GameState, key: string, startAt: number, yourPower: number, skip?: string) {
  const members = covMembers(s, yourPower).filter((m) => m.name !== skip);
  const n = Math.min(members.length, 3 + (hash(`${key}n`) % 4));
  const picked: typeof members = [];
  for (let i = 0; picked.length < n && i < members.length * 2; i++) {
    const m = members[hash(`${key}p${i}`) % members.length];
    if (!picked.includes(m)) picked.push(m);
  }
  return picked.map((m, i) => ({ name: m.name, power: m.power, at: startAt + Math.round(((i + 1) / (n + 1)) * RALLY_WINDOW_MS * (0.7 + h01(`${key}t${i}`) * 0.3)) }))
    .sort((a, b) => a.at - b.at);
}
/** Rallies other members have started that you can still join (one every 10 minutes, gathering for 5). */
export function openRallies(s: GameState, yourPower = 1000): OpenRally[] {
  const c = s.covenant; if (!c?.id) return [];
  const members = covMembers(s, yourPower); if (!members.length) return [];
  const w = Math.floor(s.now / RALLY_SLOT);
  const out: OpenRally[] = [];
  for (const k of [w - 1, w]) {
    const id = `${c.id}:rally:${k}`;
    const startAt = k * RALLY_SLOT + Math.floor(h01(`${id}s`) * (RALLY_SLOT - RALLY_WINDOW_MS));
    const launchAt = startAt + RALLY_WINDOW_MS;
    if (startAt > s.now || launchAt <= s.now) continue;
    const leader = members[hash(`${id}L`) % Math.min(6, members.length)];
    const bossId = yourPower > 60000 && h01(`${id}b`) < 0.5 ? 'colossus' : 'sentinel';
    out.push({ id, leader: leader.name, bossId, startAt, launchAt, joiners: rallyJoiners(s, id, startAt, yourPower, leader.name), joined: c.joined.includes(id) });
  }
  return out;
}

const KRAKEN_TRAVEL = (s: GameState, level: number, squad: Squad, heroIds: string[]) => marchTravel(s, 60 + level * 5, squad, heroIds);

/**
 * Lead a Trench Kraken rally: a Kraken on the map (Searchlight Charge) or a Sonar Radar Kraken sighting (free).
 * Needs a Covenant and at least one Abyssal Rally Vessel. The fleet waits 5 minutes for members, then launches.
 */
export function startRally(s: GameState, target: { type: 'monster' | 'intel'; id: string }, squad: Squad, heroIds: string[], spawnId?: string): ActionResult {
  if (!inCovenant(s)) return { ok: false, reason: 'Join a Covenant to lead rallies' };
  if ((squad.rally ?? 0) < 1) return { ok: false, reason: 'A Trench Kraken rally needs at least 1 Abyssal Rally Vessel' };
  const chk = checkFleet(s, squad, heroIds);
  if (!chk.ok) return chk;
  let level: number, name: string, spawn: string | undefined;
  if (target.type === 'monster') {
    const b = SEA_MONSTERS.find((x) => x.id === target.id);
    if (!b || !b.rally) return { ok: false, reason: 'Only Trench Krakens are rallied' };
    spawn = huntTarget(s, b.id, spawnId)?.id;
    if (!spawn) return { ok: false, reason: `No ${b.name} on the map right now: one will surface shortly` };
    if (s.charge < b.stamina) return { ok: false, reason: `Need ${b.stamina} Searchlight Charge` };
    s.charge -= b.stamina; s.stats.staminaSpent += b.stamina;
    level = b.level; name = b.name;
  } else {
    const c = contactById(s, target.id);
    if (!c || c.kind !== 'kraken') return { ok: false, reason: 'That contact is not a Kraken sighting' };
    if (c.status !== 'new') return { ok: false, reason: 'Already dispatched' };
    level = c.level; name = c.name;
  }
  const launchAt = s.now + RALLY_WINDOW_MS;
  const travel = KRAKEN_TRAVEL(s, level, squad, heroIds);
  const key = uid('rl');
  const joiners = rallyJoiners(s, key, s.now, fleetPower(s, squad, heroIds));
  const m = takeFleet(s, target, squad, heroIds, { departAt: launchAt, arriveAt: launchAt + travel * 1000, returnAt: launchAt + travel * 2000 });
  m.allies = joiners.length; m.targetName = name;
  if (spawn) m.spawn = spawn;
  m.rally = { leader: s.commander, you: true, startAt: s.now, launchAt, joiners };
  if (target.type === 'intel') { const c = contactById(s, target.id)!; c.status = 'active'; c.marchId = m.id; c.seen = true; }
  log(s, `Rally on ${name} is gathering: ${joiners.length} Covenant members answering, launch in 5:00.`);
  return { ok: true };
}

/** Join a member's rally while it gathers. Needs at least one Abyssal Rally Vessel in your contingent. */
export function joinRally(s: GameState, rallyId: string, squad: Squad, heroIds: string[]): ActionResult {
  if (!inCovenant(s)) return { ok: false, reason: 'Join a Covenant first' };
  const r = openRallies(s, fleetPower(s, squad, heroIds)).find((x) => x.id === rallyId);
  if (!r) return { ok: false, reason: 'That rally has already launched' };
  if (r.joined) return { ok: false, reason: 'You already joined this rally' };
  if ((squad.rally ?? 0) < 1) return { ok: false, reason: 'Joining a rally needs at least 1 Abyssal Rally Vessel' };
  const chk = checkFleet(s, squad, heroIds);
  if (!chk.ok) return chk;
  const b = SEA_MONSTERS.find((x) => x.id === r.bossId)!;
  const travel = KRAKEN_TRAVEL(s, b.level, squad, heroIds);
  const m = takeFleet(s, { type: 'monster', id: b.id }, squad, heroIds, { departAt: r.launchAt, arriveAt: r.launchAt + travel * 1000, returnAt: r.launchAt + travel * 2000 });
  m.allies = r.joiners.length + 1; m.targetName = b.name;
  m.rally = { leader: r.leader, you: false, startAt: r.startAt, launchAt: r.launchAt, joiners: [{ name: r.leader, power: r.joiners[0]?.power ?? 0, at: r.startAt }, ...r.joiners] };
  s.covenant.joined = [...s.covenant.joined.slice(-30), r.id];
  log(s, `Joined ${r.leader}'s rally on ${b.name}. Launch in ${Math.ceil((r.launchAt - s.now) / 1000)}s.`);
  return { ok: true };
}

/** Call off a rally you lead before it launches: the fleet returns to the dock at once. */
export function cancelRally(s: GameState, marchId: string): ActionResult {
  const m = s.marches.find((x) => x.id === marchId);
  if (!m?.rally || !m.rally.you) return { ok: false, reason: 'No rally of yours to cancel' };
  if (s.now >= m.rally.launchAt) return { ok: false, reason: 'The rally has already launched' };
  for (const k of TROOP_CLASSES) s.troops[k] += m.squad[k] ?? 0;
  if (m.target.type === 'intel') { const c = contactById(s, m.target.id); if (c) { c.status = 'new'; c.marchId = undefined; } }
  s.marches = s.marches.filter((x) => x.id !== m.id);
  log(s, 'Rally called off. The fleet is back in the dock.');
  return { ok: true };
}

/** Joiners whose subs have reached the rally point by now. */
export const rallyArrived = (m: March, now: number) => (m.rally?.joiners ?? []).filter((j) => j.at <= now);
