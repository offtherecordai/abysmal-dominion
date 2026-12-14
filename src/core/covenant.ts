/**
 * The Covenant for offline play: join an open Covenant or found your own, Assist All on your allies'
 * construction / research / repair timers, donate to Covenant Doctrines (shared buffs), and coordinate Trench Kraken
 * rallies that gather for 5 minutes before launching. Fellow members are simulated, deterministically from the
 * Covenant id and the clock, so the game server computes the same thing. Server mode uses the real Covenant instead.
 */
import { huntTarget, spawnById, spawnDef } from './spawns';
import {
  ASSISTS_PER_DAY, COVENANT_BY_ID, DOCTRINES, DOCTRINE_BY_ID, DOCTRINE_MAX, DONATIONS, DONATION_CHARGES_MAX, DONATION_CHARGE_MS, FOUNDED_COLOR, FOUND_COST_CRYSTALS,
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
import * as O from './covorder';
import type { BadgeId, CovOrder, LockId, TeamKey, TierLevel } from './covorder';
/** The offline (simulated) Covenant. Server mode keeps the real one in `s.pact`: ask `membership` for either. */
export const inCovenant = (s: GameState) => !!s.covenant?.id;

export interface Membership { id: string; name: string; tag: string; server: boolean }
/**
 * The one answer to "is this commander in a Covenant, and which?". Server mode reads the real group the server
 * mirrors onto the save (`s.pact`, refreshed on every Covenant call and adopted with the server's state); offline
 * play reads the simulated Covenant. The Covenant screen, the Covenant Shop and every gate use this.
 */
export function membership(s: GameState): Membership | null {
  if (s.pact?.id) return { id: s.pact.id, name: s.pact.name, tag: s.pact.tag, server: true };
  if (s.covenant?.id) return { id: s.covenant.id, name: s.covenant.name, tag: s.covenant.tag, server: false };
  return null;
}
export const isMember = (s: GameState) => !!membership(s);

/** The offline charter (tier titles, badges, locks, flags), created on first use. */
export function orderOf(s: GameState): CovOrder {
  const c = s.covenant;
  if (!c.order || !Array.isArray(c.order.titles)) c.order = O.normalizeOrder(c.order);
  return c.order;
}
/** Offline: are you this Covenant's Warlord? (You found it.) */
export const isWarlordOffline = (s: GameState) => !!s.covenant?.id && s.covenant.founded;

/** Teammates simulated offline add their share to team scores: about one member in four pulls their weight. */
const offlineTeamMult = (s: GameState) => 1 + Math.max(0, (COVENANT_BY_ID[s.covenant.id ?? '']?.members ?? 12) - 1) / 4;
/**
 * Credit your part of a team score (Covenant Gifts, rallies, Honor, Directive pods, Surge score) toward the tier-2
 * Covenant Flags. Offline it lands on your charter at once; the server adds your new share to your real
 * Covenant's charter the next time it syncs your membership (server/src/social.ts).
 */
export function teamCredit(s: GameState, key: TeamKey, n: number) {
  if (!(n > 0) || !isMember(s)) return;
  s.covTeam = { ...(s.covTeam ?? {}), [key]: Math.floor((s.covTeam?.[key] ?? 0) + n) };
  if (!s.pact?.id && s.covenant.id) O.addTeam(orderOf(s), key, n * offlineTeamMult(s));
}
/** A #1 finish in the Battle Of The Abyss: offline it is a pick at once; server mode queues it for the real Covenant. */
export function creditCvcWin(s: GameState, battleId: string, won = 'finished first in the Battle Of The Abyss') {
  if (s.pact?.id) { s.cvcWins = [...new Set([...(s.cvcWins ?? []), battleId])].slice(-10); return; }
  if (s.covenant?.id && O.creditWin(orderOf(s), battleId)) log(s, `Your Covenant ${won}: the Warlord can choose one prestige Covenant Flag to unlock for good.`);
}

const FIRST = ['Mara', 'Oskel', 'Vesper', 'Jory', 'Talia', 'Brune', 'Cassor', 'Wren', 'Ilka', 'Dov', 'Sable', 'Rook', 'Nyra', 'Fenn', 'Halden', 'Quill', 'Zeph', 'Orla', 'Garrick', 'Lumen', 'Teodor', 'Isla', 'Corin', 'Maeve'];
const LAST = ['Deepwell', 'Brinehart', 'Kettle', 'Ashgrove', 'Marrow', 'Coldhook', 'Rivet', 'Fathom', 'Silt', 'Tidewright', 'Gloam', 'Keelson'];
function hash(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}
const h01 = (key: string) => (hash(key) % 100000) / 100000;

export interface CovMember { id: string; name: string; tier: TierLevel; power: number; online: boolean }
/** The simulated roster: the Warlord, then the tiers below. Power is pegged to yours so the roster feels like peers. */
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
    const base: TierLevel = c.founded ? (i < 2 ? 4 : i < 5 ? 3 : i < 8 ? 2 : 1) : i === 0 ? 5 : i < 4 ? 4 : i < 8 ? 3 : i < 14 ? 2 : 1;
    const tier: TierLevel = base === 5 ? 5 : c.order?.tiers[k] ?? base;
    return { id: k, name, tier, power: Math.round(Math.max(800, yourPower) * mult * (0.35 + h01(`${k}p`) * 1.6)), online: h01(`${k}o${hourSlot}`) < 0.45 };
  }).filter((m) => !c.kicked?.includes(m.id)).sort((a, b) => (a.tier === b.tier ? b.power - a.power : b.tier - a.tier));
}

