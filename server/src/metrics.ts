/** Aggregate retention and spend: one record per sign-up day, counts and sums only (src/core/metrics.ts). */
import { bumpPurchase, bumpVisit, emptyCohort, summarize, type Cohort, type MetricsSummary } from '../../src/core/metrics';
import { dayIndex } from '../../src/core/state';
import { GameError, ownerIds } from './game';
import { SYSTEM_USER } from './sectors';

const COLLECTION = 'metrics', PERMISSION = 7;
const key = (day: number) => `cohort-${day}`;

/** Read, change and write one cohort; a lost race retries, and a failure never blocks play. */
function update(nk: nkruntime.Nakama, day: number, fn: (c: Cohort) => void, logger?: nkruntime.Logger) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const [obj] = nk.storageRead([{ collection: COLLECTION, key: key(day), userId: SYSTEM_USER }]);
      const c = { ...emptyCohort(), ...((obj?.value ?? {}) as Partial<Cohort>) };
      fn(c);
      nk.storageWrite([{ collection: COLLECTION, key: key(day), userId: SYSTEM_USER, value: c as unknown as Record<string, unknown>, version: obj ? obj.version : '*', permissionRead: 0, permissionWrite: 0 }]);
      return;
    } catch (e) { if (attempt === 3) logger?.warn('metrics update failed day=%v: %v', day, String(e)); }
  }
}
export function recordVisit(nk: nkruntime.Nakama, createdAt: number, offset: number, logger?: nkruntime.Logger) {
  if (offset === 0 || offset === 1 || offset === 7 || offset === 30) update(nk, dayIndex(createdAt), (c) => bumpVisit(c, offset), logger);
}
export function recordPurchase(nk: nkruntime.Nakama, createdAt: number, usd: number, first: boolean, logger?: nkruntime.Logger) {
  if (usd > 0) update(nk, dayIndex(createdAt), (c) => bumpPurchase(c, usd, first), logger);
}

export interface MetricsReport { summary: MetricsSummary; last30: MetricsSummary; cohorts: { day: string; c: Cohort }[] }
/** Owner only: the last 90 sign-up days, summed, plus the most recent 30 by themselves. */
export function handleMetrics(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number): MetricsReport {
  if (!ctx.userId || !ownerIds(ctx).includes(ctx.userId)) throw new GameError('Owner only', PERMISSION);
  const today = dayIndex(now());
  const days = Array.from({ length: 90 }, (_, i) => today - i);
  const got = nk.storageRead(days.map((d) => ({ collection: COLLECTION, key: key(d), userId: SYSTEM_USER })));
  const all: Record<string, Cohort> = {}, recent: Record<string, Cohort> = {};
  for (const o of got) {
    const d = Number(o.key.slice('cohort-'.length)), c = { ...emptyCohort(), ...(o.value as Partial<Cohort>) };
    all[d] = c; if (today - d < 30) recent[d] = c;
  }
  return {
    summary: summarize(all, today), last30: summarize(recent, today),
    cohorts: Object.keys(all).map(Number).sort((a, b) => b - a).map((d) => ({ day: new Date(d * 86_400_000).toISOString().slice(0, 10), c: all[d] })),
  };
}
