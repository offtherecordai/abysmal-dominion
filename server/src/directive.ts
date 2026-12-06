/**
 * The 5-Day Trench Directive on the game server: a Top-100 board per UTC day, and one board per 5-day cycle whose
 * records carry the Covenant, so Individual and Covenant standings come from the same records. Payouts are mailed
 * before each request for any finished day or cycle. Points themselves come from the shared rules in
 * src/core/systems/trenchDirective.ts.
 */
import * as Dr from '../../src/core/systems/trenchDirective';
import type { GameState } from '../../src/core/state';
import { GameError, boardName, loadState } from './game';

const PERMISSION = 7;
export const dayBoard = (day: number) => `directive_d${day}`;
export const cycleBoard = (cycle: number) => `directive_c${cycle}`;
const requireUser = (ctx: nkruntime.Context) => { if (!ctx.userId) throw new GameError('Sign in first', PERMISSION); return ctx.userId; };
function writeBoard(nk: nkruntime.Nakama, id: string, owner: string, name: string, score: number, meta: Record<string, unknown> | null) {
  try { nk.leaderboardRecordWrite(id, owner, name, score, 0, meta); return; } catch { /* the board may not exist yet */ }
  try { nk.leaderboardCreate(id, true, 'descending', 'set', null, null, true); } catch { /* created by another request */ }
  nk.leaderboardRecordWrite(id, owner, name, score, 0, meta);
}
/** After every save: today's points and the cycle total. */
export function publishDirective(nk: nkruntime.Nakama, userId: string, s: GameState, logger?: nkruntime.Logger) {
  const d = s.systems?.directive;
  if (!d || d.day < 0) return;
  const name = boardName(s, userId), total = d.scores.reduce((a, n) => a + n, 0);
  try {
    if (d.today > 0) writeBoard(nk, dayBoard(d.day), userId, name, d.today, { tag: s.pact?.tag ?? '' });
    if (total > 0) writeBoard(nk, cycleBoard(d.cycle), userId, name, total, { cov: s.pact?.id ?? '', tag: s.pact?.tag ?? '' });
  } catch (e) { logger?.warn('directive board write failed: %v', String(e)); }
}
interface Row { score: number; cov: string; tag: string }
/** Covenant totals from the cycle records, best first. */
export function covenantStandings(rows: Row[]): { cov: string; tag: string; total: number }[] {
  const m = new Map<string, { cov: string; tag: string; total: number }>();
  for (const r of rows) { if (!r.cov) continue; const e = m.get(r.cov) ?? { cov: r.cov, tag: r.tag, total: 0 }; e.total += r.score; m.set(r.cov, e); }
  return [...m.values()].sort((a, b) => b.total - a.total);
}
const meta = (r: nkruntime.LeaderboardRecord) => (r.metadata ?? {}) as Record<string, unknown>;
const rowsOf = (records: nkruntime.LeaderboardRecord[]): Row[] => records.map((r) => ({ score: Number(r.score), cov: String(meta(r).cov ?? ''), tag: String(meta(r).tag ?? '') }));
/** Before every request: mail what finished days and cycles earned, ranked on the real boards. */
export function settleDirective(nk: nkruntime.Nakama, userId: string, s: GameState, logger?: nkruntime.Logger) {
  if (!s.systems?.directive) return;
  Dr.settle(s, {
    day: (day) => { try { return Number(nk.leaderboardRecordsList(dayBoard(day), [userId], 100).ownerRecords?.[0]?.rank) || 0; } catch (e) { logger?.debug('directive day %d: %v', day, String(e)); return 0; } },
    cycle: (cycle) => {
      try {
        const l = nk.leaderboardRecordsList(cycleBoard(cycle), [userId], 100);
        const solo = Number(l.ownerRecords?.[0]?.rank) || 0, mine = s.pact?.id;
        const cov = mine ? covenantStandings(rowsOf(l.records ?? [])).findIndex((c) => c.cov === mine) + 1 : 0;
        return { solo, cov };
      } catch (e) { logger?.debug('directive cycle %d: %v', cycle, String(e)); return { solo: 0, cov: 0 }; }
    },
  });
}
export interface DirectiveBoardView { day: { rank: number; name: string; score: number; you: boolean }[]; cycle: { rank: number; name: string; tag: string; score: number; you: boolean }[]; covenants: { rank: number; tag: string; total: number; you: boolean }[]; you: { day: number; cycle: number } }
/** Today's Top 100, the cycle's Individual top and the Covenant standings. */
export function handleDirectiveBoard(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number): DirectiveBoardView {
  const me = requireUser(ctx), t = now();
  const s = loadState(nk, me, t, true)?.state;
  const today = Math.floor(t / 86_400_000), cycle = Dr.cycleOf(today);
  let dayRecs: nkruntime.LeaderboardRecord[] = [], dayOwn: nkruntime.LeaderboardRecord | undefined, cyc: nkruntime.LeaderboardRecord[] = [], cycOwn: nkruntime.LeaderboardRecord | undefined;
  try { const l = nk.leaderboardRecordsList(dayBoard(today), [me], 100); dayRecs = l.records ?? []; dayOwn = l.ownerRecords?.[0]; } catch { /* nobody has scored today */ }
  try { const l = nk.leaderboardRecordsList(cycleBoard(cycle), [me], 100); cyc = l.records ?? []; cycOwn = l.ownerRecords?.[0]; } catch { /* nobody this cycle */ }
  return {
    day: dayRecs.map((r, i) => ({ rank: Number(r.rank) || i + 1, name: r.username ?? 'Commander', score: Number(r.score), you: r.ownerId === me })),
    cycle: cyc.slice(0, 30).map((r, i) => ({ rank: Number(r.rank) || i + 1, name: r.username ?? 'Commander', tag: String(meta(r).tag ?? ''), score: Number(r.score), you: r.ownerId === me })),
    covenants: covenantStandings(rowsOf(cyc)).slice(0, 10).map((c, i) => ({ rank: i + 1, tag: c.tag, total: c.total, you: !!s?.pact && c.cov === s.pact.id })),
    you: { day: Number(dayOwn?.rank) || 0, cycle: Number(cycOwn?.rank) || 0 },
  };
}
