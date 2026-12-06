/**
 * Minimal Nakama REST client (device sign-in + RPC). Uses fetch only, so there is no SDK dependency.
 * The server key is not a secret — it only identifies the game to the server; every RPC needs a player session token.
 */
export interface ServerConfig { url: string; serverKey: string }

export class ServerError extends Error {
  constructor(message: string, readonly status: number, readonly network = false) { super(message); }
}

const DEVICE_KEY = 'abysmal-dominion.device';
/** How long one request may take before it counts as a lost connection. */
export const REQUEST_TIMEOUT_MS = 15_000;
/** Runs one request with a deadline. */
async function withTimeout<T>(ms: number, run: (signal?: AbortSignal) => Promise<T>): Promise<T> {
  if (typeof AbortController === 'undefined') return run();
  const c = new AbortController();
  const timer = setTimeout(() => c.abort(), ms);
  try { return await run(c.signal); } finally { clearTimeout(timer); }
}

/** Server mode is on when the build sets VITE_SERVER_URL, or a tester opens the game with ?server=<url>. */
export function serverConfig(params: URLSearchParams, env: { VITE_SERVER_URL?: string; VITE_SERVER_KEY?: string }): ServerConfig | null {
  if (params.has('offline')) return null;
  const raw = params.get('server') ?? env.VITE_SERVER_URL;
  if (!raw) return null;
  const url = raw === '/' || raw === 'same-origin' ? '' : raw.replace(/\/+$/, '');
  return { url, serverKey: env.VITE_SERVER_KEY || 'defaultkey' };
}

/** Recovery codes avoid look-alike characters (no 0/O, 1/I/L) so they survive being read out or typed by hand. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LEN = 20;

/** A fresh recovery code: 20 random characters in groups of five (about 99 bits). */
export function newRecoveryCode(): string {
  const bytes = new Uint8Array(CODE_LEN * 2);
  crypto.getRandomValues(bytes);
  let out = '';
  // Rejection sampling keeps every character equally likely.
  for (let i = 0; out.length < CODE_LEN; i++) {
    if (i >= bytes.length) { crypto.getRandomValues(bytes); i = 0; }
    const b = bytes[i]! & 31;
    if (b < CODE_ALPHABET.length) out += CODE_ALPHABET[b];
  }
  return out.replace(/(.{5})(?=.)/g, '$1-');
}

/** Tidy a typed or pasted code (spaces, lower case, missing dashes); null when it cannot be a recovery code. */
export function normalizeRecoveryCode(raw: string): string | null {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length !== CODE_LEN || [...c].some((ch) => !CODE_ALPHABET.includes(ch))) return null;
  return c.replace(/(.{5})(?=.)/g, '$1-');
}

function freshDeviceId(): string {
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function deviceId(): string {
  try {
    const have = localStorage.getItem(DEVICE_KEY);
    if (have && have.length >= 10) return have;
    const id = freshDeviceId();
    localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return `ephemeral-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }
}

/** Forget this device's account (after it was deleted): the next sign-in starts a new one. */
export function forgetDevice() {
  try { localStorage.removeItem(DEVICE_KEY); } catch { /* nothing stored */ }
}

export class GameServer {
  private token = '';
  constructor(readonly cfg: ServerConfig, private readonly fetchFn: typeof fetch = (...a) => fetch(...a)) {}

  get signedIn() { return !!this.token; }
  /** The session token, for the realtime socket. */
  get sessionToken() { return this.token; }
  /** This account's id, read from the session token. */
  get userId(): string | undefined {
    try { const b = this.token.split('.')[1]; return b ? (JSON.parse(atob(b.replace(/-/g, '+').replace(/_/g, '/'))) as { uid?: string }).uid : undefined; } catch { return undefined; }
  }

  private async request(path: string, init: RequestInit): Promise<unknown> {
    // A request that never answers would otherwise hold the sync queue for good: give up after a while and let it retry.
    let res: Response, text: string;
    try {
      [res, text] = await withTimeout(REQUEST_TIMEOUT_MS, async (signal) => {
        const r = await this.fetchFn(this.cfg.url + path, { ...init, signal });
        return [r, await r.text()] as const;
      });
    } catch {
      throw new ServerError('Server unreachable', 0, true);
    }
    let body: Record<string, unknown> = {};
    try { body = text ? JSON.parse(text) : {}; } catch { /* non-JSON error page */ }
    if (!res.ok) throw new ServerError(String(body.message ?? body.error ?? `HTTP ${res.status}`), res.status, [502, 503, 504].includes(res.status));
    return body;
  }

  async signIn(): Promise<void> {
    const body = await this.request('/v2/account/authenticate/device?create=true', {
      method: 'POST',
      headers: { Authorization: `Basic ${btoa(`${this.cfg.serverKey}:`)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: deviceId() }),
    }) as { token?: string };
    if (!body.token) throw new ServerError('Sign-in failed', 401);
    this.token = body.token;
  }

  private async authed(path: string, method: string, body?: unknown, token = this.token): Promise<Record<string, unknown>> {
    const call = (tk: string) => this.request(path, {
      method, headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }) as Promise<Record<string, unknown>>;
    if (token !== this.token) return call(token);
    if (!this.token) await this.signIn();
    try { return await call(this.token); }
    catch (e) { if (e instanceof ServerError && e.status === 401) { await this.signIn(); return call(this.token); } throw e; }
  }

  /** The recovery code already saved for this account, if any. */
  async recoveryCode(): Promise<string | null> {
    const acc = await this.authed('/v2/account', 'GET') as { custom_id?: string };
    return acc.custom_id ? normalizeRecoveryCode(acc.custom_id) : null;
  }

  /** Save a new recovery code for this account. Any earlier code stops working. */
  async createRecoveryCode(): Promise<string> {
    const code = newRecoveryCode();
    await this.authed('/v2/account/link/custom', 'POST', { id: code });
    return code;
  }

  /**
   * Bring an account onto this device with its recovery code. The device gets a fresh id tied to the recovered
   * account, so from then on it signs in as usual and keeps working even if the code is replaced later.
   * Nothing on this device changes unless every step succeeds.
   */
  async restore(raw: string): Promise<void> {
    const code = normalizeRecoveryCode(raw);
    if (!code) throw new ServerError('That is not a recovery code', 400);
    let token: string | undefined;
    try {
      token = (await this.request('/v2/account/authenticate/custom?create=false', {
        method: 'POST',
        headers: { Authorization: `Basic ${btoa(`${this.cfg.serverKey}:`)}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: code }),
      }) as { token?: string }).token;
    } catch (e) {
      if (e instanceof ServerError && !e.network && e.status !== 429) throw new ServerError('No account has that recovery code', 404);
      throw e;
    }
    if (!token) throw new ServerError('No account has that recovery code', 404);
    const id = freshDeviceId();
    await this.authed('/v2/account/link/device', 'POST', { id }, token);
    try { localStorage.setItem(DEVICE_KEY, id); } catch { throw new ServerError('This browser cannot save the account', 0); }
    this.token = token;
  }

  /** Call a server RPC. Re-signs in once if the session expired. */
  async rpc<T>(id: string, payload: unknown = {}): Promise<T> {
    if (!this.token) await this.signIn();
    const call = async () => {
      const body = await this.request(`/v2/rpc/${encodeURIComponent(id)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(JSON.stringify(payload)),
      }) as { payload?: string };
      return JSON.parse(body.payload ?? '{}') as T;
    };
    try {
      return await call();
    } catch (e) {
      if (e instanceof ServerError && e.status === 401) { await this.signIn(); return call(); }
      throw e;
    }
  }
}
