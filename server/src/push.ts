/**
 * Phone push notifications through Firebase Cloud Messaging (HTTP v1), for the five categories players opt into in
 * Settings → Notifications. Timers on the player's own clock (a build or Naval Academy research finishing, Oxygen (O₂)
 * full, an event starting soon) are scheduled on the phone itself (src/platform/notify.ts); the server pushes what
 * only it can know about: a hostile fleet sailing at your dome, and a Covenant rally mustering.
 *
 * Setup (docs/native-apps.md): put the Firebase service account JSON in the FCM_SERVICE_ACCOUNT runtime env value.
 * Without it every send is a no-op, so the game runs the same with push switched off.
 */
import { GameError } from './game';

export type PushCategory = 'hostile' | 'timers' | 'oxygen' | 'events' | 'rally';
export const PUSH_CATEGORIES: PushCategory[] = ['hostile', 'timers', 'oxygen', 'events', 'rally'];
interface Device { token: string; platform: 'android' | 'ios' | 'web'; prefs: Partial<Record<PushCategory, boolean>>; at: number }
const COLLECTION = 'push', KEY = 'device';

export function handlePushRegister(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number): { ok: true } {
  if (!ctx.userId) throw new GameError('Sign in first');
  let req: { token?: unknown; platform?: unknown; prefs?: unknown };
  try { req = JSON.parse(payload || '{}'); } catch { throw new GameError('Bad request'); }
  const token = typeof req.token === 'string' ? req.token.slice(0, 4096) : '';
  const platform = req.platform === 'ios' || req.platform === 'web' ? req.platform : 'android';
  const prefs: Device['prefs'] = {};
  if (req.prefs && typeof req.prefs === 'object') for (const c of PUSH_CATEGORIES) { const v = (req.prefs as Record<string, unknown>)[c]; if (typeof v === 'boolean') prefs[c] = v; }
  const dev: Device = { token, platform, prefs, at: now() };
  nk.storageWrite([{ collection: COLLECTION, key: KEY, userId: ctx.userId, value: dev as unknown as Record<string, unknown>, permissionRead: 0, permissionWrite: 0 }]);
  return { ok: true };
}

let cached: { token: string; until: number } | null = null;
function accessToken(nk: nkruntime.Nakama, sa: { client_email: string; private_key: string }, logger?: nkruntime.Logger): string | null {
  const t = Math.floor(Date.now() / 1000);
  if (cached && cached.until > t + 60) return cached.token;
  if (!nk.jwtGenerate || !nk.httpRequest) return null;
  try {
    const jwt = nk.jwtGenerate('RS256', sa.private_key, { iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3600 });
    const res = nk.httpRequest('https://oauth2.googleapis.com/token', 'post', { 'Content-Type': 'application/x-www-form-urlencoded' }, `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${encodeURIComponent(jwt)}`, 5000);
    const j = JSON.parse(res.body ?? '{}') as { access_token?: string; expires_in?: number };
    if (!j.access_token) { logger?.warn('fcm token: %v', res.body ?? res.code); return null; }
    cached = { token: j.access_token, until: t + (j.expires_in ?? 3600) };
    return cached.token;
  } catch (e) { logger?.warn('fcm token failed: %v', String(e)); return null; }
}

/** Push to one commander's phone, if they registered one and kept that category on. Never throws. */
export function sendPush(nk: nkruntime.Nakama, userId: string, cat: PushCategory, title: string, body: string, logger?: nkruntime.Logger): boolean {
  try {
    const raw = (globalThis as { __fcmEnv?: string }).__fcmEnv;
    if (!raw || !nk.httpRequest) return false;
    const [obj] = nk.storageRead([{ collection: COLLECTION, key: KEY, userId }]);
    const dev = obj?.value as unknown as Device | undefined;
    if (!dev?.token || dev.prefs[cat] === false) return false;
    const sa = JSON.parse(raw) as { client_email: string; private_key: string; project_id: string };
    const at = accessToken(nk, sa, logger);
    if (!at) return false;
    const msg = { message: { token: dev.token, notification: { title, body }, data: { cat },
      android: { priority: cat === 'hostile' ? 'HIGH' : 'NORMAL', notification: { channel_id: cat === 'hostile' ? 'hostile' : 'general' } },
      apns: { headers: { 'apns-priority': cat === 'hostile' ? '10' : '5' } } } };
    const res = nk.httpRequest(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, 'post', { Authorization: `Bearer ${at}`, 'Content-Type': 'application/json' }, JSON.stringify(msg), 5000);
    // A phone that uninstalled the app: forget its token.
    if (res.code === 404 || /UNREGISTERED/.test(res.body ?? '')) nk.storageWrite([{ collection: COLLECTION, key: KEY, userId, value: { ...dev, token: '' } as unknown as Record<string, unknown>, permissionRead: 0, permissionWrite: 0 }]);
    return res.code >= 200 && res.code < 300;
  } catch (e) { logger?.warn('push failed: %v', String(e)); return false; }
}
/** Called once from InitModule with the runtime env (RPC contexts carry it too, but sends can come from anywhere). */
export function configurePush(env: Record<string, string> | undefined) {
  // The service account JSON has commas and newlines, which a Nakama --runtime.env value can split: it travels base64.
  const b64 = env?.FCM_SERVICE_ACCOUNT_B64 ?? '';
  (globalThis as { __fcmEnv?: string }).__fcmEnv = env?.FCM_SERVICE_ACCOUNT || (b64 ? b64decode(b64) : '');
}
/** Plain base64 → text (the JavaScript runtime has no atob). */
export function b64decode(b64: string): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const n = (abc.indexOf(clean[i]) << 18) | (abc.indexOf(clean[i + 1]) << 12) | ((abc.indexOf(clean[i + 2] ?? 'A') & 63) << 6) | (abc.indexOf(clean[i + 3] ?? 'A') & 63);
    bytes.push((n >> 16) & 255);
    if (clean[i + 2] !== undefined) bytes.push((n >> 8) & 255);
    if (clean[i + 3] !== undefined) bytes.push(n & 255);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i];
    if (c < 128) out += String.fromCharCode(c);
    else if (c < 224) out += String.fromCharCode(((c & 31) << 6) | (bytes[++i] & 63));
    else if (c < 240) out += String.fromCharCode(((c & 15) << 12) | ((bytes[++i] & 63) << 6) | (bytes[++i] & 63));
    else { const cp = ((c & 7) << 18) | ((bytes[++i] & 63) << 12) | ((bytes[++i] & 63) << 6) | (bytes[++i] & 63); out += String.fromCodePoint(cp); }
  }
  return out;
}
