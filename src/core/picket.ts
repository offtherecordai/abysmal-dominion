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

export interface Picket { from: string; name: string; squad: Squad; at: number }
export interface PicketOut { to: string; name: string; squad: Squad; at: number }
export const PICKET_SLOTS = 3;
/** How many subs a dome can house as picket, all senders together. */
export const picketCap = (def: GameState) => 1000 + 200 * magmaCoreLevel(def);
export const pickets = (s: GameState) => (s.picket ??= []);
export const picketsOut = (s: GameState) => (s.picketOut ??= []);
export const picketSize = (s: GameState) => pickets(s).reduce((a, g) => a + squadSize(g.squad), 0);
const zero = (): Squad => ({ ironclad: 0, rifleman: 0, sapper: 0, rally: 0 });

export function sendPicket(att: GameState, attId: string, attName: string, def: GameState, defId: string, defName: string, squad: Squad, sameCovenant: boolean): { ok: true } | { ok: false; reason: string } {
  if (attId === defId) return { ok: false, reason: 'Pick another commander' };
  if (!sameCovenant) return { ok: false, reason: 'Only fellow Covenant members can be reinforced' };
  const n = squadSize(squad);
  if (n <= 0) return { ok: false, reason: 'Choose some subs to send' };
  for (const c of TROOP_CLASSES) if ((squad[c] ?? 0) > (att.troops[c] ?? 0)) return { ok: false, reason: 'Not enough subs in port' };
  const list = pickets(def), mine = list.find((g) => g.from === attId);
  if (!mine && list.length >= PICKET_SLOTS) return { ok: false, reason: `${defName}'s dome already houses ${PICKET_SLOTS} pickets` };
  if (picketSize(def) + n > picketCap(def)) return { ok: false, reason: `${defName}'s dome can house ${Math.max(0, picketCap(def) - picketSize(def)).toLocaleString('en-US')} more subs` };
  for (const c of TROOP_CLASSES) att.troops[c] -= squad[c] ?? 0;
  const add = (q: Squad) => { for (const c of TROOP_CLASSES) q[c] = (q[c] ?? 0) + (squad[c] ?? 0); };
  if (mine) add(mine.squad); else list.push({ from: attId, name: attName, squad: { ...zero(), ...squad }, at: att.now });
  const out = picketsOut(att), o = out.find((g) => g.to === defId);
  if (o) add(o.squad); else out.push({ to: defId, name: defName, squad: { ...zero(), ...squad }, at: att.now });
  log(def, `🛡 ${attName} stationed ${n.toLocaleString('en-US')} subs in your dome as a picket.`);
  return { ok: true };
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
  for (const g of pickets(def)) for (const c of TROOP_CLASSES) q[c] += g.squad[c] ?? 0;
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
    for (const g of pickets(def)) { const k = Math.floor((g.squad[c] ?? 0) * keep); g.squad[c] = k; left -= k; }
    own[c] = Math.max(0, left);
  }
  def.picket = pickets(def).filter((g) => squadSize(g.squad) > 0);
  return own;
}
