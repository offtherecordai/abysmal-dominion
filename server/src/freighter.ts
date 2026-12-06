/**
 * Sunken Freighter Escort on the game server: real commanders' freighters on the Shipping Lane radar, ambushes and
 * Revenge Raids against them, and Covenant backup guards from real members. The rules are the shared ones in
 * src/core/ops/freighterEscort.ts; the server finds freighters, runs the same seeded fight and writes both saves.
 */
import * as Fr from '../../src/core/ops/freighterEscort';
import * as Ar from '../../src/core/ops/crucible';
import { sidePower, type Tap } from '../../src/core/expsim';
import type { GameState } from '../../src/core/state';
import { GameError, boardName, loadState, transact, type SyncResponse } from './game';
import { myGroup, roster } from './social';

const PERMISSION = 7;
/** One record per commander: their freighter most worth raiding (score = arrival time, metadata = which one). */
export const FREIGHTER_BOARD = 'freighters';
const requireUser = (ctx: nkruntime.Context) => { if (!ctx.userId) throw new GameError('Sign in first', PERMISSION); return ctx.userId; };
const isUserId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
const peek = (nk: nkruntime.Nakama, userId: string, now: number) => loadState(nk, userId, now, true)?.state ?? null;
function parse<T>(payload: string): T {
  try { const v = JSON.parse(payload || '{}'); return (v && typeof v === 'object' ? v : {}) as T; } catch { throw new GameError('Invalid request'); }
}
function parseTaps(v: unknown): Tap[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 400) throw new GameError('Invalid request');
  return v.map((p) => {
    if (!Array.isArray(p) || p.length !== 2 || !Number.isInteger(p[0]) || !Number.isInteger(p[1]) || p[0] < 1 || p[0] > 100_000 || p[1] < 0 || p[1] > 4) throw new GameError('Invalid request');
    return [p[0], p[1]] as Tap;
  });
}
const samePact = (a: GameState, b: GameState) => !!a.pact?.id && a.pact.id === b.pact?.id;

export function setupFreighterBoard(nk: nkruntime.Nakama, logger: nkruntime.Logger) {
  try { nk.leaderboardCreate(FREIGHTER_BOARD, true, 'descending', 'set', null, null, false); } catch (e) { logger.debug('leaderboard freighters: %v', String(e)); }
}
/** After every save: list (or unlist) the commander's raidable freighter. */
export function publishFreighter(nk: nkruntime.Nakama, userId: string, s: GameState, logger?: nkruntime.Logger) {
  const x = s.ops?.freighter ? Fr.raidable(s) : null;
  try {
    if (x) nk.leaderboardRecordWrite(FREIGHTER_BOARD, userId, boardName(s, userId), x.arriveAt, 0, { fid: x.id, tier: x.tier, pact: s.pact?.id ?? '' });
    else nk.leaderboardRecordDelete(FREIGHTER_BOARD, userId);
  } catch (e) { logger?.debug('freighter board: %v', String(e)); }
}

/** Up to four real freighters at sea: never your own, never a Covenant teammate's, never one you robbed today. */
export function handleFreighterTargets(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number): { rivals: Fr.RivalFreighter[] } {
  const me = requireUser(ctx), t = now();
  const mine = peek(nk, me, t);
  if (!mine) return { rivals: [] };
  let records: nkruntime.LeaderboardRecord[] = [];
  try { records = nk.leaderboardRecordsList(FREIGHTER_BOARD, null, 60).records ?? []; } catch { /* nobody at sea */ }
  const hit = new Set(mine.ops?.freighter?.hit ?? []);
  const myPact = mine.pact?.id ?? '';
  const out: Fr.RivalFreighter[] = [];
  for (const r of records) {
    if (out.length >= 4) break;
    const meta = (r.metadata ?? {}) as Record<string, unknown>;
    if (r.ownerId === me || Number(r.score) <= t || (myPact && meta.pact === myPact)) continue;
    const def = peek(nk, r.ownerId, t);
    const x = def?.ops?.freighter?.fleet?.find((y) => y.id === meta.fid && !y.delivered);
    if (!def || !x || samePact(mine, def) || Fr.successfulRaids(x) >= Fr.RAID_CAP) continue;
    const rival = Fr.realRival(def, r.ownerId, boardName(def, r.ownerId), def.pact?.tag ?? '', x);
    if (rival.units.length && !hit.has(rival.id)) out.push(rival);
  }
  return { rivals: out };
}

