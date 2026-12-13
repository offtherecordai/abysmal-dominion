/**
 * Real Covenant rallies (rules in src/core/covrally.ts). One rally board per Covenant in system-owned storage.
 * The leader's rally is posted after their `march` command; members join through ad_rally_join; once a rally's
 * muster ends, the first request from any member settles it: the battle is fought once and the outcome is written
 * into every participant's save (each in its own transaction). Settling runs before a request's own transaction.
 */
import * as R from '../../src/core/covrally';
import { armyMods } from '../../src/core/actions';
import type { Squad } from '../../src/data/troops';
import { TROOP_CLASSES } from '../../src/data/troops';
import type { GameState } from '../../src/core/state';
import { boardName, loadState, transact, type SyncResponse } from './game';
import { LIVE, covenantCheer, groupOf, notifyCovenant, notifyUser } from './live';

const COLLECTION = 'covrally', SYSTEM_USER = '00000000-0000-0000-0000-000000000000';

function read(nk: nkruntime.Nakama, groupId: string): { board: R.RallyBoard; version: string } {
  const [o] = nk.storageRead([{ collection: COLLECTION, key: groupId, userId: SYSTEM_USER }]);
  const v = o?.value as Partial<R.RallyBoard> | undefined;
  return { board: { rallies: Array.isArray(v?.rallies) ? v!.rallies as R.RealRally[] : [] }, version: o?.version ?? '*' };
}
function update<T>(nk: nkruntime.Nakama, groupId: string, fn: (b: R.RallyBoard) => { changed: boolean; out: T }, logger?: nkruntime.Logger): T {
  for (let attempt = 0; ; attempt++) {
    const { board, version } = read(nk, groupId);
    const r = fn(board);
    if (!r.changed) return r.out;
    try { nk.storageWrite([{ collection: COLLECTION, key: groupId, userId: SYSTEM_USER, value: board as unknown as Record<string, unknown>, version, permissionRead: 0, permissionWrite: 0 }]); return r.out; }
    catch (e) { if (attempt >= 3) { logger?.warn('rally board write failed: %v', String(e)); return r.out; } }
  }
}

/** After the leader's actions: post a new real rally (and tell the Covenant), or drop one called off. */
export function postRally(nk: nkruntime.Nakama, userId: string, s: GameState, logger?: nkruntime.Logger) {
  const g = groupOf(nk, userId); if (!g) return;
  const name = boardName(s, userId);
  const added = update(nk, g, (b) => { const r = R.syncLeader(b, s, userId, name, s.now); return { changed: r.changed, out: r.added }; }, logger);
  for (const r of added) notifyCovenant(nk, g, userId, LIVE.RALLY, 'rally', { kind: 'rally', id: r.id, text: `${name} is rallying on ${r.name} (Lv ${r.level}): 5 minutes to join` }, { cat: 'rally', title: 'Covenant rally mustering', body: `${name} is rallying on ${r.name}. Join within 5 minutes.` }, logger);
}

/** Settle every rally of this commander's Covenant whose muster has ended. Call before the request's own transaction. */
export function settleRallies(nk: nkruntime.Nakama, ctx: nkruntime.Context, now: () => number, logger?: nkruntime.Logger) {
  const me = ctx.userId; if (!me) return;
  const g = groupOf(nk, me); if (!g) return;
  const t = now();
  const due = read(nk, g).board.rallies.filter((r) => !r.outcome && t >= r.launchAt);
  for (const r of due) {
    // The leader's heroes and buffs lead the combined fleet.
    const leader = loadState(nk, r.leaderId, t, true)?.state;
    const lead = r.members.find((m) => m.userId === r.leaderId);
    const mods = leader && lead ? armyMods(leader, lead.heroIds, { rally: true }) : { tier: 3, attackPct: 0, defensePct: 0, hpPct: 0 };
    const outcome = R.fight(r, mods, t);
    // Claim the settlement on the board first, so two members' requests never fight it twice.
    const claimed = update(nk, g, (b) => { const x = b.rallies.find((y) => y.id === r.id); if (!x || x.outcome) return { changed: false, out: false }; x.outcome = outcome; return { changed: true, out: true }; }, logger);
    if (!claimed) continue;
    for (const m of r.members) {
      try { transact(nk, { ...ctx, userId: m.userId, username: m.name }, now, (s) => R.applyOutcome(s, r.id, outcome), logger); }
      catch (e) { logger?.warn('rally outcome skipped user=%s: %s', m.userId, String(e)); }
      notifyUser(nk, m.userId, LIVE.RALLY, 'rallydone', { kind: 'rallydone', id: r.id, text: `Rally on ${r.name}: ${outcome.won ? 'VICTORY' : 'DEFEAT'} with ${r.members.length} commander${r.members.length === 1 ? '' : 's'}` }, undefined, logger);
    }
    if (outcome.won && r.members.length > 1) covenantCheer(nk, r.leaderId, r.leaderName, g, r.leaderName, leader?.pact?.tag ?? '', `🐙 Rally victory over ${r.name} (Lv ${r.level})! ${r.members.map((m) => m.name).join(', ')}.`, logger);
  }
}

