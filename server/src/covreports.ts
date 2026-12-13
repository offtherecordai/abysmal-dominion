/**
 * The Covenant's shared battle-report archive. When a member's save files a battle that matters to the Covenant
 * (a rally, a dome assault or raid, a defence, a contested Strata Pocket), a compact line goes onto the Covenant's
 * board (system-owned storage, last ARCHIVE_MAX). Members read it on the Covenant screen (ad_cov_reports).
 * The save's cursor (`covReportAt`) moves inside the same transaction that filed the report, so nothing posts twice.
 */
import type { GameState } from '../../src/core/state';
import type { ReportKind } from '../../src/core/reports';
import { groupOf } from './live';

const COLLECTION = 'covreports', SYSTEM_USER = '00000000-0000-0000-0000-000000000000', ARCHIVE_MAX = 60;
const SHARED: ReportKind[] = ['rally', 'assault', 'raid', 'defense', 'contest'];
export interface CovReport { id: string; userId: string; name: string; kind: ReportKind; title: string; won: boolean; at: number; power: number; enemy: number; lost: number; allies?: number }

const sum = (q: Record<string, number> | undefined) => Object.values(q ?? {}).reduce((a, n) => a + (n || 0), 0);

/** Inside a save transaction: the new shareable reports since the cursor, and the cursor moved past them. */
export function takeFresh(s: GameState, userId: string, name: string): CovReport[] {
  if (!s.pact?.id) return [];
  const from = s.covReportAt ?? s.now; // a first sync starts from now: no backlog from before joining
  const fresh = (s.reports ?? []).filter((r) => r.at > from && SHARED.includes(r.kind)).slice(0, 5);
  s.covReportAt = Math.max(from, ...fresh.map((r) => r.at), s.now);
  return fresh.map((r) => ({ id: r.id, userId, name, kind: r.kind, title: r.title.slice(0, 80), won: r.won, at: r.at,
    power: Math.round(r.battle.attackerPower ?? 0), enemy: Math.round(r.battle.defenderPower ?? 0), lost: sum(r.lost as unknown as Record<string, number>), ...(r.allies ? { allies: r.allies } : {}) }));
}

function read(nk: nkruntime.Nakama, g: string): { list: CovReport[]; version: string } {
  const [o] = nk.storageRead([{ collection: COLLECTION, key: g, userId: SYSTEM_USER }]);
  const v = o?.value as { list?: CovReport[] } | undefined;
  return { list: Array.isArray(v?.list) ? v!.list : [], version: o?.version ?? '*' };
}
export function postReports(nk: nkruntime.Nakama, userId: string, list: CovReport[], logger?: nkruntime.Logger) {
  if (!list.length) return;
  const g = groupOf(nk, userId); if (!g) return;
  for (let attempt = 0; attempt < 4; attempt++) {
    const { list: cur, version } = read(nk, g);
    const ids = new Set(cur.map((x) => x.id));
    const next = [...cur, ...list.filter((x) => !ids.has(x.id))].sort((a, b) => a.at - b.at).slice(-ARCHIVE_MAX);
    try { nk.storageWrite([{ collection: COLLECTION, key: g, userId: SYSTEM_USER, value: { list: next }, version, permissionRead: 0, permissionWrite: 0 }]); return; }
    catch (e) { if (attempt === 3) logger?.warn('covenant report archive write failed: %v', String(e)); }
  }
}
export function handleCovReports(ctx: nkruntime.Context, nk: nkruntime.Nakama): { reports: CovReport[] } {
  const g = ctx.userId ? groupOf(nk, ctx.userId) : null;
  return { reports: g ? read(nk, g).list.slice().reverse() : [] };
}
