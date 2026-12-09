// Commander avatars on the server: uploads, review and reports (rules and byte checks in src/core/avatar.ts).
//
// An upload is checked again here (WebP magic bytes, size, chunk list), every metadata chunk is stripped and the
// picture is held as `pending`: other commanders keep seeing the commander's portrait until it is approved.
// Approval comes from an optional moderation service (env AVATAR_MODERATION_URL, which answers
// {"verdict":"allow"|"block"}) or from an owner (OWNER_USER_IDS) in the review queue. Three reports from different
// commanders take an approved picture down at once and send it back to review.
import { AVATAR_COOLDOWN_MS, cleanAvatarUpload, isPortraitKey } from '../../src/core/avatar';
import { GameError, boardName, loadState, ownerIds, transact } from './game';

const SYSTEM_USER = '00000000-0000-0000-0000-000000000000';
const PERMISSION = 7, NOT_FOUND = 5;
const QUEUE = { collection: 'avatar', key: 'queue', userId: SYSTEM_USER };
const REPORTS_TO_HIDE = 3;
interface QueueEntry { name: string; at: number; reports?: string[] }
interface Queue { pending: Record<string, QueueEntry>; reports: Record<string, string[]> }

function parse<T>(payload: string, max = 8192): T {
  if (!payload) return {} as T;
  if (payload.length > max) throw new GameError('Request too large');
  try { return JSON.parse(payload) as T; } catch { throw new GameError('Malformed JSON'); }
}
const requireUser = (ctx: nkruntime.Context) => { if (!ctx.userId) throw new GameError('Sign in first', PERMISSION); return ctx.userId; };
const isUserId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
const requireOwner = (ctx: nkruntime.Context) => { const me = requireUser(ctx); if (!ownerIds(ctx).includes(me)) throw new GameError('Owners only', PERMISSION); return me; };

function readQueue(nk: nkruntime.Nakama): { q: Queue; version: string | undefined } {
  const [o] = nk.storageRead([QUEUE]);
  const v = (o?.value ?? {}) as Partial<Queue>;
  return { q: { pending: v.pending ?? {}, reports: v.reports ?? {} }, version: o?.version };
}
function editQueue(nk: nkruntime.Nakama, fn: (q: Queue) => void) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { q, version } = readQueue(nk);
    fn(q);
    try { nk.storageWrite([{ ...QUEUE, value: q as unknown as Record<string, unknown>, version: version ?? '*', permissionRead: 0, permissionWrite: 0 }]); return; } catch { /* a concurrent edit: read again */ }
  }
  throw new GameError('The server is busy, try again');
}

/** Ask the moderation service, when one is configured. null: no service, or no clear answer (a person reviews it). */
function moderate(ctx: nkruntime.Context, nk: nkruntime.Nakama, url: string, logger?: nkruntime.Logger): 'allow' | 'block' | null {
  const endpoint = (ctx.env ?? {}).AVATAR_MODERATION_URL;
  if (!endpoint || !nk.httpRequest) return null;
  try {
    const r = nk.httpRequest(endpoint, 'post', { 'Content-Type': 'application/json' }, JSON.stringify({ image: url, kind: 'avatar' }), 5000);
    const v = (JSON.parse(r.body ?? '{}') as { verdict?: string }).verdict;
    return r.code === 200 && (v === 'allow' || v === 'block') ? v : null;
  } catch (e) { logger?.warn('avatar moderation unreachable: %s', String(e)); return null; }
}

export interface AvatarResponse { avatar: string | undefined; status: string | undefined; state?: unknown }

