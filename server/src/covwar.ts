/**
 * The real weekly Covenant Showdown. One war board per week in system-owned storage: every real Covenant whose
 * members score that week, each member's points, and the pairing. Pairing is first come, first matched: a Covenant
 * that scores (points above zero) while another sits unmatched is paired with it for the rest of the week (pairs never change); with no
 * one waiting it waits for the next. Nobody fights a simulated Covenant online.
 *
 * After each request the member's own points (core/wars.ts cvcMine) go onto the board when they changed, and the
 * board's totals are mirrored onto the save (`cvcReal`, refreshed at most once a minute otherwise). After the week
 * ends, the first request writes the final totals, and the save's own tick settles the week from them.
 */
import { cvcMine, cvcWindow } from '../../src/core/wars';
import { weekIdxOf, weekStart } from '../../src/core/calendar';
import type { GameState } from '../../src/core/state';
import { transact } from './game';
import { groupOf } from './live';

const COLLECTION = 'covwar', SYSTEM_USER = '00000000-0000-0000-0000-000000000000', REFRESH_MS = 60_000;
export interface WarBoard { pairs: Record<string, string | null>; points: Record<string, Record<string, number>>; names: Record<string, { tag: string; name: string }> }
const key = (week: number) => `cvc:${week}`;

function read(nk: nkruntime.Nakama, week: number): { board: WarBoard; version: string } {
  const [o] = nk.storageRead([{ collection: COLLECTION, key: key(week), userId: SYSTEM_USER }]);
  const v = o?.value as Partial<WarBoard> | undefined;
  return { board: { pairs: v?.pairs ?? {}, points: v?.points ?? {}, names: v?.names ?? {} }, version: o?.version ?? '*' };
}
const total = (b: WarBoard, g: string) => Object.values(b.points[g] ?? {}).reduce((a, n) => a + n, 0);

/** Put a member's points on the board (pairing their Covenant if it is new this week). */
export function postPoints(b: WarBoard, g: string, tag: string, name: string, userId: string, pts: number) {
  b.names[g] = { tag, name };
  (b.points[g] ??= {})[userId] = pts;
  // A Covenant enters matchmaking once it has scored (dormant Covenants are never someone's rival).
  if (!(g in b.pairs) && total(b, g) > 0) {
    const waiting = Object.keys(b.pairs).find((x) => b.pairs[x] === null && x !== g);
    if (waiting) { b.pairs[waiting] = g; b.pairs[g] = waiting; } else b.pairs[g] = null;
  }
}
export function standing(b: WarBoard, g: string) {
  const foe = b.pairs[g] ?? null;
  return { ours: total(b, g), theirs: foe ? total(b, foe) : 0, foe: foe ? b.names[foe] ?? { tag: '?', name: 'Rival Covenant' } : null };
}

export function syncCvc(nk: nkruntime.Nakama, ctx: nkruntime.Context, now: () => number, state: GameState, logger?: nkruntime.Logger): GameState {
  const me = ctx.userId;
  if (!me || !state.pact?.id) return state;
  const t = now(), w = cvcWindow(t), live = t >= w.startAt && t < w.endAt;
  const settling = state.wars?.cvc && state.wars.cvc.week >= 0 && state.wars.cvc.settled < state.wars.cvc.week && t >= cvcWindow(weekStart(state.wars.cvc.week)).endAt;
  // Last week ended and this save has not settled it: hand it the final totals.
  if (settling) {
    const week = state.wars!.cvc.week, g = groupOf(nk, me);
    if (!g || (state.cvcReal?.week === week && state.cvcReal.final)) return state;
    const st = standing(read(nk, week).board, g);
    return transact(nk, ctx, now, (s) => { s.cvcReal = { week, ...st, final: true, at: t, posted: s.cvcReal?.week === week ? s.cvcReal.posted : 0 }; }, logger).state;
  }
  if (!live || state.wars?.cvc.week !== w.week) return state;
  const mine = cvcMine(state), r = state.cvcReal;
  const changed = !r || r.week !== w.week || r.posted !== mine;
  if (!changed && t - r!.at < REFRESH_MS) return state;
  const g = groupOf(nk, me); if (!g) return state;
  let st = standing(read(nk, w.week).board, g);
  if (changed) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const { board, version } = read(nk, w.week);
      postPoints(board, g, state.pact.tag, state.pact.name, me, mine);
      try { nk.storageWrite([{ collection: COLLECTION, key: key(w.week), userId: SYSTEM_USER, value: board as unknown as Record<string, unknown>, version, permissionRead: 0, permissionWrite: 0 }]); st = standing(board, g); break; }
      catch (e) { if (attempt === 3) { logger?.warn('war board write failed: %v', String(e)); return state; } }
    }
  }
  return transact(nk, ctx, now, (s) => { s.cvcReal = { week: w.week, ...st, at: t, posted: changed ? mine : (s.cvcReal?.posted ?? 0) }; }, logger).state;
}
/** The week index of a time (re-exported for tests). */
export const warWeek = (t: number) => weekIdxOf(t);
