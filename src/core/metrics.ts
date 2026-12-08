/**
 * Retention and spend, counted in aggregate. A save records which days (since it was made) it was played; the server
 * folds that into one small record per sign-up day. No personal data: counts and sums only.
 */
import { dayIndex, type GameState } from './state';

export const ACTIVE_DAYS_KEPT = 60;
/** Record today as played. Returns the day offset since sign-up when this is the first visit of the day, else null. */
export function noteActiveDay(s: GameState): number | null {
  const off = dayIndex(s.now) - dayIndex(s.createdAt);
  if (off < 0) return null;
  const days = (s.activeDays ??= []);
  if (days.includes(off)) return null;
  days.push(off);
  if (days.length > ACTIVE_DAYS_KEPT) days.splice(0, days.length - ACTIVE_DAYS_KEPT);
  return off;
}

/** Everyone who signed up on one day. */
export interface Cohort { size: number; d1: number; d7: number; d30: number; payers: number; revenue: number; purchases: number }
export const emptyCohort = (): Cohort => ({ size: 0, d1: 0, d7: 0, d30: 0, payers: 0, revenue: 0, purchases: 0 });
export function bumpVisit(c: Cohort, offset: number) {
  if (offset === 0) c.size++; else if (offset === 1) c.d1++; else if (offset === 7) c.d7++; else if (offset === 30) c.d30++;
}
export function bumpPurchase(c: Cohort, usd: number, first: boolean) { c.purchases++; c.revenue = Math.round((c.revenue + usd) * 100) / 100; if (first) c.payers++; }

export interface MetricsSummary {
  players: number;
  /** Share of players who came back the next day / a week later (only cohorts old enough to know). Null until one is. */
  d1: number | null; d7: number | null; d30: number | null;
  /** Share of players who ever paid; revenue per payer and per player (USD). */
  conversion: number | null; arppu: number | null; arpu: number | null;
  revenue: number;
}
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
/** Fold cohorts (keyed by sign-up day index) into the numbers worth watching. */
export function summarize(cohorts: Record<string, Cohort>, today: number): MetricsSummary {
  const all = Object.entries(cohorts).map(([d, c]) => ({ day: Number(d), c }));
  const sum = (list: typeof all, f: (c: Cohort) => number) => list.reduce((a, x) => a + f(x.c), 0);
  const aged = (n: number) => all.filter((x) => today - x.day >= n);
  const players = sum(all, (c) => c.size), payers = sum(all, (c) => c.payers), revenue = Math.round(sum(all, (c) => c.revenue) * 100) / 100;
  const ret = (n: number, f: (c: Cohort) => number) => pct(sum(aged(n), f), sum(aged(n), (c) => c.size));
  return {
    players, revenue,
    d1: ret(1, (c) => c.d1), d7: ret(7, (c) => c.d7), d30: ret(30, (c) => c.d30),
    conversion: pct(payers, players),
    arppu: payers ? Math.round((revenue / payers) * 100) / 100 : null,
    arpu: players ? Math.round((revenue / players) * 100) / 100 : null,
  };
}