// ---------------- The Warlord's controls (offline) ----------------
const notWarlord = { ok: false as const, reason: 'Only the Warlord can do that' };
const wrap = (r: O.Res): ActionResult => (r.ok ? { ok: true } : { ok: false, reason: r.reason });
function warlordOnly(s: GameState): ActionResult | null { if (!s.covenant?.id) return { ok: false, reason: 'Join a Covenant first' }; return isWarlordOffline(s) ? null : notWarlord; }
const memberIds = (s: GameState) => new Set(['you', ...covMembers(s, 1000).map((m) => m.id)]);
export function covSetTitles(s: GameState, titles: [string, string][]): ActionResult { return warlordOnly(s) ?? wrap(O.setTitles(orderOf(s), titles)); }
export function covSetNotice(s: GameState, text: string): ActionResult { return warlordOnly(s) ?? wrap(O.setNotice(orderOf(s), text, s.now)); }
/** The Warlord sets who may take a leadership action (offline Covenant). */
export function covSetPerm(s: GameState, id: string, tier: number): ActionResult { return warlordOnly(s) ?? wrap(O.setPerm(orderOf(s), id, tier)); }
export function covSetLock(s: GameState, id: LockId, on: boolean): ActionResult { return warlordOnly(s) ?? wrap(O.setLock(orderOf(s), id, on)); }
export function covSetTier(s: GameState, member: string, tier: number): ActionResult {
  const no = warlordOnly(s); if (no) return no;
  if (member === 'you' || !memberIds(s).has(member)) return { ok: false, reason: 'Pick a member' };
  return wrap(O.setTier(orderOf(s), member, tier));
}
export function covSetBadge(s: GameState, member: string, badge: BadgeId, on: boolean): ActionResult {
  const no = warlordOnly(s); if (no) return no;
  if (!memberIds(s).has(member)) return { ok: false, reason: 'Pick a member' };
  return wrap(O.setBadge(orderOf(s), member, badge, on));
}
export function covRemove(s: GameState, member: string): ActionResult {
  const no = warlordOnly(s); if (no) return no;
  const why = O.lockCheck(orderOf(s), 'members'); if (why) return { ok: false, reason: why };
  if (member === 'you' || !memberIds(s).has(member)) return { ok: false, reason: 'Pick a member' };
  s.covenant.kicked = [...(s.covenant.kicked ?? []), member]; O.forget(orderOf(s), member);
  return { ok: true };
}
export function covEquipFlag(s: GameState, id: number): ActionResult { return warlordOnly(s) ?? wrap(O.equipFlag(orderOf(s), id)); }
export function covPickFlag(s: GameState, id: number): ActionResult { return warlordOnly(s) ?? wrap(O.pickFlag(orderOf(s), id)); }
export function covRename(s: GameState, name: string, tag: string): ActionResult {
  const no = warlordOnly(s); if (no) return no;
  const why = O.lockCheck(orderOf(s), 'rename'); if (why) return { ok: false, reason: why };
  const v = validName(name, 3, 24), t = String(tag ?? '').trim().toUpperCase();
  if (!v.ok) return { ok: false, reason: `Covenant name: ${v.reason}` };
  if (!/^[A-Z0-9]{2,4}$/.test(t)) return { ok: false, reason: 'Tag: 2–4 letters or numbers' };
  s.covenant.name = v.value; s.covenant.tag = t;
  s.world.playerPact = { ...s.world.playerPact, name: v.value, tag: t };
  return { ok: true };
}
/** Disband the Covenant you founded (the Warlord's lock can forbid it). */
export function covDisband(s: GameState): ActionResult {
  const no = warlordOnly(s); if (no) return no;
  const why = O.lockCheck(orderOf(s), 'disband'); if (why) return { ok: false, reason: why };
  return leaveCovenant(s);
}
/** Your own badges (offline: what your charter gives the id 'you'). */
export const covLockCheck = (s: GameState, id: LockId): string | null => (s.pact?.id ? O.lockCheck(s.covOrder, id) : s.covenant?.id ? O.lockCheck(s.covenant.order, id) : null);

