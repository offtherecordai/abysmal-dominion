/**
 * THE BLACK CURRENT — a competitive Dredging event, every Tuesday 00:00 to Thursday 00:00 UTC.
 *
 * A great cold current crosses the Trench in bands. Its heading and strength shift every four hours (seeded by the
 * week, the same for everyone). While it runs:
 *  - Strata Pockets lying in a band yield 50% more, and what is dredged there scores double;
 *  - a fleet sailing with the current reaches its pocket up to 30% sooner, against it up to 30% later;
 *  - every resource dredged scores Black Current points; points climb a personal milestone ladder and the Trench
 *    leaderboard (`bc_<week>`, kept by the game server), whose top places are paid when the event ends.
 * Choosing which pocket, when (before or after a shift), and which way to sail is the game.
 */
import type { Grant } from '../monetization/catalog';
import { DAY, HOUR, type GameState } from './state';
import { weekIdxOf, weekStart } from './calendar';
import { applyGrants } from './grants';

export const BC_SHIFT = 4 * HOUR;
export interface BcWindow { week: number; startAt: number; endAt: number; live: boolean }
export function bcWindow(t: number): BcWindow {
  const week = weekIdxOf(t), start = weekStart(week) + DAY, end = start + 2 * DAY;
  if (t >= end) { const n = bcWindow(weekStart(week) + 7 * DAY); return { ...n, live: false }; }
  return { week, startAt: start, endAt: end, live: t >= start && t < end };
}
const hash01 = (a: number, b: number) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x27d4eb2d); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
/** The current right now: heading (radians, 0 = east, clockwise on the map), strength (0.15–0.3), band spacing and width. */
export function field(t: number): { angle: number; strength: number; period: number; width: number; shiftAt: number; slot: number } {
  const w = bcWindow(t), slot = Math.max(0, Math.floor((t - w.startAt) / BC_SHIFT));
  const angle = hash01(w.week, slot) * Math.PI * 2, strength = 0.15 + hash01(w.week + 7, slot) * 0.15;
  return { angle, strength, period: 900 + hash01(w.week + 13, slot) * 500, width: 0.38, shiftAt: w.startAt + (slot + 1) * BC_SHIFT, slot };
}
/** Is a map point inside a band of the current? */
export function inCurrent(x: number, y: number, t: number): boolean {
  if (!bcWindow(t).live) return false;
  const f = field(t), along = -x * Math.sin(f.angle) + y * Math.cos(f.angle); // across the flow
  const p = ((along % f.period) + f.period) % f.period / f.period;
  return p < f.width;
}
/** Travel time factor for a voyage from (x0,y0) to (x1,y1): below 1 with the current, above 1 against it. */
export function travelFactor(x0: number, y0: number, x1: number, y1: number, t: number): number {
  if (!bcWindow(t).live) return 1;
  const f = field(t), dx = x1 - x0, dy = y1 - y0, d = Math.sqrt(dx * dx + dy * dy);
  if (d < 1) return 1;
  const cosA = (dx * Math.cos(f.angle) + dy * Math.sin(f.angle)) / d; // +1 with the current, -1 against
  return 1 / Math.max(0.7, Math.min(1.43, 1 + f.strength * 2 * cosA));
}
export const BAND_BONUS = 0.5;

export interface BcState { week: number; pts: number; got: number[]; posted: number; paidWeeks: number[] }
export function bc(s: GameState): BcState {
  const w = bcWindow(s.now), b = (s.blackCurrent ??= { week: -1, pts: 0, got: [], posted: 0, paidWeeks: [] });
  if (w.live && b.week !== w.week) { b.week = w.week; b.pts = 0; b.got = []; b.posted = 0; }
  return b;
}
/** A dredging squad came home: score it (double in the current) and pay the band bonus. */
export function creditDredge(s: GameState, amount: number, res: string, x: number, y: number, startedAt: number): { pts: number; bonus: number } {
  const w = bcWindow(s.now);
  if (!w.live || startedAt < w.startAt || amount <= 0) return { pts: 0, bonus: 0 };
  const band = inCurrent(x, y, startedAt), b = bc(s);
  const pts = Math.round(amount * (band ? 2 : 1)), bonus = band ? Math.round(amount * BAND_BONUS) : 0;
  b.pts += pts;
  if (bonus) applyGrants(s, [{ type: 'resources', bag: { [res]: bonus } }]);
  return { pts, bonus };
}
export const BC_MILES: { pts: number; grants: Grant[] }[] = [
  { pts: 20_000, grants: [{ type: 'acceleratorMinutes', amount: 30 }] },
  { pts: 60_000, grants: [{ type: 'crystals', amount: 40 }, { type: 'stamina', amount: 20 }] },
  { pts: 150_000, grants: [{ type: 'crystals', amount: 80 }, { type: 'silverKeys', amount: 1 }] },
  { pts: 400_000, grants: [{ type: 'crystals', amount: 150 }, { type: 'goldKeys', amount: 1 }] },
];
export function claimBc(s: GameState, i: number): { ok: true; grants: Grant[] } | { ok: false; reason: string } {
  const b = bc(s), m = BC_MILES[i];
  if (!m || b.week !== bcWindow(s.now).week) return { ok: false, reason: 'Unknown milestone' };
  if (b.got.includes(i)) return { ok: false, reason: 'Already claimed' };
  if (b.pts < m.pts) return { ok: false, reason: `Needs ${m.pts.toLocaleString('en-US')} points` };
  b.got.push(i); applyGrants(s, m.grants);
  return { ok: true, grants: m.grants };
}
export const BC_RANK: { upTo: number; grants: Grant[] }[] = [
  { upTo: 1, grants: [{ type: 'crystals', amount: 500 }, { type: 'goldKeys', amount: 2 }] },
  { upTo: 3, grants: [{ type: 'crystals', amount: 300 }, { type: 'goldKeys', amount: 1 }] },
  { upTo: 10, grants: [{ type: 'crystals', amount: 150 }, { type: 'silverKeys', amount: 2 }] },
  { upTo: 50, grants: [{ type: 'crystals', amount: 60 }, { type: 'silverKeys', amount: 1 }] },
];
/** The server pays a finished week's rank (once). */
export function payBcRank(s: GameState, week: number, rank: number): Grant[] | null {
  const b = (s.blackCurrent ??= { week: -1, pts: 0, got: [], posted: 0, paidWeeks: [] });
  if (b.paidWeeks.includes(week)) return null;
  b.paidWeeks.push(week); b.paidWeeks = b.paidWeeks.slice(-8);
  const t = BC_RANK.find((x) => rank >= 1 && rank <= x.upTo);
  if (t) applyGrants(s, t.grants);
  return t?.grants ?? [];
}
export const bcBoard = (week: number) => `bc_${week}`;
