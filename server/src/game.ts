/**
 * Server-authoritative game logic. The server owns every player's GameState: it advances the clock with its own
 * time, runs the same command table the client uses, validates real-money receipts and publishes leaderboards.
 * Nothing here trusts a state blob from the client — clients only ever send commands.
 */
import { sanitizeCreatorSkin } from '../../src/core/creator';
import { configurePush } from './push';
import { LIVE, covenantCheer, groupOf, notifyCovenant } from './live';
import { SKIN_BY_ID } from '../../src/data/dome';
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
import { legacyProductId, storeProductId } from '../../src/monetization/storeids';
import { applyLiveOps, setLiveOpsGlobals, validate } from '../../src/platform/liveops';
import { CRUCIBLE_BOARD, publishOps, settleTrialPayouts } from './ops';
import { RETIRED_BOARDS } from './retired';
import { publishFreighter } from './freighter';
import { syncSurge } from './surge';
import { publishDirective, settleDirective } from './directive';
import { recordPurchase, recordVisit } from './metrics';
import { noteActiveDay } from '../../src/core/metrics';
import { HELP_CMDS, postHelp } from './covhelp';
import { postRally, settleRallies } from './covrally';
import { syncDoctrines } from './covdoctrine';
import { syncTerritoryReal } from './covterritory';
import { syncCitadelReal } from './citadelwar';
import { syncCvc } from './covwar';
import { syncWrath } from './wrath';
import { syncBc } from './blackcurrent';
import { postReports, takeFresh, type CovReport } from './covreports';

export const COLLECTION = 'dominion';
export const KEY = 'state';
export const MAX_COMMANDS = 40;
export const MAX_PAYLOAD = 32 * 1024;
export const BOARDS = ['power', 'magmacore'] as const;
/** Pilot-game personal bests (best score kept): Abyssal Navigator and Leviathan Assault. */
export const MG_BOARDS = ['mg_nav', 'mg_assault', 'mg_wreck'] as const;
export type BoardId = (typeof BOARDS)[number] | 'crucible' | (typeof MG_BOARDS)[number];

const LIVEOPS = validate(liveopsJson);
// Must run while the module loads: Nakama freezes module-level objects once InitModule has returned.
setLiveOpsGlobals(LIVEOPS);

/** Errors the client can show. Codes follow gRPC status numbers, which Nakama maps to HTTP statuses. */
/** Per-commander action rate limit (handleAct) and the Crystal gain in one request that gets logged. */
export const RATE_WINDOW_MS = 10_000, RATE_MAX = 60, ANOMALY_CRYSTALS = 20_000;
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

/**
 * Reaching the top 3 of a leaderboard: one celebratory line in the commander's Covenant chat. Remembered per board
 * (best rank and day), so it posts on a new best rank or at most once a day, never on every save.
 */
