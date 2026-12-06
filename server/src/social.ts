/**
 * Multiplayer features: raids on real players, alliances (Nakama groups) and chat (Nakama channels).
 * Every handler re-checks permissions on the server; nothing the client says about other players is trusted.
 */
import { TROOP_CLASSES, type Squad } from '../../src/data/troops';
import { cleanChat, validName } from '../../src/core/moderation';
import { canRaidReal, launchRealRaid, realTargetInfo, scoutReal, type RealTargetInfo, type ScoutIntel } from '../../src/core/realpvp';
import { uid, type GameState } from '../../src/core/state';
import { isRecruited } from '../../src/core/heroes';
import { BOARDS, GameError, boardName, handlePurchase, loadState, transact, type SyncResponse } from './game';
import { readRegistry, registryWrite } from './sectors';
import { COVENANT_CRATE, SURGE_PACKS, receiveCrate } from '../../src/core/storm';
import { SKU_BY_ID } from '../../src/monetization/catalog';
import { obeliskLevel } from '../../src/core/economy';
import { totalPower } from '../../src/core/actions';

export const ALLIANCE_COST_GEMS = 500;
export const ALLIANCE_MAX_MEMBERS = 30;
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

function myGroup(nk: nkruntime.Nakama, userId: string): { group: nkruntime.Group; state: number } | null {
  const list = nk.userGroupsList(userId, 10).userGroups ?? [];
  return list.find((g) => g.state <= 2) ?? null; // 0 superadmin, 1 admin, 2 member (3 = join request)
}
const allianceOf = (g: nkruntime.Group) => ({ id: g.id, name: g.name, tag: String(g.metadata?.tag ?? '').slice(0, 4) });

// ---------------------------------------------------------------- Raids

export function handleTargets(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number): { targets: RealTargetInfo[] } {
  const me = requireUser(ctx), t = now();
  const mine = peek(nk, me, t);
  if (!mine) return { targets: [] };
  let records: nkruntime.LeaderboardRecord[] = [];
  try { records = nk.leaderboardRecordsHaystack('power', me, 40).records ?? []; } catch { /* not ranked yet */ }
  if (!records.length) records = nk.leaderboardRecordsList('power', null, 40).records ?? [];
  const myAlliance = mine.alliance?.id;
  const targets: RealTargetInfo[] = [];
  for (const r of records) {
    if (r.ownerId === me || targets.length >= 20) continue;
    const other = peek(nk, r.ownerId, t);
    if (!other || (myAlliance && other.alliance?.id === myAlliance)) continue;
    targets.push(realTargetInfo(mine, me, other, r.ownerId, boardName(other, r.ownerId)));
  }
  targets.sort((a, b) => Number(b.inRange) - Number(a.inRange) || Math.abs(a.obelisk - obeliskLevel(mine)) - Math.abs(b.obelisk - obeliskLevel(mine)));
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
    return { ok: true as const };
  }, logger);
  return { state, serverNow: state.now, result: out.ok ? { ok: true } : { ok: false, reason: out.reason } };
}

// ---------------------------------------------------------------- Alliances

export interface AllianceMember { id: string; name: string; power: number; obelisk: number; role: 'leader' | 'officer' | 'member'; you: boolean }
export interface AllianceSummary { id: string; name: string; tag: string; description: string; members: number; max: number }
export interface AlliancesResponse { mine: (AllianceSummary & { roster: AllianceMember[] }) | null; open: AllianceSummary[]; state?: GameState }

const summary = (g: nkruntime.Group): AllianceSummary => ({ id: g.id, name: g.name, tag: String(g.metadata?.tag ?? ''), description: g.description ?? '', members: g.edgeCount, max: g.maxCount });

function roster(nk: nkruntime.Nakama, groupId: string, me: string, t: number): AllianceMember[] {
  const users = nk.groupUsersList(groupId, 100).groupUsers ?? [];
  return users.filter((u) => u.state <= 2).map((u) => {
    const s = peek(nk, u.user.userId, t);
    return {
      id: u.user.userId, name: s ? boardName(s, u.user.userId) : u.user.username, power: s ? Math.round(totalPower(s)) : 0, obelisk: s ? obeliskLevel(s) : 1,
      role: u.state === 0 ? 'leader' as const : u.state === 1 ? 'officer' as const : 'member' as const, you: u.user.userId === me,
    };
  }).sort((a, b) => b.power - a.power);
}

/** Keep the save's alliance badge in step with the real group membership. */
function syncBadge(s: GameState, g: { group: nkruntime.Group } | null) {
  const want = g ? allianceOf(g.group) : null;
  if (JSON.stringify(s.alliance ?? null) !== JSON.stringify(want)) s.alliance = want;
}

