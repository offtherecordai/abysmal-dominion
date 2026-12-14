/**
 * The Hadal War on the game server (architectural decision AD-4): an authoritative Nakama match per war.
 *
 * - A Covenant officer registers the Covenant (`ad_hadal_queue`). The next real Covenant to register is paired with
 *   it and the server starts a match (`nk.matchCreate('hadal')`). Nobody is ever paired with a simulated opponent:
 *   a registration simply waits (and lapses after two hours).
 * - The match loop runs the war (core/hadal.ts) at two steps a second. Commanders enter, give orders and watch
 *   through `ad_hadal_view`, which reaches the match with `nk.matchSignal` (the same request channel as the rest of
 *   the game, so no realtime socket is needed).
 * - When the war ends the match pays every commander who fought (their own saves, one transaction each), records the
 *   result on both Covenants and tells them, keeps the final board for a minute, then closes.
 */
import { addSquad, hadalRewards, newWar, order, step, topOf, viewOf, warNight, type HWar } from '../../src/core/hadal';
import { HADAL } from '../../src/data/hadal';
import { totalPower } from '../../src/core/actions';
import { applyGrants } from '../../src/core/grants';
import { log } from '../../src/core/state';
import { GameError, boardName, loadState, transact } from './game';
import { LIVE, groupOf, notifyCovenant } from './live';
import { mayDo, orderNow, tierNow } from './covterritory';

const COLLECTION = 'hadalwar', SYSTEM_USER = '00000000-0000-0000-0000-000000000000', TICK_RATE = 2;
const PERMISSION = 7;
interface Side { id: string; name: string; tag: string }
interface Record_ { matchId: string | null; side: 'a' | 'b' | null; opp: Side | null; startedAt: number; endedAt: number; history: { at: number; opp: Side; result: 'win' | 'draw' | 'loss'; score: [number, number]; night?: boolean; fought?: number; top?: { name: string; kills: number; caps: number }[] }[] }
interface Queue { list: { g: string; at: number }[] }
const blank = (): Record_ => ({ matchId: null, side: null, opp: null, startedAt: 0, endedAt: 0, history: [] });

function readRec(nk: nkruntime.Nakama, g: string): { rec: Record_; version: string } {
  const [o] = nk.storageRead([{ collection: COLLECTION, key: `g:${g}`, userId: SYSTEM_USER }]);
  return { rec: { ...blank(), ...(o?.value as Partial<Record_> | undefined) }, version: o?.version ?? '*' };
}
const writeRec = (g: string, rec: Record_, version?: string): nkruntime.StorageWriteRequest => ({ collection: COLLECTION, key: `g:${g}`, userId: SYSTEM_USER, value: rec as unknown as Record<string, unknown>, version, permissionRead: 0, permissionWrite: 0 });
function readQueue(nk: nkruntime.Nakama): { q: Queue; version: string } {
  const [o] = nk.storageRead([{ collection: COLLECTION, key: 'queue', userId: SYSTEM_USER }]);
  const v = o?.value as Partial<Queue> | undefined;
  return { q: { list: Array.isArray(v?.list) ? v!.list : [] }, version: o?.version ?? '*' };
}
function sideOf(nk: nkruntime.Nakama, g: string): Side {
  const grp = nk.groupsGetId([g])[0];
  return { id: g, name: grp?.name ?? 'Covenant', tag: String(grp?.metadata?.tag ?? '').slice(0, 4) };
}
const atWar = (r: Record_) => !!r.matchId && !r.endedAt;
const parse = <T>(payload: string): T => { if (!payload) return {} as T; if (payload.length > 2048) throw new GameError('Request too large'); try { return JSON.parse(payload) as T; } catch { throw new GameError('Malformed JSON'); } };
const requireUser = (ctx: nkruntime.Context) => { if (!ctx.userId) throw new GameError('Sign in first', PERMISSION); return ctx.userId; };

export interface HadalStatus { inCovenant: boolean; officer: boolean; queued: boolean; queuedAt: number; waiting: number; match: { id: string; side: 'a' | 'b'; opp: Side; startedAt: number } | null; history: Record_['history'] }
export function handleHadalStatus(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number): HadalStatus {
  const me = requireUser(ctx), g = groupOf(nk, me);
  if (!g) return { inCovenant: false, officer: false, queued: false, queuedAt: 0, waiting: 0, match: null, history: [] };
  const { rec } = readRec(nk, g), { q } = readQueue(nk), t = now();
  const live = q.list.filter((x) => t - x.at < HADAL.queueMs), mine = live.find((x) => x.g === g);
  return { inCovenant: true, officer: mayDo(orderNow(nk, g), tierNow(nk, me, g), 'hadal'), queued: !!mine, queuedAt: mine?.at ?? 0, waiting: live.filter((x) => x.g !== g).length,
    match: atWar(rec) ? { id: rec.matchId!, side: rec.side!, opp: rec.opp!, startedAt: rec.startedAt } : null, history: rec.history.slice(0, 10) };
}

