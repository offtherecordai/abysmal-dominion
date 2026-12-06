/**
 * Trench Ops on the game server: the Abyssal Crucible against real commanders' defense squads, and the Leviathan
 * Trial's daily leaderboards (solo and Covenant) with their payout mail. The battle rules are the shared ones in
 * src/core/ops; the server only finds opponents, runs the same deterministic fight and keeps the boards.
 */
import * as Ar from '../../src/core/ops/crucible';
import * as Tr from '../../src/core/ops/leviathanTrial';
import type { Tap } from '../../src/core/expsim';
import type { GameState } from '../../src/core/state';
import { GameError, boardName, loadState, transact, type SyncResponse } from './game';

const PERMISSION = 7;
export const CRUCIBLE_BOARD = 'crucible';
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

export function setupOpsBoards(nk: nkruntime.Nakama, logger: nkruntime.Logger) {
  // The Crucible rating can fall, so its board keeps the latest value ('set'), not the best.
  try { nk.leaderboardCreate(CRUCIBLE_BOARD, true, 'descending', 'set', null, null, true); } catch (e) { logger.debug('leaderboard crucible: %v', String(e)); }
}
/** Write a record, creating a day board the first time anyone scores on it. */
function writeBoard(nk: nkruntime.Nakama, id: string, owner: string, name: string, score: number, meta: Record<string, unknown> | null) {
  try { nk.leaderboardRecordWrite(id, owner, name, score, 0, meta); return; } catch { /* the board may not exist yet */ }
  try { nk.leaderboardCreate(id, true, 'descending', 'best', null, null, true); } catch { /* created by another request */ }
  nk.leaderboardRecordWrite(id, owner, name, score, 0, meta);
}
/** After every save: the Crucible rating and today's Trial best. */
export function publishOps(nk: nkruntime.Nakama, userId: string, s: GameState, logger?: nkruntime.Logger) {
  const name = boardName(s, userId);
  try {
    writeBoard(nk, CRUCIBLE_BOARD, userId, name, Math.round(s.crucible?.rating ?? 0), { tag: s.pact?.tag ?? '' });
    const t = s.ops?.trial;
    if (t && t.best > 0) writeBoard(nk, Tr.trialBoard(t.day), userId, name, Math.floor(t.best), { cov: s.pact?.id ?? '', tag: s.pact?.tag ?? '' });
  } catch (e) { logger?.warn('ops board write failed: %v', String(e)); }
}
/** Before every request: mail the payout for any finished Trial day (solo rank, and the Covenant's rank). */
export function settleTrialPayouts(nk: nkruntime.Nakama, userId: string, s: GameState, logger?: nkruntime.Logger) {
  for (const day of Tr.unpaidDays(s)) {
    let solo = 0, cov = 0;
    try {
      const list = nk.leaderboardRecordsList(Tr.trialBoard(day), [userId], 100);
      solo = Number(list.ownerRecords?.[0]?.rank) || 0;
      const mine = s.pact?.id;
      if (mine) {
        const rows = (list.records ?? []).map((r) => ({ score: Number(r.score), cov: String((r.metadata as Record<string, unknown> | undefined)?.cov ?? ''), tag: String((r.metadata as Record<string, unknown> | undefined)?.tag ?? '') }));
        cov = Tr.covenantStandings(rows).findIndex((c) => c.cov === mine) + 1;
      }
    } catch (e) { logger?.debug('trial payout %d: %v', day, String(e)); }
    Tr.mailTrialPayout(s, day, solo, cov);
  }
}

