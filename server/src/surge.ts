/**
 * Abyssal Pressure Storm defense on the game server: one event per Covenant (Nakama group) per storm window. It
 * appears at its default time a day before the window opens; the leader or an officer may lock in another start
 * inside the window, once. Every member's save adopts it before each request, reports its points into the shared
 * record (Covenant Points), and reinforcements are carried from one member's save to another's. The waves themselves
 * are the shared deterministic rules in src/core/systems/covenantSurge.ts.
 */
import * as Su from '../../src/core/systems/covenantSurge';
import type { SurgeEvent } from '../../src/core/systems/state';
import type { GameState } from '../../src/core/state';
import { GameError, boardName, loadState, transact, type SyncResponse } from './game';
import { myGroup, roster } from './social';

const PERMISSION = 7;
const SYSTEM_USER = '00000000-0000-0000-0000-000000000000';
export const SURGE_COLLECTION = 'surge';
const DAY = 86_400_000;
/** The event, the strongest Domes the Elite Boss Waves strike, and every member's points. */
interface SurgeRecord { event: SurgeEvent | null; top?: string[]; pts?: Record<string, number> }
const requireUser = (ctx: nkruntime.Context) => { if (!ctx.userId) throw new GameError('Sign in first', PERMISSION); return ctx.userId; };
const isUserId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
function parse<T>(payload: string): T {
  try { const v = JSON.parse(payload || '{}'); return (v && typeof v === 'object' ? v : {}) as T; } catch { throw new GameError('Invalid request'); }
}
function readRecord(nk: nkruntime.Nakama, groupId: string): { rec: SurgeRecord; version: string } {
  const [o] = nk.storageRead([{ collection: SURGE_COLLECTION, key: groupId, userId: SYSTEM_USER }]);
  return o ? { rec: o.value as unknown as SurgeRecord, version: o.version } : { rec: { event: null }, version: '*' };
}
function writeRecord(nk: nkruntime.Nakama, groupId: string, rec: SurgeRecord, version: string) {
  nk.storageWrite([{ collection: SURGE_COLLECTION, key: groupId, userId: SYSTEM_USER, value: rec as unknown as Record<string, unknown>, version, permissionRead: 0, permissionWrite: 0 }]);
}
const topDomes = (nk: nkruntime.Nakama, groupId: string, me: string, t: number) =>
  roster(nk, groupId, me, t).sort((a, b) => b.power - a.power).slice(0, Su.TOP_DOMES).map((m) => m.id);

/** A fresh record for this storm window: the default start, and the strongest Domes as they stand now. */
function windowRecord(nk: nkruntime.Nakama, groupId: string, size: number, me: string, t: number): SurgeRecord {
  const sl = Su.stormSlot(t);
  return { event: { id: Su.eventIdFor(groupId, sl), startAt: sl.startAt + Su.DEFAULT_START_MS, cov: groupId, size, by: '', auto: true }, top: topDomes(nk, groupId, me, t), pts: {} };
}

/** Before every request: adopt the Covenant's storm defense into the save and report this member's points. */
export function syncSurge(nk: nkruntime.Nakama, userId: string, s: GameState, logger?: nkruntime.Logger) {
  try {
    const g = myGroup(nk, userId);
    if (!g) return;
    let { rec, version } = readRecord(nk, g.group.id);
    const sl = Su.stormSlot(s.now), size = Math.max(1, g.group.edgeCount || 1);
    if (rec.event?.id !== Su.eventIdFor(g.group.id, sl) && s.now >= sl.startAt - DAY && !(rec.event && s.now < Su.eventEnd(rec.event))) {
      rec = windowRecord(nk, g.group.id, size, userId, s.now);
      try { writeRecord(nk, g.group.id, rec, version); ({ rec, version } = readRecord(nk, g.group.id)); } catch { ({ rec, version } = readRecord(nk, g.group.id)); }
    }
    const ev = rec.event;
    if (!ev || s.now > Su.eventEnd(ev) + DAY) return;
    Su.beginEvent(s, { ...ev, size: Math.max(1, g.group.edgeCount || ev.size) }, (rec.top ?? []).includes(userId));
    const su = Su.surge(s), pts = { ...(rec.pts ?? {}) };
    if (su.event?.id === ev.id && (pts[userId] ?? 0) !== su.merits) {
      pts[userId] = su.merits;
      try { writeRecord(nk, g.group.id, { ...rec, pts }, version); } catch { /* another member wrote first: the next request reports again */ }
    }
    su.covPts = Object.values(pts).reduce((a, n) => a + (Number(n) || 0), 0);
  } catch (e) { logger?.debug('surge sync: %v', String(e)); }
}