export function handleAlliances(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number, logger?: nkruntime.Logger): AlliancesResponse {
  const me = requireUser(ctx);
  const g = myGroup(nk, me);
  const { state } = transact(nk, ctx, now, (s) => syncBadge(s, g), logger);
  const open = (nk.groupsList(undefined, undefined, true, undefined, 25).groups ?? []).filter((x) => x.edgeCount < x.maxCount && x.id !== g?.group.id).map(summary);
  return { mine: g ? { ...summary(g.group), roster: roster(nk, g.group.id, me, now()) } : null, open, state };
}

export function handleAllianceCreate(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): AlliancesResponse & { result: { ok: boolean; reason?: string } } {
  const me = requireUser(ctx);
  const req = parse<{ name?: unknown; tag?: unknown; description?: unknown }>(payload);
  const name = validName(req.name, 3, 24);
  if (!name.ok) return { ...handleAlliances(ctx, nk, now, logger), result: { ok: false, reason: `Name: ${name.reason}` } };
  const tag = validName(typeof req.tag === 'string' ? req.tag.toUpperCase() : req.tag, 2, 4, /^[A-Z0-9]+$/);
  if (!tag.ok) return { ...handleAlliances(ctx, nk, now, logger), result: { ok: false, reason: 'Tag: use 2–4 letters or numbers' } };
  const desc = cleanChat(req.description) ?? '';
  if (myGroup(nk, me)) return { ...handleAlliances(ctx, nk, now, logger), result: { ok: false, reason: 'Leave your current Covenant first' } };
  let failure: string | null = null;
  transact(nk, ctx, now, (s) => {
    failure = null;
    if (s.gems < ALLIANCE_COST_GEMS) { failure = `Founding a covenant costs ${ALLIANCE_COST_GEMS} Crystals`; return; }
    let g: nkruntime.Group;
    const existing = (nk.groupsList(name.value, undefined, undefined, undefined, 1).groups ?? []).find((x) => x.name === name.value);
    if (existing && existing.creatorId === me) g = existing; // retry after a save conflict
    else if (existing) { failure = 'That Covenant name is taken'; return; }
    else {
      try { g = nk.groupCreate(me, name.value, me, 'en', desc, '', true, { tag: tag.value }, ALLIANCE_MAX_MEMBERS); }
      catch { failure = 'That Covenant name is taken'; return; }
    }
    s.gems -= ALLIANCE_COST_GEMS;
    s.alliance = allianceOf(g);
  }, logger);
  return { ...handleAlliances(ctx, nk, now, logger), result: failure ? { ok: false, reason: failure } : { ok: true } };
}

export function handleAllianceJoin(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): AlliancesResponse & { result: { ok: boolean; reason?: string } } {
  const me = requireUser(ctx);
  const req = parse<{ id?: unknown }>(payload);
  if (!isUserId(req.id)) throw new GameError('Pick a Covenant');
  if (myGroup(nk, me)) return { ...handleAlliances(ctx, nk, now, logger), result: { ok: false, reason: 'Leave your current Covenant first' } };
  const [g] = nk.groupsGetId([req.id]);
  if (!g) throw new GameError('Covenant not found', NOT_FOUND);
  if (!g.open) return { ...handleAlliances(ctx, nk, now, logger), result: { ok: false, reason: 'That Covenant is invite-only' } };
  if (g.edgeCount >= g.maxCount) return { ...handleAlliances(ctx, nk, now, logger), result: { ok: false, reason: 'That Covenant is full' } };
  nk.groupUserJoin(g.id, me, ctx.username);
  logger?.info('alliance join %s -> %s', me, g.id);
  return { ...handleAlliances(ctx, nk, now, logger), result: { ok: true } };
}

export function handleAllianceLeave(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number, logger?: nkruntime.Logger): AlliancesResponse & { result: { ok: boolean; reason?: string } } {
  const me = requireUser(ctx);
  if (!leaveCovenant(nk, me, ctx.username)) return { ...handleAlliances(ctx, nk, now, logger), result: { ok: false, reason: 'You are not in a Covenant' } };
  return { ...handleAlliances(ctx, nk, now, logger), result: { ok: true } };
}

/** Take a player out of their Covenant: false when they were in none. The last member out closes it. */
function leaveCovenant(nk: nkruntime.Nakama, me: string, username: string): boolean {
  const g = myGroup(nk, me);
  if (!g) return false;
  const members = (nk.groupUsersList(g.group.id, 100).groupUsers ?? []).filter((u) => u.state <= 2);
  const others = members.filter((u) => u.user.userId !== me);
  if (!others.length) nk.groupDelete(g.group.id);
  else {
    // Hand leadership to the highest-ranked remaining member so the alliance is never leaderless.
    if (g.state === 0 && !others.some((u) => u.state === 0)) {
      const heir = [...others].sort((a, b) => a.state - b.state)[0];
      for (let i = heir.state; i > 0; i--) nk.groupUsersPromote(g.group.id, [heir.user.userId]);
    }
    nk.groupUserLeave(g.group.id, me, username);
  }
  return true;
}

// ---------------------------------------------------------------- Public numbers (Discord bot, website)

