/**
 * Real Covenant Help (rules in src/core/covhelp.ts). One help board per Covenant (Nakama group) in system-owned
 * storage, written with version checks. Requests come from members' saves after their actions; Help All changes
 * each requester's save inside its own transaction (atomic, version-checked) and pays the helper afterwards, only
 * for the helps that landed.
 */
import * as H from '../../src/core/covhelp';
import type { GameState } from '../../src/core/state';
import { boardName, transact, type SyncResponse } from './game';
import { LIVE, groupOf, notifyCovenant, notifyUser } from './live';

const COLLECTION = 'covhelp', SYSTEM_USER = '00000000-0000-0000-0000-000000000000';
/** Commands after which a member's requests may have changed (asked, finished, sped up, cancelled). */
export const HELP_CMDS = new Set(['help', 'build', 'buildnew', 'research', 'heal', 'repair', 'instantrepair', 'repairall', 'accelerator', 'crystalfinish', 'freefinish']);

function read(nk: nkruntime.Nakama, groupId: string): { board: H.HelpBoard; version: string } {
  const [o] = nk.storageRead([{ collection: COLLECTION, key: groupId, userId: SYSTEM_USER }]);
  const v = o?.value as Partial<H.HelpBoard> | undefined;
  return { board: { reqs: Array.isArray(v?.reqs) ? v!.reqs as H.HelpRequest[] : [] }, version: o?.version ?? '*' };
}
function write(nk: nkruntime.Nakama, groupId: string, board: H.HelpBoard, version: string) {
  nk.storageWrite([{ collection: COLLECTION, key: groupId, userId: SYSTEM_USER, value: board as unknown as Record<string, unknown>, version, permissionRead: 0, permissionWrite: 0 }]);
}
/** Read-modify-write the board, retrying when another member wrote it in between. */
function update<T>(nk: nkruntime.Nakama, groupId: string, fn: (b: H.HelpBoard) => { changed: boolean; out: T }, logger?: nkruntime.Logger): T {
  for (let attempt = 0; ; attempt++) {
    const { board, version } = read(nk, groupId);
    const r = fn(board);
    if (!r.changed) return r.out;
    try { write(nk, groupId, board, version); return r.out; }
    catch (e) { if (attempt >= 3) { logger?.warn('help board write failed: %v', String(e)); return r.out; } }
  }
}

/** After a member's actions: post / refresh / drop their requests; tell the Covenant about new ones. */
export function postHelp(nk: nkruntime.Nakama, userId: string, username: string, s: GameState, logger?: nkruntime.Logger) {
  const g = groupOf(nk, userId); if (!g) return;
  const name = boardName(s, userId);
  const added = update(nk, g, (b) => { const r = H.syncMember(b, s, userId, name, s.now); return { changed: r.changed, out: r.added }; }, logger);
  if (added.length) notifyCovenant(nk, g, userId, LIVE.COV_EVENT, 'help', { kind: 'help', text: `${name} asked for help: ${added[0].label}` }, undefined, logger);
  void username;
}

export interface HelpListResponse { requests: H.HelpView[]; assistsLeft: number; inCovenant: boolean }
export function handleHelpList(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number): HelpListResponse {
  const me = ctx.userId; if (!me) return { requests: [], assistsLeft: 0, inCovenant: false };
  const g = groupOf(nk, me); if (!g) return { requests: [], assistsLeft: 0, inCovenant: false };
  const { state } = transact(nk, ctx, now, () => null);
  return { requests: H.openFor(read(nk, g).board, me, now()).map(H.viewOf), assistsLeft: H.assistsLeftToday(state), inCovenant: true };
}

export type HelpAllResponse = SyncResponse & { result: { ok: boolean; reason?: string; helped?: number; shavedMs?: number } } & { requests: H.HelpView[] };
export function handleHelpAll(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number, logger?: nkruntime.Logger): HelpAllResponse {
  const me = ctx.userId!;
  const g = groupOf(nk, me);
  const mine = transact(nk, ctx, now, () => null).state;
  const fail = (reason: string): HelpAllResponse => ({ state: mine, serverNow: mine.now, result: { ok: false, reason }, requests: [] });
  if (!g) return fail('Join a Covenant first');
  const left = H.assistsLeftToday(mine);
  if (left <= 0) return fail('Daily assist limit reached');
  const open = H.openFor(read(nk, g).board, me, now()).slice(0, left);
  if (!open.length) return fail('No open help requests right now');
  const from = boardName(mine, me);
  // Each requester's save changes inside its own transaction; only helps that landed count.
  const landed: { req: H.HelpRequest; cut: number }[] = [];
  for (const req of open) {
    try {
      const { out } = transact(nk, { ...ctx, userId: req.userId, username: req.name }, now, (s) => H.receiveHelp(s, req.queueId, from), logger);
      if (out > 0) landed.push({ req, cut: out });
    } catch (e) { logger?.warn('help skipped req=%s: %s', req.id, String(e)); }
  }
  update(nk, g, (b) => {
    for (const { req } of landed) { const r = b.reqs.find((x) => x.id === req.id); if (r && !r.helpers.includes(me)) { r.helpers.push(me); r.helps++; } }
    // Requests whose timer had already gone (finished, cancelled) leave the board.
    const gone = open.filter((o) => !landed.some((l) => l.req.id === o.id)).map((o) => o.id);
    b.reqs = b.reqs.filter((r) => !gone.includes(r.id) && r.helps < r.maxHelps && r.endAt > now());
    return { changed: true, out: null };
  }, logger);
  for (const { req, cut } of landed) notifyUser(nk, req.userId, LIVE.COV_EVENT, 'helped', { kind: 'helped', text: `${from} helped: ${req.label} −${Math.round(cut / 1000)}s` }, undefined, logger);
  const n = landed.length, shaved = landed.reduce((a, l) => a + l.cut, 0);
  const { state } = transact(nk, ctx, now, (s) => H.creditHelper(s, n), logger);
  const requests = H.openFor(read(nk, g).board, me, now()).map(H.viewOf);
  if (!n) return { state, serverNow: state.now, result: { ok: false, reason: 'Those requests have just finished' }, requests };
  return { state, serverNow: state.now, result: { ok: true, helped: n, shavedMs: shaved }, requests };
}