// ---------------- Join / found / leave ----------------
export function joinCovenant(s: GameState, id: string): ActionResult {
  if (inCovenant(s)) return { ok: false, reason: 'Leave your current Covenant first' };
  const def = COVENANT_BY_ID[id];
  if (!def) return { ok: false, reason: 'Unknown Covenant' };
  s.covenant = { ...newCovenant(), id: def.id, name: def.name, tag: def.tag, color: def.color, joinedAt: s.now, lastTick: s.now };
  s.world.playerPact = { ...s.world.playerPact, name: def.name, tag: def.tag, members: def.members, color: def.color };
  log(s, `You joined the Covenant [${def.tag}] ${def.name}.`);
  return { ok: true };
}
export function foundCovenant(s: GameState, name: string, tag: string): ActionResult {
  if (inCovenant(s)) return { ok: false, reason: 'Leave your current Covenant first' };
  const v = validName(name, 3, 24), t = String(tag ?? '').trim().toUpperCase();
  if (!v.ok) return { ok: false, reason: `Covenant name: ${v.reason}` };
  const n = v.value;
  if (!/^[A-Z0-9]{2,4}$/.test(t)) return { ok: false, reason: 'Tag: 2–4 letters or numbers' };
  if (s.crystals < FOUND_COST_CRYSTALS) return { ok: false, reason: `Founding costs ${FOUND_COST_CRYSTALS} Crystals` };
  s.crystals -= FOUND_COST_CRYSTALS;
  s.covenant = { ...newCovenant(), id: `own_${t}`, name: n, tag: t, color: FOUNDED_COLOR, joinedAt: s.now, founded: true, lastTick: s.now };
  s.world.playerPact = { ...s.world.playerPact, name: n, tag: t, members: 12, color: FOUNDED_COLOR };
  log(s, `You founded the Covenant [${t}] ${n}. Recruits are already signing on.`);
  return { ok: true };
}
export function leaveCovenant(s: GameState): ActionResult {
  if (!inCovenant(s)) return { ok: false, reason: 'You are not in a Covenant' };
  if (s.marches.some((m) => m.rally && m.departAt > s.now)) return { ok: false, reason: 'Finish or cancel your mustering rally first' };
  // Leaving a Covenant you founded disbands it, which the Warlord's own lock forbids.
  if (s.covenant.founded) { const why = O.lockCheck(s.covenant.order, 'disband'); if (why) return { ok: false, reason: why }; }
  log(s, `You left [${s.covenant.tag}] ${s.covenant.name}.`);
  s.covenant = { ...newCovenant(), honor: s.covenant.honor, merit: s.covenant.merit };
  return { ok: true };
}

// ---------------- Assist All ----------------
export interface AllyRequest { id: string; member: string; kind: 'build' | 'research' | 'repair'; label: string; startAt: number; endAt: number; helps: number; maxHelps: number; helpedByYou: boolean; left: number }
const REQ_WINDOW = 15 * MIN;
const BUILD_LABELS = ['Magma Core', 'Submarine Drydock', 'Trench Medbay', 'Abyssal Ore Crusher', 'Hydrothermal Gas Extractor', 'Naval Academy', 'Pressure Vault', 'Covenant Hall'];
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
  c.honor += helped * HONOR_PER_ASSIST; teamCredit(s, 'honor', helped * HONOR_PER_ASSIST);
  log(s, `Assisted ${helped} Covenant member${helped === 1 ? '' : 's'}: +${helped * HONOR_PER_ASSIST} Honor.`);
  return { ok: true, helped, shavedMs };
}