type RaidOut = { ok: boolean; reason?: string; won?: boolean; took?: Fr.RivalFreighter['cargo'] };
/** Ambush a real freighter (`fid`), or answer a raid with a Revenge Raid (`revenge`: the telemetry entry id). */
export function handleFreighterRaid(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse & { result: RaidOut } {
  const me = requireUser(ctx);
  const req = parse<{ target?: unknown; fid?: unknown; revenge?: unknown; taps?: unknown }>(payload);
  if (!isUserId(req.target) || req.target === me) throw new GameError('Pick a freighter');
  const target = req.target, taps = parseTaps(req.taps);
  const revengeId = typeof req.revenge === 'string' ? req.revenge : '';
  const { state, out } = transact(nk, ctx, now, (s, tx): RaidOut => {
    const def = tx.other(target);
    if (!def) return { ok: false, reason: 'Captain not found' };
    if (samePact(s, def)) return { ok: false, reason: 'Covenant members never raid each other' };
    const entry = revengeId ? Fr.freighter(s).log.find((e) => e.id === revengeId && e.real && e.who === target && e.revenge) : undefined;
    if (revengeId && !entry) return { ok: false, reason: 'Nothing to answer' };
    const x = revengeId ? Fr.raidable(def) : Fr.freighter(def).fleet.find((y) => y.id === req.fid && !y.delivered);
    if (!x) return { ok: false, reason: revengeId ? 'They have no freighter at sea right now' : 'That freighter has reached port' };
    const rival = Fr.realRival(def, target, boardName(def, target), def.pact?.tag ?? '', x);
    const r = Fr.ambush(s, rival, taps, { revenge: !!revengeId });
    if (!r.ok) return r;
    Fr.recordAmbush(def, x.id, { userId: me, name: boardName(s, me), tag: s.pact?.tag ?? '' }, r.won, r.took);
    if (entry) entry.revenge = false;
    logger?.info('freighter ambush %s -> %s %s', me, target, r.won ? 'won' : 'lost');
    return { ok: true, won: r.won, took: r.took };
  }, logger);
  return { state, serverNow: state.now, result: out as RaidOut };
}

/** A real Covenant member's defense squad boards your freighter as its backup guard (the strongest member who has one). */
export function handleFreighterBackup(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse & { result: { ok: boolean; reason?: string; name?: string } } {
  const me = requireUser(ctx);
  const req = parse<{ fid?: unknown }>(payload);
  if (typeof req.fid !== 'string') throw new GameError('Pick a freighter');
  const g = myGroup(nk, me);
  if (!g) throw new GameError('Join a Covenant to request a backup guard', PERMISSION);
  const t = now();
  // Read teammates' saves outside the transaction: only the caller's save changes.
  const guards = roster(nk, g.group.id, me, t).filter((m) => !m.you).map((m) => {
    const mate = peek(nk, m.id, t);
    return { name: m.name, units: mate ? Ar.defenseUnits(mate) : [] };
  }).filter((m) => m.units.length);
  const { state, out } = transact(nk, ctx, now, (s) => {
    const x = Fr.freighter(s).fleet.find((y) => y.id === req.fid && !y.delivered);
    if (!x) return { ok: false, reason: 'That freighter is not at sea' };
    if (x.tier < 1) return { ok: false, reason: 'Backup guards escort Reinforced Bulkhead and Hadal Vault freighters' };
    if (x.backup) return { ok: false, reason: 'A backup guard is already aboard' };
    const m = guards[0];
    if (!m) return { ok: false, reason: 'No teammate has a defense squad set yet' };
    x.backup = { name: m.name, power: sidePower(m.units), units: m.units };
    return { ok: true, name: m.name };
  }, logger);
  return { state, serverNow: state.now, result: out as { ok: boolean; reason?: string; name?: string } };
}