/** Register the Covenant (officers only), or pair it with a Covenant already waiting and start the war. */
export function handleHadalQueue(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): { result: { ok: boolean; reason?: string; started?: boolean } } {
  const me = requireUser(ctx), g = groupOf(nk, me);
  const req = parse<{ cancel?: unknown }>(payload);
  if (!g) return { result: { ok: false, reason: 'Join a Covenant first' } };
  if (!mayDo(orderNow(nk, g), tierNow(nk, me, g), 'hadal')) return { result: { ok: false, reason: 'Your rank cannot register the Covenant for the Hadal War (the Warlord sets who can)' } };
  if (atWar(readRec(nk, g).rec)) return { result: { ok: false, reason: 'Your Covenant is already at war' } };
  for (let attempt = 0; attempt < 4; attempt++) {
    const t = now(), { q, version } = readQueue(nk);
    q.list = q.list.filter((x) => t - x.at < HADAL.queueMs);
    if (req.cancel === true) { q.list = q.list.filter((x) => x.g !== g); try { nk.storageWrite([{ collection: COLLECTION, key: 'queue', userId: SYSTEM_USER, value: q as unknown as Record<string, unknown>, version, permissionRead: 0, permissionWrite: 0 }]); return { result: { ok: true } }; } catch { continue; } }
    const other = q.list.find((x) => x.g !== g && !atWar(readRec(nk, x.g).rec));
    if (!other) {
      if (!q.list.some((x) => x.g === g)) q.list.push({ g, at: t });
      try { nk.storageWrite([{ collection: COLLECTION, key: 'queue', userId: SYSTEM_USER, value: q as unknown as Record<string, unknown>, version, permissionRead: 0, permissionWrite: 0 }]); return { result: { ok: true, started: false } }; } catch { continue; }
    }
    // Pair: the Covenant that waited longer is the West side.
    q.list = q.list.filter((x) => x.g !== g && x.g !== other.g);
    const A = sideOf(nk, other.g), B = sideOf(nk, g);
    const ra = readRec(nk, other.g), rb = readRec(nk, g);
    try { nk.storageWrite([{ collection: COLLECTION, key: 'queue', userId: SYSTEM_USER, value: q as unknown as Record<string, unknown>, version, permissionRead: 0, permissionWrite: 0 }]); } catch { continue; }
    const matchId = nk.matchCreate('hadal', { a: A.id, b: B.id, an: `[${A.tag}] ${A.name}`, bn: `[${B.tag}] ${B.name}`, night: warNight(t).live });
    nk.storageWrite([
      writeRec(other.g, { ...ra.rec, matchId, side: 'a', opp: B, startedAt: t, endedAt: 0 }),
      writeRec(g, { ...rb.rec, matchId, side: 'b', opp: A, startedAt: t, endedAt: 0 }),
    ]);
    for (const [grp, opp] of [[other.g, B], [g, A]] as const) notifyCovenant(nk, grp, '', LIVE.COV_EVENT, 'hadal', { kind: 'hadal', text: `The Hadal War has begun against [${opp.tag}] ${opp.name}. Enter the battlefield!` }, { cat: 'events', title: 'The Hadal War has begun', body: `Your Covenant is at war with [${opp.tag}] ${opp.name}. 40 minutes: enter now.` }, logger);
    logger?.info('hadal war %s: %s vs %s', matchId, other.g, g);
    return { result: { ok: true, started: true } };
  }
  return { result: { ok: false, reason: 'Busy, try again' } };
}

/** Enter (first call), give an order, and get the battlefield. */
export function handleHadalView(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number): { view?: unknown; error?: string; ended?: boolean } {
  const me = requireUser(ctx), g = groupOf(nk, me);
  if (!g) return { ended: true };
  const req = parse<{ enter?: unknown; to?: unknown }>(payload);
  const { rec } = readRec(nk, g);
  if (!rec.matchId || !rec.side) return { ended: true };
  const sig: { u: string; join?: { name: string; side: 'a' | 'b'; power: number }; to?: string } = { u: me };
  if (req.enter === true) {
    const s = loadState(nk, me, now(), true)?.state;
    if (!s) throw new GameError('No save');
    sig.join = { name: boardName(s, me), side: rec.side, power: totalPower(s) };
  }
  if (typeof req.to === 'string' && /^[a-zA-Z]{2,8}$/.test(req.to)) sig.to = req.to;
  try {
    const out = JSON.parse(nk.matchSignal(rec.matchId, JSON.stringify(sig)) || '{}') as { view?: unknown; error?: string };
    return { view: out.view, error: out.error };
  } catch { return { ended: true }; }
}

// ---------------- The match handler (registered in main.ts; Nakama finds these functions by name) ----------------
interface HadalState { war: HWar; a: string; b: string; settled: boolean; endTick: number; night: boolean }

