/**
 * Benthic Surge on the game server: one schedule per Covenant (Nakama group), set by its leader or an officer, read
 * by every member's save before each request; and reinforcements carried from one member's save to another's. The
 * waves themselves are the shared deterministic rules in src/core/systems/covenantSurge.ts.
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
interface SurgeRecord { event: SurgeEvent | null; lastDay: number }
const requireUser = (ctx: nkruntime.Context) => { if (!ctx.userId) throw new GameError('Sign in first', PERMISSION); return ctx.userId; };
const isUserId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
function parse<T>(payload: string): T {
  try { const v = JSON.parse(payload || '{}'); return (v && typeof v === 'object' ? v : {}) as T; } catch { throw new GameError('Invalid request'); }
}
function readRecord(nk: nkruntime.Nakama, groupId: string): { rec: SurgeRecord; version: string } {
  const [o] = nk.storageRead([{ collection: SURGE_COLLECTION, key: groupId, userId: SYSTEM_USER }]);
  return o ? { rec: o.value as unknown as SurgeRecord, version: o.version } : { rec: { event: null, lastDay: -1 }, version: '*' };
}

/** Before every request: adopt the Covenant's scheduled Surge into the save (and keep its roster size current). */
export function syncSurge(nk: nkruntime.Nakama, userId: string, s: GameState, logger?: nkruntime.Logger) {
  try {
    const g = myGroup(nk, userId);
    if (!g) return;
    const { rec } = readRecord(nk, g.group.id);
    const ev = rec.event;
    if (!ev || s.now > Su.eventEnd(ev) + DAY) return;
    Su.beginEvent(s, { ...ev, size: Math.max(1, g.group.edgeCount || ev.size) });
  } catch (e) { logger?.debug('surge sync: %v', String(e)); }
}

/** A leader or officer schedules the Covenant's Surge (one a day), then their own save adopts it. */
export function handleSurgeStart(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse & { result: { ok: boolean; reason?: string } } {
  const me = requireUser(ctx);
  const req = parse<{ delay?: unknown }>(payload);
  const delay = Number(req.delay);
  if (!(Su.SCHEDULE_DELAYS as readonly number[]).includes(delay)) throw new GameError('Pick a start time');
  const g = myGroup(nk, me);
  if (!g) throw new GameError('Join a Covenant first');
  if (g.state > 1) throw new GameError('Only the Commander or an officer can call a Surge', PERMISSION);
  const t = now(), day = Math.floor(t / DAY);
  const { rec, version } = readRecord(nk, g.group.id);
  if (rec.event && t < Su.eventEnd(rec.event)) throw new GameError('A Surge is already on the way');
  if (rec.lastDay === day) throw new GameError('One Surge a day: your Covenant has had today’s');
  const peekMe = loadState(nk, me, t, true)?.state;
  const event: SurgeEvent = { id: `${g.group.id}:${day}`, startAt: t + delay * 60_000, cov: g.group.id, size: Math.max(1, g.group.edgeCount), by: peekMe ? boardName(peekMe, me) : 'Commander' };
  try {
    nk.storageWrite([{ collection: SURGE_COLLECTION, key: g.group.id, userId: SYSTEM_USER, value: { event, lastDay: day } as unknown as Record<string, unknown>, version, permissionRead: 0, permissionWrite: 0 }]);
  } catch { throw new GameError('Another officer just called a Surge'); }
  logger?.info('surge %s scheduled by %s', event.id, me);
  const { state } = transact(nk, ctx, now, () => null, logger);
  return { state, serverNow: state.now, result: { ok: true } };
}

/** Post a Sentinel or Rally Submarine on a teammate's Dome: both saves change in one write. */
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
    if (!ev || ev.cov !== g.group.id) return { ok: false as const, reason: 'No Surge under way' };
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
/** The Covenant's Surge standings: every member's merits, and who you already guard. */
export function handleSurgeStatus(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number): { event: SurgeEvent | null; members: SurgeMember[]; canCommand: boolean } {
  const me = requireUser(ctx), t = now();
  const g = myGroup(nk, me);
  if (!g) return { event: null, members: [], canCommand: false };
  const { rec } = readRecord(nk, g.group.id);
  const mine = loadState(nk, me, t, true)?.state;
  const guarded = new Set((mine?.systems?.surge?.reinforce ?? []).filter((r) => r.to >= Su.nextWave(mine!)).map((r) => r.target));
  const members = roster(nk, g.group.id, me, t).slice(0, 60).map((m) => {
    const s = m.you ? mine : loadState(nk, m.id, t, true)?.state;
    const su = s?.systems?.surge, same = !!su?.event && su.event.id === rec.event?.id;
    return { id: m.id, name: m.name, power: m.power, role: m.role, merits: same ? su!.merits : 0, held: same ? su!.held : 0, bypass: same ? su!.bypass : false, you: m.you, guarded: guarded.has(m.id) };
  }).sort((a, b) => b.merits - a.merits || b.power - a.power);
  return { event: rec.event, members, canCommand: g.state <= 1 };
}
