/**
 * Server-authoritative game logic. The server owns every player's GameState: it advances the clock with its own
 * time, runs the same command table the client uses, validates real-money receipts and publishes leaderboards.
 * Nothing here trusts a state blob from the client — clients only ever send commands.
 */
import { configurePush } from './push';
import { LIVE, groupOf, notifyCovenant } from './live';
const RALLY_CMDS = new Set(['rallyhostile', 'behemoth']);
import liveopsJson from '../../public/liveops.json';
import { ONLINE_BLOCKED, runCommand, type Command, type CommandResult } from '../../src/core/commands';
import { totalPower } from '../../src/core/actions';
import { magmaCoreLevel } from '../../src/core/economy';
import { deserialize } from '../../src/core/save';
import { log, newGame, type GameState } from '../../src/core/state';
import { dropOrphanIncoming, resolveRealRaid } from '../../src/core/realpvp';
import { advance } from '../../src/core/tick';
import { domeOverlapped, settleOverlap } from '../../src/core/citadel';
import { broadcastMove, coordOf, ensureUniqueName, readRegistry, registerDome, registryWrite, stampSector, trimSector } from './sectors';
import { deliverPaid, minorSpendCapHit, planPaid, type PaidPlan } from '../../src/monetization/store';
import { storeProductId } from '../../src/monetization/storeids';
import { applyLiveOps, setLiveOpsGlobals, validate } from '../../src/platform/liveops';
import { CRUCIBLE_BOARD, publishOps, settleTrialPayouts } from './ops';
import { RETIRED_BOARDS } from './retired';
import { publishFreighter } from './freighter';
import { syncSurge } from './surge';
import { publishDirective, settleDirective } from './directive';
import { recordPurchase, recordVisit } from './metrics';
import { noteActiveDay } from '../../src/core/metrics';

export const COLLECTION = 'dominion';
export const KEY = 'state';
export const MAX_COMMANDS = 40;
export const MAX_PAYLOAD = 32 * 1024;
export const BOARDS = ['power', 'magmacore'] as const;
export type BoardId = (typeof BOARDS)[number] | 'crucible';

const LIVEOPS = validate(liveopsJson);
// Must run while the module loads: Nakama freezes module-level objects once InitModule has returned.
setLiveOpsGlobals(LIVEOPS);

/** Errors the client can show. Codes follow gRPC status numbers, which Nakama maps to HTTP statuses. */
export class GameError extends Error {
  constructor(message: string, readonly code: number = 3) { super(message); }
}
const ABORTED = 10, PERMISSION = 7;

function parse<T>(payload: string): T {
  if (!payload) return {} as T;
  if (payload.length > MAX_PAYLOAD) throw new GameError('Request too large');
  try { return JSON.parse(payload) as T; } catch { throw new GameError('Malformed JSON'); }
}