function announceTopRank(nk: nkruntime.Nakama, userId: string, s: GameState, board: string, label: string, rank: number, logger?: nkruntime.Logger) {
  if (rank < 1 || rank > 3) return;
  const g = groupOf(nk, userId); if (!g) return;
  const day = Math.floor(s.now / 86_400_000);
  try {
    const [o] = nk.storageRead([{ collection: 'announce', key: board, userId }]);
    const prev = (o?.value ?? {}) as { rank?: number; day?: number };
    if (prev.rank && rank >= prev.rank && prev.day === day) return;
    nk.storageWrite([{ collection: 'announce', key: board, userId, value: { rank, day }, permissionRead: 0, permissionWrite: 0 }]);
  } catch (e) { logger?.warn('rank announce state failed: %v', String(e)); return; }
  const from = boardName(s, userId);
  covenantCheer(nk, userId, s.commander || from, g, from, s.pact?.tag ?? '', `🏆 Commander ${from} is now #${rank} on the ${label} leaderboard!`, logger);
}
function publishScores(nk: nkruntime.Nakama, userId: string, s: GameState, logger?: nkruntime.Logger) {
  const username = boardName(s, userId);
  try {
    const rec = nk.leaderboardRecordWrite('power', userId, username, Math.round(totalPower(s)), 0, { magmacore: magmaCoreLevel(s) });
    nk.leaderboardRecordWrite('magmacore', userId, username, magmaCoreLevel(s), 0, null);
    announceTopRank(nk, userId, s, 'power', 'Power', Number(rec?.rank) || 0, logger);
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
/** Testing helpers: the listed owners, or everyone on a testing server (DEV_HELPERS_FOR_ALL, set only by setup-env.sh --testing). */
export const devHelperAllowed = (ctx: nkruntime.Context) => !!ctx.userId && (ownerIds(ctx).includes(ctx.userId) || (ctx.env ?? {}).DEV_HELPERS_FOR_ALL === 'true');
/**
 * The game's creator: one immutable account id (CREATOR_USER_ID in the server's .env, or CREATOR_ACCOUNT_ID below).
 * Deliberately separate from OWNER_USER_IDS: owner, admin and enforcer roles never make an account the creator.
 */
export const CREATOR_ACCOUNT_ID = '';
export const creatorId = (ctx: nkruntime.Context) => (CREATOR_ACCOUNT_ID || String((ctx.env ?? {}).CREATOR_USER_ID ?? '').trim());
/** Stamp `isCreator` from the account id (whatever the save says) and strip the Creator's Citadel from anyone else. */
export function stampCreator(s: GameState, ctx: nkruntime.Context) {
  const id = creatorId(ctx);
  s.isCreator = !!id && !!ctx.userId && ctx.userId === id;
  sanitizeCreatorSkin(s);
}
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
    stampCreator(tx.state, ctx);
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
    // The write is done: what follows only tells others about it, and can never turn it into an error.
    try {
      if (r.move) broadcastMove(nk, reg, ctx.userId, r.move, logger);
      publishScores(nk, ctx.userId, tx.state, logger);
      for (const [id, l] of tx.others) publishScores(nk, id, l.state, logger);
    } catch (e) { logger?.warn('after-write publish failed: %v', e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e)); }
    return { state: tx.state, out };
  }
}

export interface SyncResponse { state: GameState; serverNow: number; results?: CommandResult[]; purchase?: { ok: boolean; reason?: string; name?: string } }

export function handleLoad(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number, logger?: nkruntime.Logger): SyncResponse {
  // Covenant rallies whose muster ended are fought first, so this load already carries the shared battle.
  if (ctx.userId) settleRallies(nk, ctx, now, logger);
  // The first visit of a day counts toward the sign-up day's retention (aggregate only).
  let shared: CovReport[] = [];
  const { state, out } = transact(nk, ctx, now, (s) => { shared = takeFresh(s, ctx.userId ?? '', boardName(s, ctx.userId ?? '')); return noteActiveDay(s); }, logger);
  if (out != null) recordVisit(nk, state.createdAt, out, logger);
  if (ctx.userId) postReports(nk, ctx.userId, shared, logger);
  // A real Covenant's shared Doctrines, mirrored onto the save (and any donations still pending, added).
  const synced = syncCitadelReal(nk, ctx, now, syncTerritoryReal(nk, ctx, now, syncBc(nk, ctx, now, syncWrath(nk, ctx, now, syncCvc(nk, ctx, now, syncDoctrines(nk, ctx, now, state, logger), logger), logger), logger), logger), logger);
  return { state: synced, serverNow: synced.now };
}