export interface RallyListResponse { open: R.RallyView[]; recent: R.RallyView[]; inCovenant: boolean }
export function handleRallyList(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number, logger?: nkruntime.Logger): RallyListResponse {
  const me = ctx.userId; if (!me) return { open: [], recent: [], inCovenant: false };
  const g = groupOf(nk, me); if (!g) return { open: [], recent: [], inCovenant: false };
  settleRallies(nk, ctx, now, logger);
  const b = read(nk, g).board, t = now();
  return { open: R.mustering(b, t).map((r) => R.viewFor(r, me)), recent: b.rallies.filter((r) => r.outcome || t >= r.launchAt).slice(-8).reverse().map((r) => R.viewFor(r, me)), inCovenant: true };
}

function squadArg(v: unknown): Squad | null {
  if (!v || typeof v !== 'object') return null;
  const out = {} as Squad;
  for (const c of TROOP_CLASSES) { const n = (v as Record<string, unknown>)[c] ?? 0; if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 1e7) return null; out[c] = n; }
  return out;
}
export type RallyJoinResponse = SyncResponse & { result: { ok: boolean; reason?: string } };
export function handleRallyJoin(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): RallyJoinResponse {
  const me = ctx.userId!;
  let req: { id?: unknown; squad?: unknown; heroes?: unknown } = {};
  try { req = JSON.parse(payload || '{}'); } catch { /* invalid */ }
  const squad = squadArg(req.squad), heroIds = Array.isArray(req.heroes) ? req.heroes.filter((h): h is string => typeof h === 'string').slice(0, 3) : [];
  const g = groupOf(nk, me);
  const answer = (ok: boolean, reason?: string): RallyJoinResponse => { const { state } = transact(nk, ctx, now, () => null, logger); return { state, serverNow: state.now, result: { ok, ...(reason ? { reason } : {}) } }; };
  if (!g) return answer(false, 'Join a Covenant first');
  if (typeof req.id !== 'string' || !squad) return answer(false, 'Invalid request');
  const r = read(nk, g).board.rallies.find((x) => x.id === req.id);
  if (!r || r.outcome) return answer(false, 'That rally has already launched');
  if (r.leaderId === me || r.members.some((m) => m.userId === me)) return answer(false, 'You already joined this rally');
  // Heroes must be the joiner's own recruited heroes: checkFleet inside joinReal validates them against the save.
  const { state, out } = transact(nk, ctx, now, (s) => {
    const j = R.joinReal(s, r, squad, heroIds.filter((h) => (s.heroes[h]?.stars ?? 0) > 0));
    return j.ok ? { ok: true as const, member: R.memberOf(s, me, boardName(s, me), j.marchId!) } : { ok: false as const, reason: j.reason };
  }, logger);
  if (!out.ok || !out.member) return { state, serverNow: state.now, result: { ok: false, reason: out.ok ? 'Could not join' : out.reason } };
  const member = out.member;
  const joined = update(nk, g, (b) => {
    const x = b.rallies.find((y) => y.id === r.id);
    if (!x || x.outcome || now() >= x.launchAt || x.members.some((m) => m.userId === me) || x.members.length >= R.MAX_RALLY_MEMBERS) return { changed: false, out: false };
    x.members.push(member); return { changed: true, out: true };
  }, logger);
  if (!joined) {
    // The rally launched or filled while we were joining: give the fleet back.
    const back = transact(nk, ctx, now, (s) => { const m = s.marches.find((x) => x.id === member.marchId); if (m) { for (const c of TROOP_CLASSES) s.troops[c] += m.squad[c] ?? 0; s.marches = s.marches.filter((x) => x !== m); } }, logger).state;
    return { state: back, serverNow: back.now, result: { ok: false, reason: 'That rally launched or filled just now' } };
  }
  notifyCovenant(nk, g, me, LIVE.RALLY, 'rallyjoin', { kind: 'rallyjoin', id: r.id, text: `${member.name} joined the rally on ${r.name}` }, undefined, logger);
  return { state, serverNow: state.now, result: { ok: true } };
}
