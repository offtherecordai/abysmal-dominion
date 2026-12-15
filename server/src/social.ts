/**
 * Multiplayer features: raids on real players, pacts (Nakama groups) and chat (Nakama channels).
 * Every handler re-checks permissions on the server; nothing the client says about other players is trusted.
 */
import { cycleBoard, dayBoard } from './directive';
import { RETIRED_BOARDS, RETIRED_PACT_CHANNEL } from './retired';
import { TROOP_CLASSES, type Squad } from '../../src/data/troops';
import { cleanChat, validName } from '../../src/core/moderation';
import { canRaidReal, launchRealRaid, realTargetInfo, scoutReal, type RealTargetInfo, type ScoutIntel } from '../../src/core/realpvp';
import { uid, type GameState } from '../../src/core/state';
import { isRecruited } from '../../src/core/heroes';
import * as G from '../../src/core/picket';
import { BOARDS, GameError, boardName, devHelperAllowed, handlePurchase, loadState, transact, type SyncResponse } from './game';
import { readRegistry, registryWrite } from './sectors';
import { LIVE, covenantCheer, notifyCovenant, notifyUser } from './live';
import { PACK_GIFT_MIN_USD, receivePackGift } from '../../src/core/loops';
import { SKIN_BY_ID } from '../../src/data/dome';
import { COVENANT_CRATE, SURGE_PACKS, receiveCrate } from '../../src/core/storm';
import { SKU_BY_ID } from '../../src/monetization/catalog';
import { magmaCoreLevel } from '../../src/core/economy';
import { totalPower } from '../../src/core/actions';
import * as O from '../../src/core/covorder';
import { isPortraitKey, publicAvatar } from '../../src/core/avatar';
import type { CovOrder, TeamKey } from '../../src/core/covorder';

export const PACT_COST_CRYSTALS = 500;
export const PACT_MAX_MEMBERS = 30;
const SYSTEM_USER = '00000000-0000-0000-0000-000000000000';
const ROOM = 1, GROUP = 3;
const PERMISSION = 7, NOT_FOUND = 5, RESOURCE_EXHAUSTED = 8;

function parse<T>(payload: string): T {
  if (!payload) return {} as T;
  if (payload.length > 8192) throw new GameError('Request too large');
  try { return JSON.parse(payload) as T; } catch { throw new GameError('Malformed JSON'); }
}
const requireUser = (ctx: nkruntime.Context) => { if (!ctx.userId) throw new GameError('Sign in first', PERMISSION); return ctx.userId; };
const isUserId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
/** Read another player's save without taking part in the write (scouting, listings). */
const peek = (nk: nkruntime.Nakama, userId: string, now: number) => loadState(nk, userId, now, true)?.state ?? null;

export function myGroup(nk: nkruntime.Nakama, userId: string): { group: nkruntime.Group; state: number } | null {
  const list = nk.userGroupsList(userId, 10).userGroups ?? [];
  return list.find((g) => g.state <= 2) ?? null; // 0 superadmin, 1 admin, 2 member (3 = join request)
}
const pactOf = (g: nkruntime.Group) => ({ id: g.id, name: g.name, tag: String(g.metadata?.tag ?? '').slice(0, 4) });

// ---------------------------------------------------------------- Raids

export function handleTargets(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number): { targets: RealTargetInfo[] } {
  const me = requireUser(ctx), t = now();
  const mine = peek(nk, me, t);
  if (!mine) return { targets: [] };
  let records: nkruntime.LeaderboardRecord[] = [];
  try { records = nk.leaderboardRecordsHaystack('power', me, 40).records ?? []; } catch { /* not ranked yet */ }
  if (!records.length) records = nk.leaderboardRecordsList('power', null, 40).records ?? [];
  const myPact = mine.pact?.id;
  const targets: RealTargetInfo[] = [];
  for (const r of records) {
    if (r.ownerId === me || targets.length >= 20) continue;
    const other = peek(nk, r.ownerId, t);
    if (!other || (myPact && other.pact?.id === myPact)) continue;
    targets.push(realTargetInfo(mine, me, other, r.ownerId, boardName(other, r.ownerId)));
  }
  targets.sort((a, b) => Number(b.inRange) - Number(a.inRange) || Math.abs(a.magmacore - magmaCoreLevel(mine)) - Math.abs(b.magmacore - magmaCoreLevel(mine)));
  return { targets: targets.slice(0, 12) };
}

export function handleScout(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse & { intel?: ScoutIntel; result: { ok: boolean; reason?: string } } {
  const me = requireUser(ctx);
  // `shatter`: the scout is under a Ghost Veil and has agreed to break it.
  const req = parse<{ target?: unknown; shatter?: unknown }>(payload);
  if (!isUserId(req.target) || req.target === me) throw new GameError('Pick a commander to scout');
  const target = req.target, shatter = req.shatter === true;
  const { state, out } = transact(nk, ctx, now, (s, tx) => {
    const def = peek(nk, target, tx.now);
    if (!def) return { ok: false, reason: 'Commander not found' };
    if (!realTargetInfo(s, me, def, target, '').inRange) return { ok: false, reason: 'Out of range' };
    return scoutReal(s, def, target, boardName(def, target), shatter);
  }, logger);
  return { state, serverNow: state.now, intel: (out as { intel?: ScoutIntel }).intel, result: { ok: out.ok, reason: out.ok ? undefined : out.reason } };
}

function parseSquad(v: unknown): Squad {
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o !== 'object') throw new GameError('Invalid troops');
  const sq = {} as Squad;
  for (const c of TROOP_CLASSES) {
    const n = o[c];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 1e7) throw new GameError('Invalid troops');
    sq[c] = n;
  }
  return sq;
}

