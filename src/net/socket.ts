/**
 * Live pushes from the game server. Opens Nakama's realtime socket only to listen for notifications: when another
 * commander's dome in this sector teleports (code 101, sent by server/src/sectors.ts), the game syncs at once, so
 * the dome leaves its old coordinate and appears on its new one without waiting for the next periodic sync.
 * If the socket cannot connect, nothing breaks: the periodic sync still brings the same update a little later.
 */
import type { GameServer } from './server';

export const DOME_MOVED = 101;
export interface DomeMoved { id: string; name: string; tag: string; from: { X: number; Y: number } | null; to: { X: number; Y: number }; /** Only the name or tag changed. */ renamed?: boolean }

/** Pull the dome moves out of one socket message (Nakama's JSON envelope: `{ notifications: { notifications: [...] } }`). */
export function domeMoves(raw: string): DomeMoved[] {
  try {
    const list = (JSON.parse(raw) as { notifications?: { notifications?: { code?: number; content?: string | Record<string, unknown> }[] } }).notifications?.notifications ?? [];
    return list.filter((n) => Number(n.code) === DOME_MOVED).flatMap((n) => {
      const c = (typeof n.content === 'string' ? JSON.parse(n.content) : n.content) as Partial<DomeMoved> | undefined;
      return c && c.to && Number.isInteger(c.to.X) && Number.isInteger(c.to.Y) ? [{ id: String(c.id ?? ''), name: String(c.name ?? 'Commander'), tag: String(c.tag ?? ''), from: c.from ?? null, to: c.to, renamed: !!c.renamed }] : [];
    });
  } catch { return []; }
}

/** Every other live hint (Covenant chat, Covenant activity, an incoming raid, a rally): code and content. */
export interface LiveHint { code: number; content: Record<string, unknown> }
export const LIVE = { COV_CHAT: 102, COV_EVENT: 103, RAID_INCOMING: 105, RALLY: 106 } as const;
export function liveHints(raw: string): LiveHint[] {
  try {
    const list = (JSON.parse(raw) as { notifications?: { notifications?: { code?: number; content?: string | Record<string, unknown> }[] } }).notifications?.notifications ?? [];
    return list.filter((n) => Number(n.code) > DOME_MOVED && Number(n.code) < 200).map((n) => ({ code: Number(n.code), content: (typeof n.content === 'string' ? JSON.parse(n.content) : n.content) ?? {} }));
  } catch { return []; }
}
/** `http(s)://host` (or '' for same origin) to the socket address. */
export function socketUrl(base: string, token: string, origin = globalThis.location?.origin ?? ''): string {
  const http = base || origin;
  return `${http.replace(/^http/, 'ws')}/ws?lang=en&status=false&format=json&token=${encodeURIComponent(token)}`;
}

/** Listen for dome moves. Reconnects with backoff; returns a function that stops listening. */
export function listenForMoves(server: GameServer, onMove: (m: DomeMoved) => void, onLive?: (h: LiveHint) => void, onState?: (open: boolean) => void): () => void {
  let ws: WebSocket | null = null, stopped = false, wait = 2000, timer: ReturnType<typeof setTimeout> | null = null;
  const open = () => {
    if (stopped || typeof WebSocket === 'undefined') return;
    const token = server.sessionToken;
    if (!token) { timer = setTimeout(open, 3000); return; }
    try { ws = new WebSocket(socketUrl(server.cfg.url, token)); } catch { timer = setTimeout(open, wait = Math.min(60_000, wait * 2)); return; }
    ws.onopen = () => { wait = 2000; onState?.(true); };
    ws.onmessage = (ev) => { if (typeof ev.data !== 'string') return; for (const m of domeMoves(ev.data)) onMove(m); if (onLive) for (const h of liveHints(ev.data)) onLive(h); };
    ws.onclose = () => { ws = null; onState?.(false); if (!stopped) timer = setTimeout(open, wait = Math.min(60_000, wait * 2)); };
    ws.onerror = () => { try { ws?.close(); } catch { /* already closed */ } };
  };
  open();
  return () => { stopped = true; if (timer) clearTimeout(timer); try { ws?.close(); } catch { /* ignore */ } };
}