export function handleAct(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse {
  const req = parse<{ cmds?: Command[] }>(payload);
  if (!Array.isArray(req.cmds)) throw new GameError('cmds must be an array');
  if (req.cmds.length > MAX_COMMANDS) throw new GameError(`At most ${MAX_COMMANDS} commands per request`);
  if (ctx.userId) settleRallies(nk, ctx, now, logger);
  // Teleports are validated against other commanders' domes: near the chosen coordinate, or everywhere for a random jump.
  const want: SectorWant = { points: [], all: false };
  for (const c of req.cmds) {
    if (c?.t === 'relocate') want.all = true;
    if (c?.t === 'rename') want.names = true;
    if (c?.t === 'teleport' && Array.isArray(c.a) && Number.isInteger(c.a[0]) && Number.isInteger(c.a[1])) want.points!.push({ X: c.a[0] as number, Y: c.a[1] as number });
  }
  let newSkins: string[] = [], shared: CovReport[] = [];
  const { state, out } = transact(nk, ctx, now, (s) => {
    // Rate limit: at most RATE_MAX action requests per commander in any RATE_WINDOW_MS (the client batches, so
    // a real player stays far below it). A flood is refused, and logged as an anomaly.
    const t = now(), rl = (s.rate ??= { at: t, n: 0 });
    if (t - rl.at >= RATE_WINDOW_MS || t < rl.at) { rl.at = t; rl.n = 0; }
    if (++rl.n > RATE_MAX) { logger?.warn('anomaly: rate limit user=%s requests=%d window_ms=%d', ctx.userId ?? '?', rl.n, t - rl.at); throw new GameError('Too many actions at once: wait a few seconds'); }
    const had = new Set(s.skins.owned), crystals = s.crystals;
    const r = req.cmds!.map((c) => (c && ONLINE_BLOCKED.has(c.t) ? { ok: false, reason: 'Not available online' } : runCommand(s, c)));
    newSkins = s.skins.owned.filter((id) => !had.has(id));
    shared = takeFresh(s, ctx.userId ?? '', boardName(s, ctx.userId ?? ''));
    // Anomaly log: a request that was mostly refused (tampered or scripted commands), or a Crystal jump from play.
    const refused = r.filter((x) => !x.ok).length;
    if (refused >= 10) logger?.warn('anomaly: %d of %d commands refused user=%s first=%s', refused, r.length, ctx.userId ?? '?', String(r.find((x) => !x.ok)?.reason ?? ''));
    if (s.crystals - crystals > ANOMALY_CRYSTALS) logger?.warn('anomaly: +%d Crystals in one request user=%s cmds=%s', s.crystals - crystals, ctx.userId ?? '?', req.cmds!.map((c) => c?.t).join(','));
    return r;
  }, logger, want);
  // Covenant rallies: a rally led (march on a Kraken) goes on the board; one called off comes down.
  if (req.cmds.some((c, i) => c && (c.t === 'march' || c.t === 'rallycancel') && out[i]?.ok)) postRally(nk, ctx.userId!, state, logger);
  // Covenant Help: a member asked, or a timer they asked about changed: refresh their requests on the board.
  if (req.cmds.some((c, i) => c && HELP_CMDS.has(c.t) && out[i]?.ok)) postHelp(nk, ctx.userId!, ctx.username, state, logger);
  // A Crystal-unlocked animated dome skin: a celebratory line in the Covenant chat.
  if (newSkins.length) {
    const g = groupOf(nk, ctx.userId), from = boardName(state, ctx.userId);
    if (g) for (const id of newSkins) if (SKIN_BY_ID[id]?.art) covenantCheer(nk, ctx.userId, ctx.username, g, from, state.pact?.tag ?? '', `✨ Commander ${from} unlocked the animated ${SKIN_BY_ID[id].name} Dome!`, logger);
  }
  // A rally you lead musters: your Covenant hears it at once (and on their phones, if they opted in).
  if (req.cmds.some((c, i) => c && RALLY_CMDS.has(c.t) && out[i]?.ok)) {
    const g = groupOf(nk, ctx.userId), who = state.commander || ctx.username;
    if (g) notifyCovenant(nk, g, ctx.userId, LIVE.RALLY, 'rally', { text: `${who} launched a Covenant rally: 5 minutes to join` }, { cat: 'rally', title: 'Covenant rally launched', body: `${who} is mustering a rally. Join within 5 minutes.` }, logger);
  }
  // Pilot games: a run the server replayed goes onto that game's leaderboard (the board keeps each pilot's best).
  req.cmds.forEach((c, i) => {
    const run = out[i]?.ok ? (out[i].run as { score?: number } | undefined) : undefined;
    const board = c?.t === 'navrun' ? 'mg_nav' : c?.t === 'assaultrun' ? 'mg_assault' : c?.t === 'wreckrun' ? 'mg_wreck' : null;
    if (!run || typeof run.score !== 'number' || !board) return;
    try { nk.leaderboardRecordWrite(board, ctx.userId!, boardName(state, ctx.userId!), Math.round(run.score), 0, null); }
    catch (e) { logger?.warn('pilot board write failed: %v', String(e)); }
  });
  // Battles that matter to the Covenant go onto its shared report archive.
  if (ctx.userId) postReports(nk, ctx.userId, shared, logger);
  // Donations to a real Covenant's Doctrines: added to the shared table, which is mirrored back onto the save.
  const synced = syncCitadelReal(nk, ctx, now, syncTerritoryReal(nk, ctx, now, syncBc(nk, ctx, now, syncWrath(nk, ctx, now, syncCvc(nk, ctx, now, syncDoctrines(nk, ctx, now, state, logger), logger), logger), logger), logger), logger);
  return { state: synced, serverNow: synced.now, results: out };
}

/** Store product id the platform must sell for a plan: SKUs map 1:1, dynamic offers map to a price tier. */
export { storeProductId, legacyProductId };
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
      const same = (res.validatedPurchases ?? []).filter((x) => x.productId === storeProductId(plan) || x.productId === legacyProductId(plan));
      const p = same.find((x) => !x.seenBefore);
      if (!same.length) return { ok: false, reason: 'receipt is for a different product' };
      if (!p) return { ok: false, reason: 'receipt already used' };
      return { ok: true, receiptId: `${provider}:${p.transactionId}` };
    };
  }
  if (provider === 'stripe') return (plan) => verifyStripe(ctx, nk, receipt, plan);
  return () => ({ ok: false, reason: 'unknown payment provider' });
}

