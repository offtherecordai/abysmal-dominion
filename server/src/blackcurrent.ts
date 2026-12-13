/**
 * The Black Current on the server (rules in src/core/blackcurrent.ts): a save's new points go onto the week's Trench
 * leaderboard (`bc_<week>`, best score kept), and after the event each pilot who scored is paid by rank, once.
 */
import * as B from '../../src/core/blackcurrent';
import type { GameState } from '../../src/core/state';
import { boardName, transact } from './game';

function write(nk: nkruntime.Nakama, id: string, owner: string, name: string, score: number) {
  try { nk.leaderboardRecordWrite(id, owner, name, score, 0, null); return; } catch { /* the board may not exist yet */ }
  try { nk.leaderboardCreate(id, true, 'descending', 'best', null, null, true); } catch { /* created meanwhile */ }
  nk.leaderboardRecordWrite(id, owner, name, score, 0, null);
}
export function syncBc(nk: nkruntime.Nakama, ctx: nkruntime.Context, now: () => number, state: GameState, logger?: nkruntime.Logger): GameState {
  const me = ctx.userId, b = state.blackCurrent;
  if (!me || !b || b.week < 0) return state;
  const t = now(), w = B.bcWindow(t);
  // New points: onto the board.
  if (b.pts > b.posted) {
    try { write(nk, B.bcBoard(b.week), me, boardName(state, me), b.pts); }
    catch (e) { logger?.warn('black current board write failed: %v', String(e)); return state; }
    return transact(nk, ctx, now, (s) => { if (s.blackCurrent) s.blackCurrent.posted = s.blackCurrent.pts; }, logger).state;
  }
  // The week this save scored in is over: pay its rank once.
  if (b.pts > 0 && b.week !== w.week && !b.paidWeeks.includes(b.week)) {
    let rank = 0;
    try { const r = nk.leaderboardRecordsList(B.bcBoard(b.week), [me], 1); rank = Number(r.ownerRecords?.[0]?.rank) || 0; } catch { /* no board */ }
    return transact(nk, ctx, now, (s) => { B.payBcRank(s, b.week, rank); }, logger).state;
  }
  return state;
}