/** Counts anyone may see: how many commanders hold a dome and how many Covenants exist. No names, no ids. */
export function handlePublicStats(nk: nkruntime.Nakama): { commanders: number; covenants: number; covenantsCapped: boolean } {
  const groups = nk.groupsList(undefined, undefined, undefined, undefined, 100).groups ?? [];
  return { commanders: Object.keys(readRegistry(nk).domes).length, covenants: groups.length, covenantsCapped: groups.length >= 100 };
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
  for (const b of BOARDS) { try { nk.leaderboardRecordDelete(b, me); } catch { /* no row on this board */ } }
  nk.accountDeleteId(me, false);
  logger?.info('account deleted user=%s', me);
  return { ok: true };
}

// ---------------------------------------------------------------- Chat

export interface ChatMessage { id: string; senderId: string; name: string; text: string; at: number; you: boolean; tag: string }

function channelFor(nk: nkruntime.Nakama, me: string, channel: unknown): string {
  // Nakama requires a valid sender id even for shared channels; it does not change the room/group channel id.
  if (channel === 'world') return nk.channelIdBuild(me, 'world', ROOM);
  if (channel === 'alliance') {
    const g = myGroup(nk, me);
    if (!g) throw new GameError('Join a Covenant to use Covenant chat', PERMISSION);
    return nk.channelIdBuild(me, g.group.id, GROUP);
  }
  throw new GameError('Unknown channel');
}

export function handleChatList(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number): { messages: ChatMessage[] } {
  const me = requireUser(ctx);
  const req = parse<{ channel?: unknown }>(payload);
  const id = channelFor(nk, me, req.channel);
  const blocked = new Set(peek(nk, me, now())?.blocked ?? []);
  const list = nk.channelMessagesList(id, 50, false).messages ?? [];
  const messages = list.filter((m) => m.senderId && !blocked.has(m.senderId)).map((m) => {
    let c: { text?: string; name?: string; tag?: string } = {};
    try { c = JSON.parse(m.content ?? '{}'); } catch { /* ignore */ }
    const at = Number(m.createTime ?? 0);
    return { id: m.messageId ?? '', senderId: m.senderId!, name: String(c.name ?? m.username ?? 'Commander'), tag: String(c.tag ?? ''), text: String(c.text ?? ''), at: at < 1e12 ? at * 1000 : at, you: m.senderId === me };
  });
  return { messages: messages.reverse() };
}

interface ChatMeta { times: number[]; mutedUntil?: number }

export function handleChatSend(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number): { messages: ChatMessage[] } {
  const me = requireUser(ctx), t = now();
  const req = parse<{ channel?: unknown; text?: unknown }>(payload);
  const text = cleanChat(req.text);
  if (!text) throw new GameError('Type a message');
  const id = channelFor(nk, me, req.channel);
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
  nk.channelMessageSend(id, { text, name: s ? boardName(s, me) : ctx.username, tag: s?.alliance?.tag ?? '' }, me, ctx.username, true);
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
  const req = parse<{ endPeace?: boolean; troops?: number; arriveNow?: boolean; gems?: number; resources?: number }>(payload);
  const { state } = transact(nk, ctx, now, (s, tx) => {
    if (req.endPeace) { s.pvp.veilUntil = Math.min(s.pvp.veilUntil, s.now); s.pvp.veilKind = null; s.pvp.veilCooldownUntil = 0; }
    if (typeof req.troops === 'number' && req.troops > 0 && req.troops <= 5000) for (const c of TROOP_CLASSES) s.troops[c] += Math.floor(req.troops);
    if (typeof req.resources === 'number' && req.resources > 0 && req.resources <= 1e6) for (const r of ['obsidian', 'ventgas', 'rations', 'orichalcum'] as const) s.resources[r] += Math.floor(req.resources);
    if (typeof req.gems === 'number' && req.gems > 0 && req.gems <= 100000) s.gems += Math.floor(req.gems);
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
 * A purchase, plus the Covenant Supply Beacon: when a member claims a Surge Supply pack, every other member of
 * their Covenant gets a free Covenant Supply Crate and the Covenant channel carries a line about it. A member
 * whose save cannot be written right now is skipped; the buyer's purchase never depends on the crates.
 */
export function handlePurchaseWithBeacon(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse & { crates?: number } {
  const out = handlePurchase(ctx, nk, payload, now, logger);
  // handlePurchase already checked the size and shape: a store receipt is far larger than this file's 8 KB limit.
  const ref = String((JSON.parse(payload) as { ref?: unknown }).ref ?? '').replace(/^sku:/, '');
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
    nk.channelMessageSend(nk.channelIdBuild(me, g.group.id, GROUP), { text, name: from, tag: out.state.alliance?.tag ?? '' }, me, ctx.username, true);
  } catch (e) { logger?.warn('supply beacon chat line failed: %s', String(e)); }
  return { ...out, crates };
}
