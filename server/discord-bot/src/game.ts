/**
 * Read-only access to the game server. The bot runs next to Nakama on the same machine and calls server RPCs with
 * Nakama's HTTP key (no player account involved); nothing here can change a player's game.
 */
export interface BoardRow { rank: number; name: string; value: number }
export interface PublicStats { commanders: number; covenants: number; covenantsCapped: boolean }

export class GameClient {
  constructor(private readonly url: string, private readonly httpKey: string, private readonly fetchFn: typeof fetch = fetch) {}

  private async rpc<T>(id: string, payload: unknown): Promise<T> {
    const u = `${this.url}/v2/rpc/${id}?http_key=${encodeURIComponent(this.httpKey)}&unwrap`;
    const r = await this.fetchFn(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`game server answered ${r.status}`);
    return (await r.json()) as T;
  }

  async leaderboard(board: 'power' | 'obelisk'): Promise<BoardRow[]> {
    const r = await this.rpc<{ rows?: BoardRow[] }>('ad_leaderboard', { board });
    return (r.rows ?? []).map(({ rank, name, value }) => ({ rank, name, value }));
  }
  stats(): Promise<PublicStats> { return this.rpc<PublicStats>('ad_public_stats', {}); }

  /** True when Nakama answers its health check. */
  async healthy(): Promise<boolean> {
    try { return (await this.fetchFn(`${this.url}/healthcheck`, { signal: AbortSignal.timeout(8_000) })).ok; } catch { return false; }
  }
}

const fmt = (n: number) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}K` : n.toLocaleString('en-US');
export const BOARD_LABEL = { power: 'Power', obelisk: 'Obelisk level' } as const;

/** A leaderboard as Discord text: medals for the top three. Names are escaped so nobody can inject markdown or pings. */
export function boardText(rows: BoardRow[], board: 'power' | 'obelisk'): string {
  if (!rows.length) return 'No commanders on this board yet.';
  const medal = ['🥇', '🥈', '🥉'];
  return rows.slice(0, 10).map((r, i) => `${medal[i] ?? `\`${String(r.rank).padStart(2)}\``} **${escapeMd(r.name)}** · ${fmt(r.value)} ${board === 'power' ? 'power' : ''}`.trimEnd()).join('\n');
}

export function escapeMd(s: string): string {
  // Inside a line, only these change formatting ([ ] would allow masked links); @ is broken so it can never ping.
  return s.replace(/[\\*_`~|[\]]/g, '\\$&').replace(/@/g, '@\u200b');
}