// ---------------- Stripe Checkout (the web game) ----------------
/**
 * Web purchases go through Stripe Checkout. The server creates the Checkout Session (price from the game's own plan,
 * never from the client), Stripe takes the card, and the pack is delivered only once the server has read the paid
 * session back from Stripe itself: on the player's return (ad_purchase, provider "stripe") or from Stripe's webhook
 * (ad_stripe_webhook), whichever comes first. Each session pays out once (receipt id `stripe:<session>`).
 * Setup: STRIPE_SECRET_KEY and SITE_URL in the runtime env (docs/native-apps.md).
 */
const stripeKey = (ctx: nkruntime.Context) => String((ctx.env ?? {}).STRIPE_SECRET_KEY ?? '');
const form = (o: Record<string, string | number>) => Object.entries(o).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
function verifyStripe(ctx: nkruntime.Context, nk: nkruntime.Nakama, sessionId: string, plan: PaidPlan): { ok: true; receiptId: string } | { ok: false; reason: string } {
  if (!stripeKey(ctx) || !nk.httpRequest) return { ok: false, reason: 'card payments are not set up on this server' };
  if (!/^cs_[\w]{8,200}$/.test(sessionId)) return { ok: false, reason: 'invalid_receipt' };
  try {
    const res = nk.httpRequest(`https://api.stripe.com/v1/checkout/sessions/${sessionId}`, 'get', { Authorization: `Bearer ${stripeKey(ctx)}` }, undefined, 8000);
    const j = JSON.parse(res.body ?? '{}') as { payment_status?: string; amount_total?: number; metadata?: { user?: string; product?: string } };
    if (res.code !== 200) return { ok: false, reason: 'receipt rejected by the store' };
    if (j.payment_status !== 'paid') return { ok: false, reason: 'pending' };
    if (j.metadata?.user !== ctx.userId) return { ok: false, reason: 'receipt is for a different account' };
    if (j.metadata?.product !== storeProductId(plan) || j.amount_total !== Math.round(plan.usd * 100)) return { ok: false, reason: 'receipt is for a different product' };
    return { ok: true, receiptId: `stripe:${sessionId}` };
  } catch { return { ok: false, reason: 'could not reach the card processor' }; }
}
export function handleStripeCheckout(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number): { url: string; id: string } {
  if (!ctx.userId) throw new GameError('Sign in first', PERMISSION);
  if (!stripeKey(ctx) || !nk.httpRequest) throw new GameError('Card payments are not set up on this server yet');
  const req = parse<{ ref?: unknown }>(payload);
  if (typeof req.ref !== 'string') throw new GameError('ref is required');
  const loaded = loadState(nk, ctx.userId, now(), true);
  if (!loaded) throw new GameError('Load your game first');
  const plan = planPaid(loaded.state, req.ref);
  if ('fail' in plan) throw new GameError(plan.fail === 'limit_reached' ? 'Sold out' : 'Not available');
  const site = String((ctx.env ?? {}).SITE_URL ?? '').replace(/\/$/, '');
  if (!site) throw new GameError('SITE_URL is not set on this server');
  const product = storeProductId(plan);
  const res = nk.httpRequest('https://api.stripe.com/v1/checkout/sessions', 'post', { Authorization: `Bearer ${stripeKey(ctx)}`, 'Content-Type': 'application/x-www-form-urlencoded' }, form({
    mode: 'payment', 'line_items[0][quantity]': 1, 'line_items[0][price_data][currency]': 'usd',
    'line_items[0][price_data][unit_amount]': Math.round(plan.usd * 100), 'line_items[0][price_data][product_data][name]': plan.name,
    client_reference_id: ctx.userId, 'metadata[user]': ctx.userId, 'metadata[product]': product, 'metadata[ref]': req.ref,
    success_url: `${site}/?stripe=success&ref=${encodeURIComponent(req.ref)}&session={CHECKOUT_SESSION_ID}`, cancel_url: `${site}/?stripe=cancel`,
  }), 8000);
  const j = JSON.parse(res.body ?? '{}') as { id?: string; url?: string; error?: { message?: string } };
  if (res.code !== 200 || !j.url || !j.id) throw new GameError(j.error?.message ?? 'Could not open checkout');
  return { url: j.url, id: j.id };
}
/** Stripe's webhook (checkout.session.completed): deliver for a player who closed the tab before coming back. */
export function handleStripeWebhook(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): { received: boolean } {
  let ev: { type?: string; data?: { object?: { id?: string; metadata?: { user?: string; ref?: string } } } };
  try { ev = JSON.parse(payload || '{}'); } catch { return { received: false }; }
  const o = ev.data?.object;
  if (ev.type !== 'checkout.session.completed' || !o?.id || !o.metadata?.user || !o.metadata.ref) return { received: true };
  // The session is read back from Stripe inside verifyStripe, so a forged call can never pay out.
  try { handlePurchase({ ...ctx, userId: o.metadata.user }, nk, JSON.stringify({ ref: o.metadata.ref, provider: 'stripe', receipt: o.id }), now, logger); } catch (e) { logger?.warn('stripe webhook: %v', String(e)); }
  return { received: true };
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
  const board = ([...BOARDS, CRUCIBLE_BOARD, ...MG_BOARDS] as readonly string[]).includes(asked) || /^bc_\d{1,6}$/.test(asked) ? (asked as BoardId) : 'power';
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
  if (!devHelperAllowed(ctx)) throw new GameError('Owner only', PERMISSION);
  const [obj] = nk.storageRead([{ collection: COLLECTION, key: KEY, userId: ctx.userId }]);
  const state = newGame(now(), seedFor(ctx.userId));
  applyLiveOps(state, LIVEOPS);
  nk.storageWrite([{ collection: COLLECTION, key: KEY, userId: ctx.userId, value: state as unknown as Record<string, unknown>, version: obj ? obj.version : '*', permissionRead: 1, permissionWrite: 0 }]);
  return { state, serverNow: state.now };
}

export function setupLeaderboards(nk: nkruntime.Nakama, logger: nkruntime.Logger) {
  for (const id of [...BOARDS, ...MG_BOARDS]) {
    // enableRanks=true: since Nakama 3.21 rank caching is opt-in, without it every rank reads 0.
    try { nk.leaderboardCreate(id, true, 'descending', 'best', null, null, true); } catch (e) { logger.debug('leaderboard %s: %v', id, String(e)); }
  }
}

