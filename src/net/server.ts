/**
 * Minimal Nakama REST client (device sign-in + RPC). Uses fetch only, so there is no SDK dependency.
 * The server key is not a secret — it only identifies the game to the server; every RPC needs a player session token.
 */
export interface ServerConfig { url: string; serverKey: string }

export class ServerError extends Error {
  constructor(message: string, readonly status: number, readonly network = false) { super(message); }
}

const DEVICE_KEY = 'abysmal-dominion.device';

/** Server mode is on when the build sets VITE_SERVER_URL, or a tester opens the game with ?server=<url>. */
export function serverConfig(params: URLSearchParams, env: { VITE_SERVER_URL?: string; VITE_SERVER_KEY?: string }): ServerConfig | null {
  if (params.has('offline')) return null;
  const raw = params.get('server') ?? env.VITE_SERVER_URL;
  if (!raw) return null;
  const url = raw === '/' || raw === 'same-origin' ? '' : raw.replace(/\/+$/, '');
  return { url, serverKey: env.VITE_SERVER_KEY || 'defaultkey' };
}

function deviceId(): string {
  try {
    const have = localStorage.getItem(DEVICE_KEY);
    if (have && have.length >= 10) return have;
    const id = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`);
    localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return `ephemeral-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }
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
    let res: Response;
    try {
      res = await this.fetchFn(this.cfg.url + path, init);
    } catch {
      throw new ServerError('Server unreachable', 0, true);
    }
    const text = await res.text();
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