export function handleRaid(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse & { result: { ok: boolean; reason?: string } } {
  const me = requireUser(ctx);
  const req = parse<{ target?: unknown; squad?: unknown; hero?: unknown; shatter?: unknown }>(payload);
  if (!isUserId(req.target) || req.target === me) throw new GameError('Pick a commander to raid');
  const target = req.target, squad = parseSquad(req.squad);
  const hero = typeof req.hero === 'string' && req.hero ? req.hero : null;
  const myG = myGroup(nk, me)?.group.id, theirG = myGroup(nk, target)?.group.id;
  const { state, out } = transact(nk, ctx, now, (s, tx) => {
    if (hero && (!Object.prototype.hasOwnProperty.call(s.heroes, hero) || !isRecruited(s.heroes[hero]))) return { ok: false, reason: 'Hero unavailable' };
    const def = tx.other(target);
    if (!def) return { ok: false, reason: 'Commander not found' };
    const chk = canRaidReal(s, def, squad, hero, !!myG && myG === theirG, req.shatter === true);
    if (!chk.ok) return chk;
    launchRealRaid(s, me, boardName(s, me), def, target, boardName(def, target), squad, hero, uid('raid'));
    logger?.info('raid launched %s -> %s', me, target);
    return { ok: true as const, from: boardName(s, me), tag: s.pact?.tag ?? '' };
  }, logger);
  // The defender hears it at once: a red alert in the game, and a high-priority phone push if they opted in.
  if (out.ok) notifyUser(nk, target, LIVE.RAID_INCOMING, 'raid_incoming', { from: out.from, tag: out.tag }, { cat: 'hostile', title: 'Incoming hostile fleet!', body: `${out.tag ? `[${out.tag}] ` : ''}${out.from} is sailing at your dome. Raise a Ghost Veil or reinforce.` }, logger);
  return { state, serverNow: state.now, result: out.ok ? { ok: true } : { ok: false, reason: out.reason } };
}

// ---------------------------------------------------------------- Pickets (core/picket.ts)
/** Station subs in a fellow member's dome. Both saves change in one atomic write. */
/** A side effect after a committed write (a notification, a push): it can never turn a done action into an error. */
function safely(logger: nkruntime.Logger | undefined, fn: () => void) { try { fn(); } catch (e) { logger?.warn('after-write step failed: %v', String(e)); } }
/** A refusal that still returns the caller's fresh save, so the screen shows the truth. */
function refuse(nk: nkruntime.Nakama, ctx: nkruntime.Context, now: () => number, reason: string) {
  const { state } = transact(nk, ctx, now, () => null);
  return { state, serverNow: state.now, result: { ok: false, reason } };
}
export function handlePicketSend(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse & { result: { ok: boolean; reason?: string; sent?: number; at?: number; name?: string } } {
  const me = requireUser(ctx);
  const req = parse<{ to?: unknown; squad?: unknown }>(payload);
  if (!isUserId(req.to) || req.to === me) throw new GameError('Pick a Covenant member');
  const to = req.to, squad = parseSquad(req.squad);
  const myG = myGroup(nk, me)?.group.id, theirG = myGroup(nk, to)?.group.id;
  if (!myG) return refuse(nk, ctx, now, 'Join a Covenant to reinforce members');
  if (myG !== theirG) return refuse(nk, ctx, now, 'That commander is no longer in your Covenant');
  const { state, out } = transact(nk, ctx, now, (s, tx) => {
    let def: GameState | null;
    // Anything unexpected while reading the host's save is reported plainly, and nothing is written.
    try { def = tx.other(to); } catch (e) { logger?.error('picket: host save %s unreadable: %v', to, e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e)); return { ok: false as const, reason: "Couldn't reach that commander's dome right now. Nothing was sent." }; }
    if (!def) return { ok: false as const, reason: 'That commander has not set up a dome yet' };
    const r = G.sendPicket(s, me, boardName(s, me), def, to, boardName(def, to), squad, true);
    return r.ok ? { ok: true as const, from: boardName(s, me), name: boardName(def, to), n: r.sent, at: r.at } : r;
  }, logger);
  if (out.ok) safely(logger, () => notifyUser(nk, to, LIVE.COV_EVENT, 'picket', { from: out.from, n: out.n, at: out.at }, { cat: 'events', title: 'Picket fleet on its way', body: `${out.from} is sending ${out.n.toLocaleString('en-US')} subs to your dome.` }, logger));
  return { state, serverNow: state.now, result: out.ok ? { ok: true, sent: out.n, at: out.at, name: out.name } : { ok: false, reason: out.reason } };
}
/** End a picket: the sender recalls it ({to}), or the host sends it home ({from}). Whatever is left returns to the sender. */
export function handlePicketEnd(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse & { result: { ok: boolean; reason?: string; returned?: number } } {
  const me = requireUser(ctx);
  const req = parse<{ to?: unknown; from?: unknown }>(payload);
  const to = isUserId(req.to) ? req.to : null, from = isUserId(req.from) ? req.from : null;
  if ((!to && !from) || to === me || from === me) throw new GameError('Pick a picket');
  const { state, out } = transact(nk, ctx, now, (s, tx) => {
    const other = tx.other((to ?? from)!);
    if (!other) {
      // The other commander is gone: drop the record on this side (a sender gets nothing back; the host keeps nothing).
      if (to) s.picketOut = (s.picketOut ?? []).filter((g) => g.to !== to); else s.picket = (s.picket ?? []).filter((g) => g.from !== from);
      return { ok: true as const, returned: 0 };
    }
    return to ? G.endPicket(s, me, other, to) : G.endPicket(other, from!, s, me);
  }, logger);
  if (out.ok && from) safely(logger, () => notifyUser(nk, from, LIVE.COV_EVENT, 'picket_home', { n: out.returned }, undefined, logger));
  return { state, serverNow: state.now, result: out.ok ? { ok: true, returned: out.returned } : { ok: false, reason: out.reason } };
}

// ---------------------------------------------------------------- Covenants

/**
 * A roster row. `tier` and `badges` only ever leave the server inside your own Covenant's roster (`mine`): a
 * Covenant Badge is visible to fellow members only, never to rivals (anti-targeting rule).
 */
export interface PactMember { online?: boolean; id: string; name: string; power: number; magmacore: number; role: 'leader' | 'officer' | 'member'; tier: O.TierLevel; badges: O.BadgeId[]; you: boolean; avatar?: string }
/** What anyone may see of a Covenant: its name, tag, size and flag. */
export interface PactSummary { id: string; name: string; tag: string; description: string; members: number; max: number; flag: number }
export interface PactsResponse { mine: (PactSummary & { roster: PactMember[]; order: CovOrder; warlord: boolean }) | null; open: PactSummary[]; state?: GameState }

// ---------------------------------------------------------------- The Covenant charter
// Tier titles, Warlord Badges, lock switches and flags (src/core/covorder.ts), one server-owned storage object per
// Covenant. Writes carry the version they read, so two Warlord taps at once cannot overwrite each other.
const ORDER = 'covorder';
function readOrder(nk: nkruntime.Nakama, groupId: string): { order: CovOrder; version: string | undefined } {
  const [o] = nk.storageRead([{ collection: ORDER, key: groupId, userId: SYSTEM_USER }]);
  return { order: O.normalizeOrder(o?.value), version: o?.version };
}
const readOrders = (nk: nkruntime.Nakama, ids: string[]): Record<string, CovOrder> => Object.fromEntries((ids.length ? nk.storageRead(ids.map((key) => ({ collection: ORDER, key, userId: SYSTEM_USER }))) : []).map((o) => [o.key, O.normalizeOrder(o.value)]));
/** Change a charter with a retry on a concurrent write. `edit` returns null to write, or a reason to refuse. */
function editOrder(nk: nkruntime.Nakama, groupId: string, edit: (o: CovOrder) => string | null): { order: CovOrder; reason: string | null } {
  for (let attempt = 0; ; attempt++) {
    const { order, version } = readOrder(nk, groupId);
    const reason = edit(order);
    if (reason) return { order, reason };
    try { nk.storageWrite([{ collection: ORDER, key: groupId, userId: SYSTEM_USER, value: order as unknown as Record<string, unknown>, version: version ?? '*', permissionRead: 0, permissionWrite: 0 }]); return { order, reason: null }; }
    catch (e) { if (attempt >= 3) throw e; }
  }
}
const summary = (g: nkruntime.Group, order?: CovOrder): PactSummary => ({ id: g.id, name: g.name, tag: String(g.metadata?.tag ?? ''), description: g.description ?? '', members: g.edgeCount, max: g.maxCount, flag: order?.flag ?? 1 });

export function roster(nk: nkruntime.Nakama, groupId: string, me: string, t: number, order: CovOrder | null = null): PactMember[] {
  const users = nk.groupUsersList(groupId, 100).groupUsers ?? [];
  return users.filter((u) => u.state <= 2).map((u) => {
    const s = peek(nk, u.user.userId, t);
    return {
      id: u.user.userId, name: s ? boardName(s, u.user.userId) : u.user.username, power: s ? Math.round(totalPower(s)) : 0, magmacore: s ? magmaCoreLevel(s) : 1,
      role: u.state === 0 ? 'leader' as const : u.state === 1 ? 'officer' as const : 'member' as const, you: u.user.userId === me, online: !!(u.user as { online?: boolean }).online || u.user.userId === me,
      tier: O.tierOfMember(order, u.user.userId, u.state === 0), badges: O.badgesOf(order, u.user.userId), ...(s && publicAvatar(s) ? { avatar: publicAvatar(s) } : {}),
    };
  }).sort((a, b) => b.tier - a.tier || b.power - a.power);
}

/**
 * Keep the save in step with the real group: the pact badge, the badges the Warlord gave this member, the lock
 * switches and titles (so server-run commands can enforce the locks), and the member's new share of team scores
 * and #1 finishes, which go onto the charter here. Returns the charter changes to write, if any.
 */
function syncBadge(s: GameState, g: { group: nkruntime.Group } | null, me: string, order: CovOrder | null): { team: Partial<Record<TeamKey, number>>; wins: string[] } | null {
  const want = g ? pactOf(g.group) : null;
  const joined = JSON.stringify(s.pact ?? null) !== JSON.stringify(want);
  if (joined) s.pact = want;
  if (!g || !order) { s.covBadges = []; s.covOrder = null; s.cvcWins = []; return null; }
  s.covBadges = O.badgesOf(order, me);
  s.covOrder = { ...order, tiers: {}, badges: {}, wins: [], team: {} };
  // Scores earned before joining stay with the old Covenant: a new member starts counting from here.
  if (joined) { s.covTeamSent = { ...(s.covTeam ?? {}) }; s.cvcWins = []; return null; }
  const team: Partial<Record<TeamKey, number>> = {};
  for (const [k, v] of Object.entries(s.covTeam ?? {}) as [TeamKey, number][]) { const d = v - (s.covTeamSent?.[k] ?? 0); if (d > 0) team[k] = d; }
  const wins = (s.cvcWins ?? []).filter((w) => !order.wins.includes(w));
  s.covTeamSent = { ...(s.covTeam ?? {}) }; s.cvcWins = [];
  return Object.keys(team).length || wins.length ? { team, wins } : null;
}

export function handlePacts(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number, logger?: nkruntime.Logger): PactsResponse {
  const me = requireUser(ctx);
  const g = myGroup(nk, me);
  let order = g ? readOrder(nk, g.group.id).order : null;
  let credit: ReturnType<typeof syncBadge> = null;
  const { state } = transact(nk, ctx, now, (s) => { credit = syncBadge(s, g, me, order); }, logger);
  if (g && credit) {
    const c = credit as NonNullable<ReturnType<typeof syncBadge>>;
    order = editOrder(nk, g.group.id, (o) => { for (const [k, n] of Object.entries(c.team) as [TeamKey, number][]) O.addTeam(o, k, n); for (const w of c.wins) O.creditWin(o, w); return null; }).order;
  }
  const groups = (nk.groupsList(undefined, undefined, true, undefined, 25).groups ?? []).filter((x) => x.edgeCount < x.maxCount && x.id !== g?.group.id);
  const flags = readOrders(nk, groups.map((x) => x.id));
  const open = groups.map((x) => summary(x, flags[x.id]));
  return { mine: g && order ? { ...summary(g.group, order), roster: roster(nk, g.group.id, me, now(), order), order, warlord: g.state === 0 } : null, open, state };
}

/** The Warlord's controls. Every op is re-checked here: only the Covenant's leader (Nakama superadmin) may run them. */
export function handlePactOrder(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): PactsResponse & { result: { ok: boolean; reason?: string } } {
  const me = requireUser(ctx);
  const req = parse<{ op?: unknown; text?: unknown; accord?: unknown; member?: unknown; tier?: unknown; badge?: unknown; on?: unknown; lock?: unknown; flag?: unknown; titles?: unknown; name?: unknown; tag?: unknown; perm?: unknown }>(payload);
  const done = (reason: string | null) => ({ ...handlePacts(ctx, nk, now, logger), result: reason ? { ok: false, reason } : { ok: true } });
  const g = myGroup(nk, me);
  if (!g) return done('Join a Covenant first');
  if (g.state !== 0) return done('Only the Warlord can do that');
  const gid = g.group.id;
  const members = new Set((nk.groupUsersList(gid, 100).groupUsers ?? []).filter((u) => u.state <= 2).map((u) => u.user.userId));
  const member = typeof req.member === 'string' && members.has(req.member) ? req.member : null;
  const r2s = (r: O.Res) => (r.ok ? null : r.reason);
  switch (req.op) {
    case 'titles': return done(editOrder(nk, gid, (o) => r2s(O.setTitles(o, Array.isArray(req.titles) ? (req.titles as unknown[]).slice(0, 5).map((p) => (Array.isArray(p) ? [String(p[0] ?? '').slice(0, 40), String(p[1] ?? '').slice(0, 40)] : ['', ''])) as [string, string][] : []))).reason);
    case 'accord': {
      const out = editOrder(nk, gid, (o) => r2s(O.setAccordReal(o, String((g.group.metadata as { tag?: string } | undefined)?.tag ?? ''), req.tag, req.accord)));
      if (!out.reason) for (const id of members) {
        // Every member's mirrored charter carries the Accords at once, so the server enforces them on raids now.
        try { transact(nk, { ...ctx, userId: id, username: '' }, now, (s) => { if (s.covOrder) s.covOrder = { ...s.covOrder, accords: out.order.accords }; }, logger); }
        catch (e) { logger?.warn('accord copy skipped user=%s: %s', id, String(e)); }
      }
      return done(out.reason);
    }
    case 'notice': {
      const out = editOrder(nk, gid, (o) => r2s(O.setNotice(o, typeof req.text === 'string' ? req.text.slice(0, 400) : '', now())));
      if (!out.reason && out.order.notice) notifyCovenant(nk, gid, me, LIVE.COV_EVENT, 'notice', { kind: 'notice', text: `📌 Warlord: ${out.order.notice.text}` }, { cat: 'events', title: 'Covenant announcement', body: out.order.notice.text }, logger);
      return done(out.reason);
    }
    case 'perm': {
      const out = editOrder(nk, gid, (o) => r2s(O.setPerm(o, req.perm, req.tier)));
      // Members' mirrored charters carry the permissions at once, so the server and their apps agree now.
      if (!out.reason) for (const id of members) {
        try { transact(nk, { ...ctx, userId: id, username: '' }, now, (s) => { if (s.covOrder) s.covOrder = { ...s.covOrder, perms: out.order.perms }; }, logger); }
        catch (e) { logger?.warn('perm copy skipped user=%s: %s', id, String(e)); }
      }
      return done(out.reason);
    }
    case 'lock': return done(editOrder(nk, gid, (o) => r2s(O.setLock(o, req.lock as O.LockId, req.on === true))).reason);
    case 'flag': return done(editOrder(nk, gid, (o) => r2s(O.equipFlag(o, Number(req.flag)))).reason);
    case 'pick': return done(editOrder(nk, gid, (o) => r2s(O.pickFlag(o, Number(req.flag)))).reason);
    case 'tier': {
      if (!member || member === me) return done('Pick a member');
      return done(editOrder(nk, gid, (o) => r2s(O.setTier(o, member, Number(req.tier)))).reason);
    }
    case 'badge': {
      if (!member) return done('Pick a member');
      const before = readOrder(nk, gid).order.badges;
      const out = editOrder(nk, gid, (o) => r2s(O.setBadge(o, member, req.badge as O.BadgeId, req.on === true)));
      if (!out.reason) {
        // Copy the change onto every member whose badges moved, so their boosts apply on the server at once.
        for (const id of members) {
          if (JSON.stringify(before[id] ?? []) === JSON.stringify(out.order.badges[id] ?? [])) continue;
          try { transact(nk, { ...ctx, userId: id, username: '' }, now, (s) => { s.covBadges = O.badgesOf(out.order, id); }, logger); }
          catch (e) { logger?.warn('badge copy skipped user=%s: %s', id, String(e)); }
        }
      }
      return done(out.reason);
    }
    case 'remove': {
      if (!member || member === me) return done('Pick a member');
      const why = O.lockCheck(readOrder(nk, gid).order, 'members'); if (why) return done(why);
      nk.groupUsersKick(gid, [member]);
      editOrder(nk, gid, (o) => { O.forget(o, member); return null; });
      try { transact(nk, { ...ctx, userId: member, username: '' }, now, (s) => { s.pact = null; s.covBadges = []; s.covOrder = null; }, logger); } catch (e) { logger?.warn('removed member save skipped %s: %s', member, String(e)); }
      logger?.info('pact remove %s by %s', member, me);
      return done(null);
    }
    case 'rename': {
      const why = O.lockCheck(readOrder(nk, gid).order, 'rename'); if (why) return done(why);
      const name = validName(req.name, 3, 24);
      if (!name.ok) return done(`Name: ${name.reason}`);
      const tag = validName(typeof req.tag === 'string' ? req.tag.toUpperCase() : req.tag, 2, 4, /^[A-Z0-9]+$/);
      if (!tag.ok) return done('Tag: use 2–4 letters or numbers');
      const taken = (nk.groupsList(name.value, undefined, undefined, undefined, 1).groups ?? []).find((x) => x.name === name.value && x.id !== gid);
      if (taken) return done('That Covenant name is taken');
      nk.groupUpdate(gid, me, name.value, null, null, null, null, null, { ...g.group.metadata, tag: tag.value }, null);
      return done(null);
    }
    case 'disband': {
      const why = O.lockCheck(readOrder(nk, gid).order, 'disband'); if (why) return done(why);
      for (const id of members) if (id !== me) { try { transact(nk, { ...ctx, userId: id, username: '' }, now, (s) => { s.pact = null; s.covBadges = []; s.covOrder = null; }, logger); } catch { /* their next sync clears it */ } }
      nk.groupDelete(gid);
      logger?.info('pact disband %s by %s', gid, me);
      return done(null);
    }
  }
  return done('Unknown request');
}

export function handlePactCreate(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): PactsResponse & { result: { ok: boolean; reason?: string } } {
  const me = requireUser(ctx);
  const req = parse<{ name?: unknown; tag?: unknown; description?: unknown }>(payload);
  const name = validName(req.name, 3, 24);
  if (!name.ok) return { ...handlePacts(ctx, nk, now, logger), result: { ok: false, reason: `Name: ${name.reason}` } };
  const tag = validName(typeof req.tag === 'string' ? req.tag.toUpperCase() : req.tag, 2, 4, /^[A-Z0-9]+$/);
  if (!tag.ok) return { ...handlePacts(ctx, nk, now, logger), result: { ok: false, reason: 'Tag: use 2–4 letters or numbers' } };
  const desc = cleanChat(req.description) ?? '';
  if (myGroup(nk, me)) return { ...handlePacts(ctx, nk, now, logger), result: { ok: false, reason: 'Leave your current Covenant first' } };
  let failure: string | null = null;
  transact(nk, ctx, now, (s) => {
    failure = null;
    if (s.crystals < PACT_COST_CRYSTALS) { failure = `Founding a covenant costs ${PACT_COST_CRYSTALS} Crystals`; return; }
    let g: nkruntime.Group;
    const existing = (nk.groupsList(name.value, undefined, undefined, undefined, 1).groups ?? []).find((x) => x.name === name.value);
    if (existing && existing.creatorId === me) g = existing; // retry after a save conflict
    else if (existing) { failure = 'That Covenant name is taken'; return; }
    else {
      try { g = nk.groupCreate(me, name.value, me, 'en', desc, '', true, { tag: tag.value }, PACT_MAX_MEMBERS); }
      catch { failure = 'That Covenant name is taken'; return; }
    }
    s.crystals -= PACT_COST_CRYSTALS;
    s.pact = pactOf(g);
  }, logger);
  return { ...handlePacts(ctx, nk, now, logger), result: failure ? { ok: false, reason: failure } : { ok: true } };
}

export function handlePactJoin(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): PactsResponse & { result: { ok: boolean; reason?: string } } {
  const me = requireUser(ctx);
  const req = parse<{ id?: unknown }>(payload);
  if (!isUserId(req.id)) throw new GameError('Pick a Covenant');
  if (myGroup(nk, me)) return { ...handlePacts(ctx, nk, now, logger), result: { ok: false, reason: 'Leave your current Covenant first' } };
  const [g] = nk.groupsGetId([req.id]);
  if (!g) throw new GameError('Covenant not found', NOT_FOUND);
  if (!g.open) return { ...handlePacts(ctx, nk, now, logger), result: { ok: false, reason: 'That Covenant is invite-only' } };
  const closed = O.lockCheck(readOrder(nk, g.id).order, 'recruit');
  if (closed) return { ...handlePacts(ctx, nk, now, logger), result: { ok: false, reason: closed } };
  if (g.edgeCount >= g.maxCount) return { ...handlePacts(ctx, nk, now, logger), result: { ok: false, reason: 'That Covenant is full' } };
  nk.groupUserJoin(g.id, me, ctx.username);
  logger?.info('pact join %s -> %s', me, g.id);
  return { ...handlePacts(ctx, nk, now, logger), result: { ok: true } };
}

export function handlePactLeave(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number, logger?: nkruntime.Logger, payload = ''): PactsResponse & { result: { ok: boolean; reason?: string } } {
  const me = requireUser(ctx);
  const g = myGroup(nk, me);
  // The Warlord of a Covenant with other members names who leads next: no Covenant is left to chance.
  const req = parse<{ heir?: unknown }>(payload);
  if (g && g.state === 0) {
    const others = (nk.groupUsersList(g.group.id, 100).groupUsers ?? []).filter((u) => u.state <= 2 && u.user.userId !== me);
    if (others.length && !others.some((u) => u.state === 0)) {
      const heir = others.find((u) => u.user.userId === req.heir);
      if (!heir) return { ...handlePacts(ctx, nk, now, logger), result: { ok: false, reason: 'Choose who leads the Covenant after you' } };
      for (let i = heir.state; i > 0; i--) nk.groupUsersPromote(g.group.id, [heir.user.userId]);
    }
  }
  // The last member out closes the Covenant: the Warlord's disband lock forbids that.
  if (g && (nk.groupUsersList(g.group.id, 100).groupUsers ?? []).filter((u) => u.state <= 2).length <= 1) {
    const why = O.lockCheck(readOrder(nk, g.group.id).order, 'disband');
    if (why) return { ...handlePacts(ctx, nk, now, logger), result: { ok: false, reason: why } };
  }
  if (!leaveCovenant(nk, me, ctx.username)) return { ...handlePacts(ctx, nk, now, logger), result: { ok: false, reason: 'You are not in a Covenant' } };
  if (g) { try { editOrder(nk, g.group.id, (o) => { O.forget(o, me); return null; }); } catch { /* closed */ } }
  return { ...handlePacts(ctx, nk, now, logger), result: { ok: true } };
}

/** Take a player out of their Covenant: false when they were in none. The last member out closes it. */
function leaveCovenant(nk: nkruntime.Nakama, me: string, username: string): boolean {
  const g = myGroup(nk, me);
  if (!g) return false;
  const members = (nk.groupUsersList(g.group.id, 100).groupUsers ?? []).filter((u) => u.state <= 2);
  const others = members.filter((u) => u.user.userId !== me);
  if (!others.length) nk.groupDelete(g.group.id);
  else {
    // Hand leadership to the highest-ranked remaining member so the pact is never leaderless.
    if (g.state === 0 && !others.some((u) => u.state === 0)) {
      const heir = [...others].sort((a, b) => a.state - b.state)[0];
      for (let i = heir.state; i > 0; i--) nk.groupUsersPromote(g.group.id, [heir.user.userId]);
    }
    nk.groupUserLeave(g.group.id, me, username);
  }
  return true;
}

// ---------------------------------------------------------------- Account deletion

/** The word the player types to confirm. Apple and Google both require in-app account deletion. */
export const DELETE_CONFIRM = 'DELETE';

/**
 * Delete the caller's account for good: Covenant (leadership handed on), dome on the Trench Map, leaderboard rows,
 * then the Nakama account itself with its save and every other object it owns. Purchase records stay in Nakama's
 * own purchase table, which the law and the stores' refund handling need.
 */
export function handleDeleteAccount(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, logger?: nkruntime.Logger): { ok: true } {
  const me = requireUser(ctx);
  if (parse<{ confirm?: unknown }>(payload).confirm !== DELETE_CONFIRM) throw new GameError(`Type ${DELETE_CONFIRM} to confirm`);
  leaveCovenant(nk, me, ctx.username);
  for (let attempt = 0; attempt < 4; attempt++) {
    const reg = readRegistry(nk);
    if (!reg.domes[me]) break;
    delete reg.domes[me];
    try { nk.storageWrite([registryWrite(reg)]); break; } catch (e) { if (attempt === 3) throw e; }
  }
  const today = Math.floor(Date.now() / 86_400_000);
  for (const b of [...BOARDS, 'crucible', 'freighters', ...Object.keys(RETIRED_BOARDS), dayBoard(today), cycleBoard(Math.floor(today / 5))]) { try { nk.leaderboardRecordDelete(b, me); } catch { /* no row on this board */ } }
  nk.accountDeleteId(me, false);
  logger?.info('account deleted user=%s', me);
  return { ok: true };
}

// ---------------------------------------------------------------- Chat

/** `peer`: in Private chat, the other commander of the thread (their id and name). */
export interface ChatMessage { id: string; senderId: string; name: string; text: string; at: number; you: boolean; tag: string; peer?: { id: string; name: string }; avatar?: string; /** A celebratory system line (pack claimed, animated skin, top rank). */ cheer?: boolean }

// Private chat: each commander keeps their last 40 private messages (sent and received) in a server-only object.
const DM_KEEP = 40;
interface DmLog { list: ChatMessage[] }
function readDms(nk: nkruntime.Nakama, userId: string): ChatMessage[] {
  const [o] = nk.storageRead([{ collection: 'chat', key: 'dm', userId }]);
  return ((o?.value as unknown as DmLog | undefined)?.list ?? []).filter((m) => m && typeof m.text === 'string');
}
function pushDm(nk: nkruntime.Nakama, userId: string, m: ChatMessage) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const [o] = nk.storageRead([{ collection: 'chat', key: 'dm', userId }]);
    const list = [...(((o?.value as unknown as DmLog | undefined)?.list) ?? []), m].slice(-DM_KEEP);
    try { nk.storageWrite([{ collection: 'chat', key: 'dm', userId, value: { list } as unknown as Record<string, unknown>, version: o?.version ?? '*', permissionRead: 0, permissionWrite: 0 }]); return; } catch { /* retry on a concurrent write */ }
  }
}
function privateList(nk: nkruntime.Nakama, me: string, blocked: Set<string>): ChatMessage[] {
  return readDms(nk, me).filter((m) => !blocked.has(m.senderId)).map((m) => ({ ...m, you: m.senderId === me }));
}