/** Stable per-player world seed derived from the account id, so every player gets their own trench layout. */
export function seedFor(userId: string): number {
  let h = 2166136261;
  for (let i = 0; i < userId.length; i++) { h ^= userId.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0 || 1;
}

export interface Loaded { state: GameState; version: string }

/** Load a player's save (creating it on first visit unless `mustExist`) and advance it to `now`. */
export function loadState(nk: nkruntime.Nakama, userId: string, now: number, mustExist = false): Loaded | null {
  const [obj] = nk.storageRead([{ collection: COLLECTION, key: KEY, userId }]);
  let state: GameState | null = null;
  if (obj) {
    state = deserialize(JSON.stringify(obj.value));
    if (!state) throw new GameError('Saved game is unreadable — contact support', 13);
  } else if (mustExist) return null;
  const fresh = !state;
  if (!state) state = newGame(now, seedFor(userId));
  applyLiveOps(state, LIVEOPS);
  if (!fresh) advance(state, now);
  return { state, version: obj ? obj.version : '*' };
}

const writeReq = (userId: string, l: Loaded): nkruntime.StorageWriteRequest =>
  // Optimistic concurrency: the write fails if another request saved first ('*' = must not exist yet).
  ({ collection: COLLECTION, key: KEY, userId, value: l.state as unknown as Record<string, unknown>, version: l.version, permissionRead: 1, permissionWrite: 0 });

/** The name other players see (leaderboards, rosters, chat, reports). Names are unique per server, so it needs no account suffix. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const boardName = (s: GameState, _userId: string) => String(s.commander || 'Commander').slice(0, 24);

function publishScores(nk: nkruntime.Nakama, userId: string, s: GameState, logger?: nkruntime.Logger) {
  const username = boardName(s, userId);
  try {
    nk.leaderboardRecordWrite('power', userId, username, Math.round(totalPower(s)), 0, { magmacore: magmaCoreLevel(s) });
    nk.leaderboardRecordWrite('magmacore', userId, username, magmaCoreLevel(s), 0, null);
  } catch (e) { logger?.warn('leaderboard write failed: %v', String(e)); }
  publishOps(nk, userId, s, logger);
  publishFreighter(nk, userId, s, logger);
  publishDirective(nk, userId, s, logger);
}

/**
 * One request's view of the world: the caller's save plus any other players' saves it touched (raids).
 * Everything is written back in a single storage call, which Nakama applies atomically with version checks.
 */
export class Tx {
  readonly others = new Map<string, Loaded>();
  constructor(readonly nk: nkruntime.Nakama, readonly userId: string, readonly me: Loaded, readonly now: number) {}
  get state() { return this.me.state; }
  /** Another player's save (null if they have never played). */
  other(userId: string): GameState | null {
    if (userId === this.userId) return this.me.state;
    const have = this.others.get(userId);
    if (have) return have.state;
    const l = loadState(this.nk, userId, this.now, true);
    if (l) this.others.set(userId, l);
    return l?.state ?? null;
  }
}

/** Settle real raids that have arrived, whether this player is the attacker or the defender. */
export function settleRaids(tx: Tx) {
  const me = tx.state;
  for (const m of me.marches) {
    if (m.target.type !== 'realplayer' || m.resolved || m.arriveAt > tx.now) continue;
    const def = tx.other(m.target.id);
    if (!def) { m.resolved = true; log(me, 'Raid target vanished — troops returning.'); continue; }
    resolveRealRaid(me, boardName(me, tx.userId), def, boardName(def, m.target.id), m);
  }
  for (const inc of [...(me.pvp.realIncoming ?? [])]) {
    if (inc.arriveAt > tx.now) continue;
    const att = tx.other(inc.attackerId);
    const m = att?.marches.find((x) => x.raidId === inc.raidId && !x.resolved);
    if (!att || !m) { dropOrphanIncoming(me, inc.raidId); continue; }
    resolveRealRaid(att, boardName(att, inc.attackerId), me, boardName(me, tx.userId), m);
  }
  // Let resolved marches finish their trip home (returnAt may already be in the past).
  advance(me, tx.now);
  for (const o of tx.others.values()) advance(o.state, tx.now);
}

/**
 * The account ids the server treats as the game's owner (OWNER_USER_IDS). Ids may be separated by semicolons,
 * spaces or commas; prefer semicolons, because a comma inside a Nakama --runtime.env value can be split apart.
 */
export const ownerIds = (ctx: nkruntime.Context) => String((ctx.env ?? {}).OWNER_USER_IDS ?? '').split(/[\s,;|]+/).map((x) => x.trim()).filter(Boolean);
export function stampOwner(s: GameState, ctx: nkruntime.Context) {
  const owner = !!ctx.userId && ownerIds(ctx).includes(ctx.userId);
  s.isDeveloperOwner = owner;
  if (!owner && s.enforcer) { s.enforcer.overdrive = false; s.enforcer.freePacks = false; }
}

/** What a request needs to know about other commanders' domes before its commands run. */
export interface SectorWant { points?: { X: number; Y: number }[]; all?: boolean; /** A rename is in the request: it is checked against every commander's name. */ names?: boolean }

/** Load → settle raids → mutate → save (atomically, with all touched saves), retrying when requests race. */
export function transact<T>(nk: nkruntime.Nakama, ctx: nkruntime.Context, now: () => number, fn: (s: GameState, tx: Tx) => T, logger?: nkruntime.Logger, want: SectorWant = {}): { state: GameState; out: T } {
  if (!ctx.userId) throw new GameError('Sign in first', PERMISSION);
  configurePush(ctx.env); // each runtime VM learns the push key from the request's env
  for (let attempt = 0; ; attempt++) {
    const t = now();
    const tx = new Tx(nk, ctx.userId, loadState(nk, ctx.userId, t)!, t);
    // Owner tools: only accounts listed in OWNER_USER_IDS carry the flag, whatever the stored save says.
    stampOwner(tx.state, ctx);
    // Other commanders' domes: the placement rule the commands run reads them from the state, so a teleport
    // cannot land on one. A dome that is new to the registry is checked against every dome.
    const reg = readRegistry(nk), before = coordOf(tx.state), isNew = !reg.domes[ctx.userId];
    // One name per commander: the registry holds every name and is saved in the same atomic write as this save.
    ensureUniqueName(tx.state, reg, ctx.userId);
    stampSector(tx.state, reg, ctx.userId, t, { points: want.points, all: want.all || isNew, names: want.names });
    if (isNew) settleOverlap(tx.state);
    settleRaids(tx);
    settleTrialPayouts(nk, ctx.userId, tx.state, logger);
    syncSurge(nk, ctx.userId, tx.state, logger);
    settleDirective(nk, ctx.userId, tx.state, logger);
    const out = fn(tx.state, tx);
    // A move nobody validated (a forced teleport while the clock advanced) must not leave two domes on one spot.
    const after = coordOf(tx.state);
    if (!isNew && (after.X !== before.X || after.Y !== before.Y) && domeOverlapped(tx.state)) { stampSector(tx.state, reg, ctx.userId, t, { all: true }); settleOverlap(tx.state); }
    const r = registerDome(reg, ctx.userId, tx.state, t);
    trimSector(tx.state, reg, ctx.userId, t);
    try {
      // The registry goes in the same atomic, version-checked write: two domes racing for one spot cannot both win.
      nk.storageWrite([writeReq(ctx.userId, tx.me), ...[...tx.others].map(([id, l]) => writeReq(id, l)), ...(r.changed ? [registryWrite(reg)] : [])]);
    } catch (e) {
      if (attempt < 3) continue;
      throw new GameError('Your game was busy — try again', ABORTED);
    }
    if (r.move) broadcastMove(nk, reg, ctx.userId, r.move, logger);
    publishScores(nk, ctx.userId, tx.state, logger);
    for (const [id, l] of tx.others) publishScores(nk, id, l.state, logger);
    return { state: tx.state, out };
  }
}

export interface SyncResponse { state: GameState; serverNow: number; results?: CommandResult[]; purchase?: { ok: boolean; reason?: string; name?: string } }

export function handleLoad(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number, logger?: nkruntime.Logger): SyncResponse {
  // The first visit of a day counts toward the sign-up day's retention (aggregate only).
  const { state, out } = transact(nk, ctx, now, (s) => noteActiveDay(s), logger);
  if (out != null) recordVisit(nk, state.createdAt, out, logger);
  return { state, serverNow: state.now };
}

export function handleAct(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse {
  const req = parse<{ cmds?: Command[] }>(payload);
  if (!Array.isArray(req.cmds)) throw new GameError('cmds must be an array');
  if (req.cmds.length > MAX_COMMANDS) throw new GameError(`At most ${MAX_COMMANDS} commands per request`);
  // Teleports are validated against other commanders' domes: near the chosen coordinate, or everywhere for a random jump.
  const want: SectorWant = { points: [], all: false };
  for (const c of req.cmds) {
    if (c?.t === 'relocate') want.all = true;
    if (c?.t === 'rename') want.names = true;
    if (c?.t === 'teleport' && Array.isArray(c.a) && Number.isInteger(c.a[0]) && Number.isInteger(c.a[1])) want.points!.push({ X: c.a[0] as number, Y: c.a[1] as number });
  }
  const { state, out } = transact(nk, ctx, now, (s) => req.cmds!.map((c) => (c && ONLINE_BLOCKED.has(c.t) ? { ok: false, reason: 'Not available online' } : runCommand(s, c))), logger, want);
  // A rally you lead musters: your Covenant hears it at once (and on their phones, if they opted in).
  if (req.cmds.some((c, i) => c && RALLY_CMDS.has(c.t) && out[i]?.ok)) {
    const g = groupOf(nk, ctx.userId), who = state.commander || ctx.username;
    if (g) notifyCovenant(nk, g, ctx.userId, LIVE.RALLY, 'rally', { text: `${who} launched a Covenant rally: 5 minutes to join` }, { cat: 'rally', title: 'Covenant rally launched', body: `${who} is mustering a rally. Join within 5 minutes.` }, logger);
  }
  return { state, serverNow: state.now, results: out };
}

/** Store product id the platform must sell for a plan: SKUs map 1:1, dynamic offers map to a price tier. */
export { storeProductId };
/** An Apple app receipt grows with each unfinished purchase (finished consumables leave it); Google's is far smaller. Fits in MAX_PAYLOAD. */
export const MAX_RECEIPT = 30_000;

type Verify = (plan: PaidPlan) => { ok: true; receiptId: string } | { ok: false; reason: string };

function verifier(ctx: nkruntime.Context, nk: nkruntime.Nakama, provider: string, receipt: string): Verify {
  if (provider === 'mock') {
    return () => ((ctx.env ?? {}).ALLOW_MOCK_PAYMENTS === 'true' && /^mock-[\w:.-]{1,120}$/.test(receipt)
      ? { ok: true, receiptId: receipt } : { ok: false, reason: 'mock payments are disabled on this server' });
  }
  if (provider === 'apple' || provider === 'google') {
    return (plan) => {
      let res: nkruntime.ValidatePurchaseResponse;
      try {
        res = provider === 'apple' ? nk.purchaseValidateApple(ctx.userId, receipt, true) : nk.purchaseValidateGoogle(ctx.userId, receipt, true);
      } catch { return { ok: false, reason: 'receipt rejected by the store' }; }
      // One Apple receipt can hold several unfinished purchases of the same product: spend one not used before.
      const same = (res.validatedPurchases ?? []).filter((x) => x.productId === storeProductId(plan));
      const p = same.find((x) => !x.seenBefore);
      if (!same.length) return { ok: false, reason: 'receipt is for a different product' };
      if (!p) return { ok: false, reason: 'receipt already used' };
      return { ok: true, receiptId: `${provider}:${p.transactionId}` };
    };
  }
  return () => ({ ok: false, reason: 'unknown payment provider' });
}

export function handlePurchase(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse {
  const req = parse<{ ref?: unknown; provider?: unknown; receipt?: unknown }>(payload);
  if (typeof req.ref !== 'string' || typeof req.provider !== 'string' || typeof req.receipt !== 'string' || req.receipt.length > MAX_RECEIPT) throw new GameError('ref, provider and receipt are required');
  const verify = verifier(ctx, nk, req.provider, req.receipt);
  const provider = req.provider, ref = req.ref;
  let paid: { usd: number; first: boolean } | null = null;
  const { state, out } = transact(nk, ctx, now, (s) => {
    paid = null;
    const plan = planPaid(s, ref);
    if ('fail' in plan) return { ok: false, reason: plan.fail };
    if (minorSpendCapHit(s, plan.usd)) return { ok: false, reason: 'spend_cap' };
    const v = verify(plan);
    if (!v.ok) return { ok: false, reason: v.reason };
    const first = s.totalSpendUsd === 0;
    const r = deliverPaid(s, plan, v.receiptId, provider);
    if (r.ok) logger?.info('purchase delivered user=%s product=%s usd=%v', ctx.userId, plan.id, plan.usd);
    if (r.ok) paid = { usd: plan.usd, first };
    return r.ok ? { ok: true, name: r.name } : { ok: false, reason: r.reason };
  }, logger);
  const done = paid as { usd: number; first: boolean } | null;
  if (done) recordPurchase(nk, state.createdAt, done.usd, done.first, logger);
  return { state, serverNow: state.now, purchase: out };
}

export interface BoardRowOut { rank: number; name: string; value: number; you: boolean }
export function handleLeaderboard(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string): { board: BoardId; rows: BoardRowOut[]; you: BoardRowOut | null } {
  const req = parse<{ board?: string }>(payload);
  const asked = RETIRED_BOARDS[req.board ?? ''] ?? req.board ?? '';
  const board = ([...BOARDS, CRUCIBLE_BOARD] as readonly string[]).includes(asked) ? (asked as BoardId) : 'power';
  const list = nk.leaderboardRecordsList(board, ctx.userId ? [ctx.userId] : null, 50);
  // Names come from the world registry, so a rename shows at once even when the score (and so the record) did not change.
  const domes = readRegistry(nk).domes;
  const row = (r: nkruntime.LeaderboardRecord, i?: number): BoardRowOut => ({ rank: Number(r.rank) || (i ?? -1) + 1, name: domes[r.ownerId]?.name ?? r.username ?? 'Commander', value: Number(r.score), you: r.ownerId === ctx.userId });
  const rows = (list.records ?? []).map((r, i) => row(r, i));
  const own = (list.ownerRecords ?? [])[0];
  const you = own ? (Number(own.rank) ? row(own) : rows.find((r) => r.you) ?? null) : null;
  return { board, rows, you };
}

export function handleReset(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number): SyncResponse {
  if ((ctx.env ?? {}).ALLOW_DEV_RESET !== 'true') throw new GameError('Reset is disabled on this server', PERMISSION);
  if (!ctx.userId) throw new GameError('Sign in first', PERMISSION);
  if (!ownerIds(ctx).includes(ctx.userId)) throw new GameError('Owner only', PERMISSION);
  const [obj] = nk.storageRead([{ collection: COLLECTION, key: KEY, userId: ctx.userId }]);
  const state = newGame(now(), seedFor(ctx.userId));
  applyLiveOps(state, LIVEOPS);
  nk.storageWrite([{ collection: COLLECTION, key: KEY, userId: ctx.userId, value: state as unknown as Record<string, unknown>, version: obj ? obj.version : '*', permissionRead: 1, permissionWrite: 0 }]);
  return { state, serverNow: state.now };
}

export function setupLeaderboards(nk: nkruntime.Nakama, logger: nkruntime.Logger) {
  for (const id of BOARDS) {
    // enableRanks=true: since Nakama 3.21 rank caching is opt-in, without it every rank reads 0.
    try { nk.leaderboardCreate(id, true, 'descending', 'best', null, null, true); } catch (e) { logger.debug('leaderboard %s: %v', id, String(e)); }
  }
}