export function hadalMatchInit(_ctx: nkruntime.Context, _logger: nkruntime.Logger, _nk: nkruntime.Nakama, params: Record<string, unknown>) {
  const state: HadalState = { war: newWar({ a: String(params.an ?? 'West'), b: String(params.bn ?? 'East') }), a: String(params.a ?? ''), b: String(params.b ?? ''), settled: false, endTick: 0, night: params.night === true };
  return { state, tickRate: TICK_RATE, label: JSON.stringify({ hadal: true, a: state.a, b: state.b }) };
}
// Commanders reach the war through matchSignal, never by joining the realtime match.
export function hadalMatchJoinAttempt(_c: nkruntime.Context, _l: nkruntime.Logger, _n: nkruntime.Nakama, _d: nkruntime.MatchDispatcher, _t: number, state: HadalState) { return { state, accept: false, rejectMessage: 'Use ad_hadal_view' }; }
export function hadalMatchJoin(_c: nkruntime.Context, _l: nkruntime.Logger, _n: nkruntime.Nakama, _d: nkruntime.MatchDispatcher, _t: number, state: HadalState) { return { state }; }
export function hadalMatchLeave(_c: nkruntime.Context, _l: nkruntime.Logger, _n: nkruntime.Nakama, _d: nkruntime.MatchDispatcher, _t: number, state: HadalState) { return { state }; }
export function hadalMatchTerminate(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, _d: nkruntime.MatchDispatcher, _t: number, state: HadalState) {
  // The server is shutting down mid-war: settle it on the scores so far.
  if (!state.settled) { state.war.over = true; state.war.winner = Math.floor(state.war.score.a) === Math.floor(state.war.score.b) ? 'draw' : state.war.score.a > state.war.score.b ? 'a' : 'b'; settleWar(ctx, logger, nk, state); }
  return { state };
}
export function hadalMatchSignal(_c: nkruntime.Context, _l: nkruntime.Logger, _n: nkruntime.Nakama, _d: nkruntime.MatchDispatcher, _t: number, state: HadalState, data: string) {
  let sig: { u?: string; join?: { name?: string; side?: string; power?: number }; to?: string };
  try { sig = JSON.parse(data); } catch { return { state, data: JSON.stringify({ error: 'bad signal' }) }; }
  const u = String(sig.u ?? '');
  if (sig.join && (sig.join.side === 'a' || sig.join.side === 'b') && !state.war.over) addSquad(state.war, u, String(sig.join.name ?? 'Commander'), sig.join.side, Number(sig.join.power) || 0);
  const error = sig.to ? order(state.war, u, sig.to) : null;
  return { state, data: JSON.stringify({ view: viewOf(state.war, u), error: error ?? undefined }) };
}
export function hadalMatchLoop(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, _d: nkruntime.MatchDispatcher, tick: number, state: HadalState) {
  if (!state.war.over) step(state.war, 1 / TICK_RATE);
  if (state.war.over && !state.settled) { settleWar(ctx, logger, nk, state); state.endTick = tick; }
  // The final board stays up for a minute, then the match closes.
  if (state.settled && tick - state.endTick > 60 * TICK_RATE) return null;
  return { state };
}

function settleWar(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, state: HadalState) {
  state.settled = true;
  const w = state.war, at = Date.now();
  const resultOf = (side: 'a' | 'b'): 'win' | 'draw' | 'loss' => (w.winner === 'draw' ? 'draw' : w.winner === side ? 'win' : 'loss');
  for (const q of Object.values(w.squads)) {
    const r = resultOf(q.side), grants = hadalRewards(r, state.night);
    try {
      transact(nk, { ...ctx, userId: q.id, username: '' }, () => Date.now(), (s) => {
        applyGrants(s, grants);
        log(s, `Hadal War ${r === 'win' ? 'won' : r === 'draw' ? 'drawn' : 'lost'} (${Math.floor(w.score[q.side])}–${Math.floor(w.score[q.side === 'a' ? 'b' : 'a'])}): ${q.kills} sunk, ${q.caps} captures. Rewards are in your stores.`);
      }, logger);
    } catch (e) { logger.warn('hadal reward skipped %s: %s', q.id, String(e)); }
  }
  for (const side of ['a', 'b'] as const) {
    const g = side === 'a' ? state.a : state.b; if (!g) continue;
    try {
      const { rec, version } = readRec(nk, g);
      const opp = rec.opp ?? { id: '', name: 'Covenant', tag: '' };
      rec.endedAt = at;
      rec.history.unshift({ at, opp, result: resultOf(side), score: [Math.floor(w.score[side]), Math.floor(w.score[side === 'a' ? 'b' : 'a'])], night: state.night, fought: Object.values(w.squads).filter((q) => q.side === side).length, top: topOf(w, side) });
      rec.history = rec.history.slice(0, 20);
      nk.storageWrite([writeRec(g, rec, version)]);
      notifyCovenant(nk, g, '', LIVE.COV_EVENT, 'hadal', { kind: 'hadal', text: `Hadal War ${resultOf(side) === 'win' ? 'won' : resultOf(side) === 'draw' ? 'drawn' : 'lost'} against [${opp.tag}] ${opp.name}.` }, undefined, logger);
    } catch (e) { logger.warn('hadal record skipped %s: %s', g, String(e)); }
  }
}