function channelFor(nk: nkruntime.Nakama, me: string, channel: unknown): string {
  // Nakama requires a valid sender id even for shared channels; it does not change the room/group channel id.
  if (channel === 'world') return nk.channelIdBuild(me, 'world', ROOM);
  if (channel === 'pact' || channel === RETIRED_PACT_CHANNEL) {
    const g = myGroup(nk, me);
    if (!g) throw new GameError('Join a Covenant to use Covenant chat', PERMISSION);
    return nk.channelIdBuild(me, g.group.id, GROUP);
  }
  throw new GameError('Unknown channel');
}

export function handleChatList(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number): { messages: ChatMessage[] } {
  const me = requireUser(ctx);
  const req = parse<{ channel?: unknown }>(payload);
  const blocked = new Set(peek(nk, me, now())?.blocked ?? []);
  if (req.channel === 'private') return { messages: privateList(nk, me, blocked) };
  const id = channelFor(nk, me, req.channel);
  const list = nk.channelMessagesList(id, 50, false).messages ?? [];
  const messages = list.filter((m) => m.senderId && !blocked.has(m.senderId)).map((m) => {
    let c: { text?: string; name?: string; tag?: string; ava?: string; cheer?: boolean } = {};
    try { c = JSON.parse(m.content ?? '{}'); } catch { /* ignore */ }
    const at = Number(m.createTime ?? 0);
    // Chat lines carry the sender's portrait key only (an approved photo shows on rosters and profiles).
    return { id: m.messageId ?? '', senderId: m.senderId!, name: String(c.name ?? m.username ?? 'Commander'), tag: String(c.tag ?? ''), text: String(c.text ?? ''), at: at < 1e12 ? at * 1000 : at, you: m.senderId === me, ...(isPortraitKey(c.ava) ? { avatar: c.ava } : {}), ...(c.cheer === true ? { cheer: true } : {}) };
  });
  return { messages: messages.reverse() };
}