// ---------------- Doctrines ----------------
export const focusDoctrine = (s: GameState): DoctrineId => DOCTRINES[(today(s) + hash(membership(s)?.id ?? '')) % DOCTRINES.length].id;
/** The Doctrines in force: the real Covenant's shared ones (server mode) or the offline Covenant's. */
export const doctrinesOf = (s: GameState): Partial<Record<DoctrineId, { level: number; xp: number }>> => (s.pact?.id ? (s.pactDoctrines ??= {}) : s.covenant.doctrines);
/** Doctrine XP onto a Doctrine table; returns how many levels it gained. Shared by the server's Covenant board. */
export function addXpTo(table: Partial<Record<DoctrineId, { level: number; xp: number }>>, id: DoctrineId, xp: number): number {
  const d = (table[id] ??= { level: 0, xp: 0 });
  let ups = 0;
  if (d.level >= DOCTRINE_MAX) return 0;
  d.xp += xp;
  while (d.level < DOCTRINE_MAX && d.xp >= doctrineXpNeed(d.level)) { d.xp -= doctrineXpNeed(d.level); d.level++; ups++; }
  if (d.level >= DOCTRINE_MAX) d.xp = 0;
  return ups;
}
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
/**
 * Covenant Tech donations run on charges: one back every 20 minutes, 20 at most. A save from before charges starts
 * with a full bank.
 */