/** Upload a picture (`image`, a WebP data URL) or pick a built-in portrait (`portrait`). */
export function handleAvatarSet(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger) {
  const me = requireUser(ctx);
  const req = parse<{ image?: unknown; portrait?: unknown }>(payload, 70_000);
  if (req.portrait !== undefined) {
    if (!isPortraitKey(req.portrait)) throw new GameError('Pick a portrait');
    const { state } = transact(nk, ctx, now, (s) => { s.avatar = req.portrait as string; s.avatarPortrait = req.portrait as string; }, logger);
    return { state, result: { ok: true } };
  }
  const clean = cleanAvatarUpload(req.image);
  if (!clean.ok) return { result: { ok: false, reason: clean.reason } };
  const t = now();
  const before = loadState(nk, me, t, true)?.state;
  if (before?.avatarAt && t - before.avatarAt < AVATAR_COOLDOWN_MS) return { result: { ok: false, reason: 'You can change your picture again in a few minutes' } };
  const verdict = moderate(ctx, nk, clean.url, logger);
  if (verdict === 'block') return { result: { ok: false, reason: 'That picture cannot be used' } };
  const status = verdict === 'allow' ? 'ok' : 'pending';
  const { state } = transact(nk, ctx, now, (s) => {
    if (!isPortraitKey(s.avatarPortrait)) s.avatarPortrait = isPortraitKey(s.avatar) ? s.avatar : undefined;
    s.avatar = 'custom'; s.avatarImg = clean.url; s.avatarStatus = status; s.avatarAt = t;
  }, logger);
  editQueue(nk, (q) => { if (status === 'pending') q.pending[me] = { name: boardName(state, me), at: t }; else delete q.pending[me]; delete q.reports[me]; });
  logger?.info('avatar upload %s status=%s', me, status);
  return { state, result: { ok: true, reason: status === 'pending' ? 'Your picture shows to others once it is approved' : undefined } };
}

/** Owners: the pictures waiting for review, with the picture itself. */
export function handleAvatarQueue(ctx: nkruntime.Context, nk: nkruntime.Nakama, now: () => number) {
  requireOwner(ctx);
  const { q } = readQueue(nk), t = now();
  const list = Object.entries(q.pending).slice(0, 30).map(([id, e]) => {
    const s = loadState(nk, id, t, true)?.state;
    return { userId: id, name: e.name, at: e.at, reports: q.reports[id]?.length ?? 0, image: s?.avatar === 'custom' ? s.avatarImg ?? null : null };
  }).filter((x) => x.image);
  return { list };
}

/** Owners: approve or reject one picture. A rejected picture is removed and the portrait comes back. */
export function handleAvatarReview(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger) {
  const owner = requireOwner(ctx);
  const req = parse<{ userId?: unknown; ok?: unknown }>(payload);
  if (!isUserId(req.userId)) throw new GameError('Pick a commander');
  const id = req.userId, ok = req.ok === true;
  transact(nk, { ...ctx, userId: id, username: '' }, now, (s) => {
    if (s.avatar !== 'custom') return;
    if (ok) s.avatarStatus = 'ok';
    else { s.avatarStatus = 'rejected'; s.avatarImg = undefined; s.avatar = s.avatarPortrait; }
  }, logger);
  editQueue(nk, (q) => { delete q.pending[id]; if (ok) delete q.reports[id]; });
  logger?.info('avatar review %s ok=%s by %s', id, String(ok), owner);
  return handleAvatarQueue(ctx, nk, now);
}

/** Report another commander's picture. The third report from a different commander hides it until it is reviewed. */
export function handleAvatarReport(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger) {
  const me = requireUser(ctx);
  const req = parse<{ userId?: unknown }>(payload);
  if (!isUserId(req.userId) || req.userId === me) throw new GameError('Pick a commander');
  const id = req.userId, t = now();
  const s = loadState(nk, id, t, true)?.state;
  if (!s) throw new GameError('Commander not found', NOT_FOUND);
  if (s.avatar !== 'custom' || !s.avatarImg) return { result: { ok: true } };
  let hide = false;
  editQueue(nk, (q) => {
    const by = [...new Set([...(q.reports[id] ?? []), me])].slice(-20);
    q.reports[id] = by;
    if (by.length >= REPORTS_TO_HIDE) { hide = true; q.pending[id] = { name: boardName(s, id), at: t }; }
  });
  if (hide) transact(nk, { ...ctx, userId: id, username: '' }, now, (x) => { if (x.avatar === 'custom') x.avatarStatus = 'pending'; }, logger);
  logger?.info('avatar report %s by %s hide=%s', id, me, String(hide));
  return { result: { ok: true } };
}