interface ChatMeta { times: number[]; mutedUntil?: number }

/** The bottom mini-chat bar: the latest lines of Universe, Covenant and Private chat in one call. */
export function handleChatPeek(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number): { world: ChatMessage[]; pact: ChatMessage[]; private: ChatMessage[] } {
  const me = requireUser(ctx);
  const last = (ch: string) => handleChatList(ctx, nk, JSON.stringify({ channel: ch }), now).messages.slice(-20);
  return { world: last('world'), pact: myGroup(nk, me) ? last('pact') : [], private: last('private') };
}

export function handleChatSend(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number): { messages: ChatMessage[] } {
  const me = requireUser(ctx), t = now();
  const req = parse<{ channel?: unknown; text?: unknown; to?: unknown }>(payload);
  const text = cleanChat(req.text);
  if (!text) throw new GameError('Type a message');
  const priv = req.channel === 'private';
  if (priv && (!isUserId(req.to) || req.to === me)) throw new GameError('Pick a commander to message');
  const id = priv ? '' : channelFor(nk, me, req.channel);
  // Rate limit (3 per 10 s, 15 per minute) and admin mutes, kept in a server-only storage object.
  const [metaObj] = nk.storageRead([{ collection: 'chat', key: 'meta', userId: me }]);
  const meta = (metaObj?.value ?? { times: [] }) as unknown as ChatMeta;
  const [mute] = nk.storageRead([{ collection: 'moderation', key: me, userId: SYSTEM_USER }]);
  const mutedUntil = Number((mute?.value as { mutedUntil?: number } | undefined)?.mutedUntil ?? 0);
  if (mutedUntil > t) throw new GameError('You are muted in chat for now', PERMISSION);
  const times = (meta.times ?? []).filter((x) => x > t - 60_000);
  if (times.filter((x) => x > t - 10_000).length >= 3 || times.length >= 15) throw new GameError('Slow down — too many messages', RESOURCE_EXHAUSTED);
  times.push(t);
  nk.storageWrite([{ collection: 'chat', key: 'meta', userId: me, value: { times } as unknown as Record<string, unknown>, permissionRead: 0, permissionWrite: 0 }]);
  const s = peek(nk, me, t);
  if (priv) {
    const to = req.to as string, them = peek(nk, to, t);
    if (!them) throw new GameError('Commander not found', NOT_FOUND);
    const msg: ChatMessage = { id: uid('dm'), senderId: me, name: s ? boardName(s, me) : ctx.username, tag: s?.pact?.tag ?? '', text, at: t, you: false, peer: { id: to, name: boardName(them, to) } };
    pushDm(nk, me, msg);
    // A commander who blocked you never receives your private messages.
    if (!(them.blocked ?? []).includes(me)) pushDm(nk, to, { ...msg, peer: { id: me, name: msg.name } });
    return handleChatList(ctx, nk, JSON.stringify({ channel: 'private' }), now);
  }
  const ava = s ? publicAvatar(s) : undefined;
  nk.channelMessageSend(id, { text, name: s ? boardName(s, me) : ctx.username, tag: s?.pact?.tag ?? '', ...(isPortraitKey(ava) ? { ava } : {}) }, me, ctx.username, true);
  // Covenant chat is live: members' games fetch the new line at once.
  if (req.channel === 'pact') { const g = myGroup(nk, me); if (g) notifyCovenant(nk, g.group.id, me, LIVE.COV_CHAT, 'cov_chat', { name: s ? boardName(s, me) : ctx.username }); }
  return handleChatList(ctx, nk, JSON.stringify({ channel: req.channel }), now);
}