/** Covenant and solo standings for today's Leviathan, for the Trial screen. */
export function handleTrialBoard(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number) {
  const me = requireUser(ctx), s = peek(nk, me, now());
  const day = s?.ops?.trial?.day ?? Math.floor(now() / 86_400_000);
  let records: nkruntime.LeaderboardRecord[] = [], own: nkruntime.LeaderboardRecord | undefined;
  try { const l = nk.leaderboardRecordsList(Tr.trialBoard(day), [me], 100); records = l.records ?? []; own = l.ownerRecords?.[0]; } catch { /* nobody has scored today */ }
  const meta = (r: nkruntime.LeaderboardRecord) => (r.metadata ?? {}) as Record<string, unknown>;
  const solo = records.slice(0, 20).map((r, i) => ({ rank: Number(r.rank) || i + 1, name: r.username ?? 'Commander', tag: String(meta(r).tag ?? ''), score: Number(r.score), you: r.ownerId === me }));
  const covs = Tr.covenantStandings(records.map((r) => ({ score: Number(r.score), cov: String(meta(r).cov ?? ''), tag: String(meta(r).tag ?? '') })))
    .slice(0, 10).map((c, i) => ({ rank: i + 1, tag: c.tag, total: c.total, you: !!s?.pact && c.cov === s.pact.id }));
  return { day, solo, covenants: covs, you: own ? { rank: Number(own.rank) || 0, score: Number(own.score) } : null };
}

/** Three real commanders near your Crucible rating (fewer if the trench is quiet: the client fills in the rest). */
export function handleCrucibleTargets(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number): { opponents: Ar.CrucibleOpponent[] } {
  const me = requireUser(ctx), t = now();
  const mine = peek(nk, me, t);
  if (!mine) return { opponents: [] };
  let records: nkruntime.LeaderboardRecord[] = [];
  try { records = nk.leaderboardRecordsHaystack(CRUCIBLE_BOARD, me, 30).records ?? []; } catch { /* not ranked yet */ }
  if (!records.length) try { records = nk.leaderboardRecordsList(CRUCIBLE_BOARD, null, 30).records ?? []; } catch { /* no board yet */ }
  const rating = mine.crucible?.rating ?? 1000;
  const picks = records.filter((r) => r.ownerId !== me).sort((a, b) => Math.abs(Number(a.score) - rating) - Math.abs(Number(b.score) - rating)).slice(0, 6);
  const out: Ar.CrucibleOpponent[] = [];
  for (const r of picks) {
    if (out.length >= 3) break;
    const def = peek(nk, r.ownerId, t);
    if (!def) continue;
    const opp = Ar.realOpponent(def, r.ownerId, boardName(def, r.ownerId), def.pact?.tag ?? '');
    if (opp.units.length) out.push(opp);
  }
  return { opponents: out.sort((a, b) => a.rating - b.rating) };
}

/** Fight a real commander's defense squad: the same seeded battle the client plays, with your taps. */
export function handleCrucibleFight(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse & { result: { ok: boolean; reason?: string; won?: boolean; delta?: number; tokens?: number } } {
  const me = requireUser(ctx);
  const req = parse<{ target?: unknown; taps?: unknown }>(payload);
  if (!isUserId(req.target) || req.target === me) throw new GameError('Pick an opponent');
  const target = req.target, taps = parseTaps(req.taps);
  const { state, out } = transact(nk, ctx, now, (s, tx) => {
    const def = tx.other(target);
    if (!def) return { ok: false as const, reason: 'Commander not found' };
    const opp = Ar.realOpponent(def, target, boardName(def, target), def.pact?.tag ?? '');
    if (!opp.units.length) return { ok: false as const, reason: 'That commander has no defense squad' };
    const r = Ar.crucibleFight(s, opp, taps);
    if (r.ok) { Ar.recordDefense(def, boardName(s, me), r.won, r.delta); logger?.info('crucible %s -> %s %s', me, target, r.won ? 'won' : 'lost'); }
    return r;
  }, logger);
  const o = out as { ok: boolean; reason?: string; won?: boolean; delta?: number; tokens?: number };
  return { state, serverNow: state.now, result: o.ok ? { ok: true, won: o.won, delta: o.delta, tokens: o.tokens } : { ok: false, reason: o.reason } };
}