export function donationCharges(s: GameState): { n: number; nextAt: number } {
  const d = s.covenant.donations;
  if (d.charges == null || d.chargeAt == null) { d.charges = DONATION_CHARGES_MAX; d.chargeAt = s.now; }
  if (d.charges >= DONATION_CHARGES_MAX) { d.chargeAt = s.now; return { n: d.charges, nextAt: 0 }; }
  const back = Math.floor((s.now - d.chargeAt) / DONATION_CHARGE_MS);
  if (back > 0) { d.charges = Math.min(DONATION_CHARGES_MAX, d.charges + back); d.chargeAt = d.charges >= DONATION_CHARGES_MAX ? s.now : d.chargeAt + back * DONATION_CHARGE_MS; }
  return { n: d.charges, nextAt: d.charges >= DONATION_CHARGES_MAX ? 0 : d.chargeAt + DONATION_CHARGE_MS };
}
export function donationsLeft(s: GameState) { return donationCharges(s).n; }
export function donate(s: GameState, doctrine: string, packet: string): ActionResult {
  if (!isMember(s)) return { ok: false, reason: 'Join a Covenant first' };
  const d = DOCTRINE_BY_ID[doctrine as DoctrineId], p = DONATIONS.find((x) => x.id === packet);
  if (!d || !p) return { ok: false, reason: 'Unknown donation' };
  if ((doctrinesOf(s)[d.id]?.level ?? 0) >= DOCTRINE_MAX) return { ok: false, reason: 'Doctrine is maxed' };
  if (donationsLeft(s) <= 0) return { ok: false, reason: `No donation charges: one returns every ${DONATION_CHARGE_MS / 60_000} minutes` };
  const bill = { [p.res]: p.amount };
  if (!canAfford(s, bill)) return { ok: false, reason: 'Not enough resources' };
  spend(s, bill);
  const c = s.covenant;
  if (c.donations.day !== today(s)) c.donations = { ...c.donations, day: today(s), count: 0 };
  c.donations.count++;
  if (c.donations.charges === DONATION_CHARGES_MAX) c.donations.chargeAt = s.now;
  c.donations.charges = (c.donations.charges ?? DONATION_CHARGES_MAX) - 1;
  s.stats.techDonations = (s.stats.techDonations ?? 0) + 1;
  // Tech donations also feed the Covenant Reserves that raise Bastions and Pylons (core/beacons.ts).
  if (s.territory?.covId) { s.territory.reserves.orichalcum += 40; s.territory.reserves.isotope += 10; }
  const focus = focusDoctrine(s) === d.id ? 2 : 1;
  c.honor += p.honor * focus; teamCredit(s, 'honor', p.honor * focus);
  if (s.pact?.id) {
    // A real Covenant: the XP goes to the shared Doctrines on the server (drained from this outbox after the
    // request); the mirror moves now so the bar fills at once, and the server's board replaces it after.
    (s.pactDonated ??= []).push({ id: uid('dn'), doctrine: d.id, xp: p.xp * focus });
    if (addXpTo(doctrinesOf(s), d.id, p.xp * focus)) log(s, `Covenant Doctrine upgraded: ${d.name} Lv ${doctrinesOf(s)[d.id]!.level}.`);
  } else addDoctrineXp(s, d.id, p.xp * focus);
  return { ok: true };
}
/** Fellow members donate too: each online-ish member adds Doctrine XP to today's focus doctrine every hour. */
export function tickCovenant(s: GameState) {
  const c = s.covenant; if (!c?.id || s.pact?.id) return; // a real Covenant's Doctrines grow from real donations only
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
export function rallyJoiners(s: GameState, key: string, startAt: number, yourPower: number, skip?: string) {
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
/** Rallies other members have started that you can still join (one every 10 minutes, mustering for 5). */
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
 * Needs a Covenant and at least one Goliath. The fleet waits 5 minutes for members, then launches.
 */
export function startRally(s: GameState, target: { type: 'monster' | 'intel'; id: string }, squad: Squad, heroIds: string[], spawnId?: string): ActionResult {
  // Any member leads rallies: of the real Covenant on the game server (s.pact) or the offline one (membership()).
  if (!isMember(s)) return { ok: false, reason: 'Join a Covenant to lead rallies' };
  const locked = covLockCheck(s, 'notices'); if (locked) return { ok: false, reason: locked };
  if ((squad.rally ?? 0) < 1) return { ok: false, reason: 'A Trench Kraken rally needs at least 1 Goliath' };
  const chk = checkFleet(s, squad, heroIds, 'rally');
  if (!chk.ok) return chk;
  let level: number, name: string, spawn: string | undefined, lv: number | undefined;
  if (target.type === 'monster') {
    const b = SEA_MONSTERS.find((x) => x.id === target.id);
    if (!b || !b.rally) return { ok: false, reason: 'Only Trench Krakens are rallied' };
    spawn = huntTarget(s, b.id, spawnId)?.id;
    if (!spawn) return { ok: false, reason: `No ${b.name} on the map right now: one will surface shortly` };
    if (s.charge < b.stamina) return { ok: false, reason: `Need ${b.stamina} O₂` };
    s.charge -= b.stamina; s.stats.staminaSpent += b.stamina;
    const sp = spawnById(s, spawn);
    level = sp ? spawnDef(sp).level : b.level; name = b.name; lv = sp?.lv;
  } else {
    const c = contactById(s, target.id);
    if (!c || c.kind !== 'kraken') return { ok: false, reason: 'That contact is not a Kraken sighting' };
    if (c.status !== 'new') return { ok: false, reason: 'Already dispatched' };
    level = c.level; name = c.name;
  }
  const launchAt = s.now + RALLY_WINDOW_MS;
  const travel = KRAKEN_TRAVEL(s, level, squad, heroIds);
  const key = uid('rl');
  // A real Covenant (online): real members join through the server's rally board, never simulated ones.
  const real = !!s.pact?.id;
  const joiners = real ? [] : rallyJoiners(s, key, s.now, fleetPower(s, squad, heroIds));
  const m = takeFleet(s, target, squad, heroIds, { departAt: launchAt, arriveAt: launchAt + travel * 1000, returnAt: launchAt + travel * 2000 });
  m.allies = joiners.length; m.targetName = name;
  if (spawn) m.spawn = spawn;
  if (lv) m.lv = lv;
  m.rally = { leader: s.commander, you: true, startAt: s.now, launchAt, joiners, ...(real ? { realId: key } : {}) };
  if (target.type === 'intel') { const c = contactById(s, target.id)!; c.status = 'active'; c.marchId = m.id; c.seen = true; }
  log(s, real ? `Rally on ${name} is mustering: your Covenant has been called, launch in 5:00.` : `Rally on ${name} is mustering: ${joiners.length} NPC crews answering, launch in 5:00.`);
  return { ok: true };
}

/** Join a member's rally while it gathers. Needs at least one Goliath in your contingent. */
export function joinRally(s: GameState, rallyId: string, squad: Squad, heroIds: string[]): ActionResult {
  if (!isMember(s)) return { ok: false, reason: 'Join a Covenant first' };
  const r = openRallies(s, fleetPower(s, squad, heroIds)).find((x) => x.id === rallyId);
  if (!r) return { ok: false, reason: 'That rally has already launched' };
  if (r.joined) return { ok: false, reason: 'You already joined this rally' };
  if ((squad.rally ?? 0) < 1) return { ok: false, reason: 'Joining a rally needs at least 1 Goliath' };
  const chk = checkFleet(s, squad, heroIds, 'rally');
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