export function handleChatReport(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number): { ok: true } {
  const me = requireUser(ctx), t = now();
  const req = parse<{ messageId?: unknown; senderId?: unknown; text?: unknown; channel?: unknown }>(payload);
  if (!isUserId(req.senderId) || typeof req.messageId !== 'string') throw new GameError('Nothing to report');
  nk.storageWrite([{
    collection: 'reports', key: `${t}-${req.messageId.slice(0, 40)}`, userId: SYSTEM_USER, permissionRead: 0, permissionWrite: 0,
    value: { reporter: me, offender: req.senderId, messageId: req.messageId, channel: String(req.channel ?? ''), text: String(req.text ?? '').slice(0, 300), at: t },
  }]);
  return { ok: true };
}

// ---------------------------------------------------------------- Testing helpers (ALLOW_DEV_RESET=true only)

/** Shortcuts for automated tests and local play-testing: drop the Newcomer Ghost Veil (`endPeace`), add troops, make your raids arrive now. */
export function handleDev(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse {
  if ((ctx.env ?? {}).ALLOW_DEV_RESET !== 'true') throw new GameError('Testing helpers are disabled on this server', PERMISSION);
  const me = requireUser(ctx);
  // Enforcer endpoint: honoured only for the accounts the server lists as owners, never for a regular player.
  if (!devHelperAllowed(ctx)) throw new GameError('Owner only', PERMISSION);
  const req = parse<{ endPeace?: boolean; troops?: number; arriveNow?: boolean; crystals?: number; resources?: number }>(payload);
  const { state } = transact(nk, ctx, now, (s, tx) => {
    if (req.endPeace) { s.pvp.veilUntil = Math.min(s.pvp.veilUntil, s.now); s.pvp.veilKind = null; s.pvp.veilCooldownUntil = 0; }
    if (typeof req.troops === 'number' && req.troops > 0 && req.troops <= 5000) for (const c of TROOP_CLASSES) s.troops[c] += Math.floor(req.troops);
    if (typeof req.resources === 'number' && req.resources > 0 && req.resources <= 1e6) for (const r of ['obsidian', 'ventgas', 'rations', 'orichalcum'] as const) s.resources[r] += Math.floor(req.resources);
    if (typeof req.crystals === 'number' && req.crystals > 0 && req.crystals <= 100000) s.crystals += Math.floor(req.crystals);
    if (req.arriveNow) for (const m of s.marches) {
      if (m.target.type !== 'realplayer' || m.resolved) continue;
      const travel = m.arriveAt - m.departAt;
      m.arriveAt = s.now - 1; m.returnAt = s.now - 1 + travel;
      const inc = tx.other(m.target.id)?.pvp.realIncoming?.find((r) => r.raidId === m.raidId);
      if (inc) inc.arriveAt = m.arriveAt;
    }
    void me;
  }, logger);
  return { state, serverNow: state.now };
}

// ---------------------------------------------------------------- Covenant Supply Beacon
/**
 * After a delivered purchase: a $4.99+ pack drops a Covenant Gift Chest for every other member (the buyer's own chest
 * is dropped by the purchase itself, src/monetization/store.ts), with one celebratory line in the Covenant chat;
 * a pack that holds an animated dome skin is announced too.
 */
function packGiftsAndCheers(ctx: nkruntime.Context, nk: nkruntime.Nakama, state: GameState, ref: string, now: () => number, logger?: nkruntime.Logger) {
  const me = ctx.userId, g = myGroup(nk, me);
  if (!g) return;
  const last = [...state.purchases].sort((a, b) => b.at - a.at)[0];
  const usd = last?.usd ?? 0, sku = SKU_BY_ID[ref], pack = sku?.name ?? state.offers.find((o) => o.id === ref)?.title ?? 'Abyssal Pack';
  const from = boardName(state, me), tag = state.pact?.tag ?? '';
  if (usd >= PACK_GIFT_MIN_USD) {
    let n = 0;
    for (const u of nk.groupUsersList(g.group.id, 100).groupUsers ?? []) {
      if (u.state > 2 || u.user.userId === me) continue;
      try { transact(nk, { ...ctx, userId: u.user.userId, username: u.user.username }, now, (s) => receivePackGift(s, from, pack, usd), logger); n++; }
      catch (e) { logger?.warn('pack gift skipped user=%s: %s', u.user.userId, String(e)); }
    }
    covenantCheer(nk, me, ctx.username, g.group.id, from, tag, `🎁 Commander ${from} claimed ${/^[aeiou]/i.test(pack) ? 'an' : 'a'} ${pack}! ${n ? `${n} Covenant Gift Chest${n === 1 ? '' : 's'} dropped: open them in Covenant → Gifts.` : ''}`.trim(), logger);
    if (n) notifyCovenant(nk, g.group.id, me, LIVE.COV_EVENT, 'packgift', { text: `${from} sent the Covenant a Gift Chest` }, undefined, logger);
  }
  for (const gr of sku?.grants ?? []) if (gr.type === 'skin' && SKIN_BY_ID[gr.skinId]?.art) covenantCheer(nk, me, ctx.username, g.group.id, from, tag, `✨ Commander ${from} unlocked the animated ${SKIN_BY_ID[gr.skinId].name} Dome!`, logger);
}
/**
 * A purchase, plus the Covenant Supply Beacon: when a member claims a Surge Supply pack, every other member of
 * their Covenant gets a free Covenant Supply Crate and the Covenant channel carries a line about it. A member
 * whose save cannot be written right now is skipped; the buyer's purchase never depends on the crates.
 */
export function handlePurchaseWithBeacon(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse & { crates?: number } {
  const out = handlePurchase(ctx, nk, payload, now, logger);
  // handlePurchase already checked the size and shape: a store receipt is far larger than this file's 8 KB limit.
  const ref = String((JSON.parse(payload) as { ref?: unknown }).ref ?? '').replace(/^sku:/, '');
  if (out.purchase?.ok && ctx.userId) packGiftsAndCheers(ctx, nk, out.state, ref, now, logger);
  if (!out.purchase?.ok || !SURGE_PACKS.includes(ref) || !ctx.userId) return out;
  const me = ctx.userId, g = myGroup(nk, me);
  if (!g) return out;
  const from = boardName(out.state, me), pack = SKU_BY_ID[ref]?.name ?? 'Surge Supply';
  let crates = 0;
  for (const u of nk.groupUsersList(g.group.id, 100).groupUsers ?? []) {
    if (u.state > 2 || u.user.userId === me) continue;
    try { transact(nk, { ...ctx, userId: u.user.userId, username: u.user.username }, now, (s) => receiveCrate(s, from, pack), logger); crates++; }
    catch (e) { logger?.warn('supply crate skipped user=%s: %s', u.user.userId, String(e)); }
  }
  try {
    const text = `Covenant Supply Beacon! ${from} claimed a ${pack}: every member received a Supply Crate (+${COVENANT_CRATE.ventgas} Gas, +${COVENANT_CRATE.rations} Kelp, +${COVENANT_CRATE.charge} Searchlight Charge).`;
    nk.channelMessageSend(nk.channelIdBuild(me, g.group.id, GROUP), { text, name: from, tag: out.state.pact?.tag ?? '' }, me, ctx.username, true);
  } catch (e) { logger?.warn('supply beacon chat line failed: %s', String(e)); }
  return { ...out, crates };
}