/** A leader or officer locks in the start time inside the storm window (once), then their own save adopts it. */
export function handleSurgeStart(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse & { result: { ok: boolean; reason?: string } } {
  const me = requireUser(ctx);
  const req = parse<{ at?: unknown }>(payload);
  const at = Number(req.at), t = now();
  if (!Su.validStart(t, at)) throw new GameError('Pick a time inside the storm window');
  const g = myGroup(nk, me);
  if (!g) throw new GameError('Join a Covenant first');
  if (g.state > 1) throw new GameError('Only the Commander or an officer can schedule', PERMISSION);
  const sl = Su.stormSlot(t), id = Su.eventIdFor(g.group.id, sl);
  const { rec: cur, version } = readRecord(nk, g.group.id);
  const rec = cur.event?.id === id ? cur : windowRecord(nk, g.group.id, Math.max(1, g.group.edgeCount), me, t);
  if (rec.event && rec.event.id === id && !rec.event.auto) throw new GameError('Already scheduled for this storm');
  if (rec.event && rec.event.id === id && t >= rec.event.startAt) throw new GameError('The storm defense is under way');
  const peekMe = loadState(nk, me, t, true)?.state;
  const event: SurgeEvent = { id, startAt: Math.max(t, Math.round(at)), cov: g.group.id, size: Math.max(1, g.group.edgeCount), by: peekMe ? boardName(peekMe, me) : 'Commander' };
  try { writeRecord(nk, g.group.id, { ...rec, event }, version); } catch { throw new GameError('Another officer just scheduled it'); }
  logger?.info('storm defense %s scheduled by %s', event.id, me);
  const { state } = transact(nk, ctx, now, () => null, logger);
  return { state, serverNow: state.now, result: { ok: true } };
}

/** Reinforce a teammate's Dome with a Sentinel or Rally Submarine: both saves change in one write. */
export function handleSurgeHelp(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse & { result: { ok: boolean; reason?: string; name?: string } } {
  const me = requireUser(ctx);
  const req = parse<{ target?: unknown; sub?: unknown }>(payload);
  if (!isUserId(req.target) || req.target === me) throw new GameError('Pick a teammate');
  if (req.sub !== 'sentinel' && req.sub !== 'rally') throw new GameError('Send a Sentinel or a Rally Submarine');
  const target = req.target, sub = req.sub;
  const g = myGroup(nk, me);
  if (!g || !(nk.groupUsersList(g.group.id, 100).groupUsers ?? []).some((u) => u.user.userId === target && u.state <= 2)) throw new GameError('That commander is not in your Covenant');
  const { state, out } = transact(nk, ctx, now, (s, tx) => {
    const ev = Su.surge(s).event;
    if (!ev || ev.cov !== g.group.id) return { ok: false as const, reason: 'No storm defense under way' };
    const mate = tx.other(target);
    if (!mate) return { ok: false as const, reason: 'Commander not found' };
    const name = boardName(mate, target);
    const r = Su.reinforce(s, target, name, sub);
    if (!r.ok) return r;
    Su.receive(mate, ev, me, boardName(s, me), sub, r.post.power, r.post.from, r.post.to);
    return { ok: true as const, name };
  }, logger);
  const o = out as { ok: boolean; reason?: string; name?: string };
  return { state, serverNow: state.now, result: o };
}

export interface SurgeMember { id: string; name: string; power: number; role: string; merits: number; held: number; bypass: boolean; you: boolean; guarded: boolean }
/** The Covenant's storm standings: every member's points, and whose Dome you already reinforce. */
export function handleSurgeStatus(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number): { event: SurgeEvent | null; members: SurgeMember[]; canCommand: boolean; covPts: number } {
  const me = requireUser(ctx), t = now();
  const g = myGroup(nk, me);
  if (!g) return { event: null, members: [], canCommand: false, covPts: 0 };
  const { rec } = readRecord(nk, g.group.id);
  const mine = loadState(nk, me, t, true)?.state;
  const guarded = new Set((mine?.systems?.surge?.reinforce ?? []).filter((r) => r.to >= Su.nextWave(mine!)).map((r) => r.target));
  const members = roster(nk, g.group.id, me, t).slice(0, 60).map((m) => {
    const s = m.you ? mine : loadState(nk, m.id, t, true)?.state;
    const su = s?.systems?.surge, same = !!su?.event && su.event.id === rec.event?.id;
    return { id: m.id, name: m.name, power: m.power, role: m.role, merits: same ? su!.merits : 0, held: same ? su!.held : 0, bypass: same ? su!.bypass : false, you: m.you, guarded: guarded.has(m.id) };
  }).sort((a, b) => b.merits - a.merits || b.power - a.power);
  return { event: rec.event, members, canCommand: g.state <= 1, covPts: members.reduce((a, m) => a + m.merits, 0) };
}
