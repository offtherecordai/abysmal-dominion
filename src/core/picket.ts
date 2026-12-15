/**
 * Picket reinforcement: Covenant members station submarines in each other's domes. A picket fights beside the
 * host's own fleet when a real raid lands (core/realpvp.ts) and takes its share of the losses; the sender recalls
 * whatever is left, and the host can send a picket home at any time. Both saves are changed in one server
 * transaction (server/src/picket.ts); the host's save holds the true numbers, the sender's holds a mirror of what
 * it sent.
 */
import { TROOP_CLASSES, squadSize, type Squad, type TroopClass } from '../data/troops';
import { magmaCoreLevel } from './economy';
import { log, type GameState } from './state';
import { homeTile, travelTo } from './world';
import { tilePos } from './mapgeo';

/** `at`: when the fleet reaches the host's dome (it sails there first; until then it does not defend). */
export interface Picket { from: string; name: string; squad: Squad; at: number }
export interface PicketOut { to: string; name: string; squad: Squad; at: number }
/** Sailing time between two domes (ms), as for any march from the sender's dome. */
export function picketTravelMs(att: GameState, def: GameState): number {
  try { return Math.round(travelTo(att.world, tilePos(homeTile(def.world))) * 1000); } catch { return 60_000; }
}
/** Room left in a host's dome for picket subs. */
export const picketRoom = (def: GameState) => Math.max(0, picketCap(def) - picketSize(def));
/** Pickets in a dome that have arrived (and so fight beside the host). */
export const arrived = (s: GameState) => pickets(s).filter((g) => g.at <= s.now);
/**
 * A request bigger than the host's room is scaled down to fit (each class by the same share), so "Send 25%" to a
 * small dome sends what fits instead of failing. Returns null when nothing fits.
 */
export function fitSquad(squad: Squad, room: number): Squad | null {
  const n = squadSize(squad);
  if (n <= 0 || room <= 0) return null;
  if (n <= room) return squad;
  const k = room / n, out = zero();
  for (const c of TROOP_CLASSES) out[c] = Math.floor((squad[c] ?? 0) * k);
  return squadSize(out) > 0 ? out : null;
}
export const PICKET_SLOTS = 3;
/** How many subs a dome can house as picket, all senders together. */
export const picketCap = (def: GameState) => 1000 + 200 * magmaCoreLevel(def);
export const pickets = (s: GameState) => (s.picket ??= []);
export const picketsOut = (s: GameState) => (s.picketOut ??= []);
export const picketSize = (s: GameState) => pickets(s).reduce((a, g) => a + squadSize(g.squad), 0);
const zero = (): Squad => ({ ironclad: 0, rifleman: 0, sapper: 0, rally: 0 });

export function sendPicket(att: GameState, attId: string, attName: string, def: GameState, defId: string, defName: string, squad: Squad, sameCovenant: boolean): { ok: true; sent: number; at: number } | { ok: false; reason: string } {
  if (attId === defId) return { ok: false, reason: 'Pick another commander' };
  if (!sameCovenant) return { ok: false, reason: 'Only fellow Covenant members can be reinforced' };
  if (squadSize(squad) <= 0) return { ok: false, reason: 'Choose some subs to send' };
  for (const c of TROOP_CLASSES) if ((squad[c] ?? 0) > (att.troops[c] ?? 0)) return { ok: false, reason: 'Not enough subs in port' };
  const list = pickets(def), mine = list.find((g) => g.from === attId);
  if (!mine && list.length >= PICKET_SLOTS) return { ok: false, reason: `${defName}'s dome already houses ${PICKET_SLOTS} Picket fleets` };
  const fit = fitSquad(squad, picketRoom(def));
  if (!fit) return { ok: false, reason: `${defName}'s dome is full: it houses ${picketCap(def).toLocaleString('en-US')} picket subs (more as their Magma Core grows)` };
  squad = fit;
  const sent = squadSize(squad), at = att.now + picketTravelMs(att, def);
  for (const c of TROOP_CLASSES) att.troops[c] -= squad[c] ?? 0;
  const add = (q: Squad) => { for (const c of TROOP_CLASSES) q[c] = (q[c] ?? 0) + (squad[c] ?? 0); };
  // A top-up sails like the first fleet: the whole picket counts as arriving with it.
  if (mine) { add(mine.squad); mine.at = Math.max(mine.at, at); } else list.push({ from: attId, name: attName, squad: { ...zero(), ...squad }, at });
  const out = picketsOut(att), o = out.find((g) => g.to === defId);
  if (o) { add(o.squad); o.at = Math.max(o.at, at); } else out.push({ to: defId, name: defName, squad: { ...zero(), ...squad }, at });
  log(def, `🛡 ${attName} is sending ${sent.toLocaleString('en-US')} subs to your dome as a Picket fleet.`);
  return { ok: true, sent, at };
}

/** Send a picket home (by the sender or by the host): what is left returns to the sender's port at once. */
export function endPicket(att: GameState, attId: string, def: GameState, defId: string): { ok: true; returned: number } | { ok: false; reason: string } {
  const list = pickets(def), i = list.findIndex((g) => g.from === attId);
  const out = picketsOut(att), j = out.findIndex((g) => g.to === defId);
  if (i < 0 && j < 0) return { ok: false, reason: 'No picket there' };
  const g = i >= 0 ? list.splice(i, 1)[0] : null;
  if (j >= 0) out.splice(j, 1);
  if (g) for (const c of TROOP_CLASSES) att.troops[c] = (att.troops[c] ?? 0) + (g.squad[c] ?? 0);
  return { ok: true, returned: g ? squadSize(g.squad) : 0 };
}

/** The defenders in a raid: the host's own fleet plus every picket. */
export function defendingSquad(def: GameState): Squad {
  const q = { ...zero(), ...def.troops };
  for (const g of arrived(def)) for (const c of TROOP_CLASSES) q[c] += g.squad[c] ?? 0;
  return q;
}
/**
 * Share the defenders' losses out: each class loses the same fraction for the host and every picket. Returns the
 * host's own remaining fleet; pickets are cut down in place.
 */
export function shareLosses(def: GameState, start: Squad, end: Squad): Squad {
  const own = zero();
  for (const c of TROOP_CLASSES as readonly TroopClass[]) {
    const keep = start[c] > 0 ? Math.max(0, Math.min(1, end[c] / start[c])) : 1;
    let left = end[c];
    for (const g of arrived(def)) { const k = Math.floor((g.squad[c] ?? 0) * keep); g.squad[c] = k; left -= k; }
    own[c] = Math.max(0, left);
  }
  def.picket = pickets(def).filter((g) => squadSize(g.squad) > 0);
  return own;
}
