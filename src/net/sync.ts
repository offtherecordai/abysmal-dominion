/**
 * Keeps the browser's copy of the game in step with the server's authoritative copy.
 *
 * - Ordinary commands apply locally at once (instant UI) and are sent in small batches.
 * - When the server answers, its state replaces ours and any commands issued meanwhile are re-applied on top.
 * - Commands with random outcomes (recruits, battles) wait for the server so players see the real result.
 * - If the server is unreachable, commands queue and retry with backoff; the game keeps running locally.
 */
import { runCommand, type Command, type CommandResult } from '../core/commands';
import type { GameState } from '../core/state';
import { ServerError, type GameServer } from './server';

export type NetStatus = 'connecting' | 'online' | 'offline';
interface SyncResponse { state: GameState; serverNow: number; results?: CommandResult[]; purchase?: { ok: boolean; reason?: string; name?: string } }
interface Waiter { cmd: Command; resolve: (r: CommandResult) => void }

/** Waiters from authoritative() are not retried after a network failure (the player gets a clear error instead). */
const RANDOM_WAITS = new WeakSet<Waiter>();

/** What the player is told: the server's own message, never a raw script error. */
const detailOf = (e: unknown) => (e instanceof ServerError ? e.message : 'Server unreachable');

export interface SyncHooks {
  getState(): GameState;
  setState(s: GameState): void;
  onStatus(s: NetStatus, detail?: string): void;
  onRejected?(cmd: Command, reason: string): void;
}

/** Why a server-decided action (battles, recruiting, purchases) was refused while the connection is down. */
export const OFFLINE_REASON = 'Offline: this needs the game server';
export class SyncEngine {
  status: NetStatus = 'connecting';
  private pending: Waiter[] = [];
  private inflight = false;
  private retryMs = 2000;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastSync = 0;

  constructor(readonly server: GameServer, private readonly hooks: SyncHooks) {}

  private setStatus(s: NetStatus, detail?: string) { this.status = s; this.hooks.onStatus(s, detail); }

  /** Sign in and download the player's game. */
  async start(): Promise<boolean> {
    try {
      const r = await this.server.rpc<SyncResponse>('ad_load');
      this.adopt(r, []);
      this.setStatus('online');
      return true;
    } catch (e) {
      this.setStatus('offline', detailOf(e));
      this.schedule(this.retryMs);
      return false;
    }
  }

  get queued() { return this.pending.length; }

  /** Optimistic path: apply now, confirm later. */
  submit(cmd: Command): CommandResult {
    const r = runCommand(this.hooks.getState(), cmd);
    if (r.ok) { this.pending.push({ cmd, resolve: () => undefined }); this.schedule(150); }
    return r;
  }

  /** Authoritative path: the result comes from the server (falls back to local play when offline). */
  authoritative(cmd: Command): Promise<CommandResult> {
    if (this.status === 'offline') return Promise.resolve({ ok: false, reason: OFFLINE_REASON });
    return new Promise((resolve) => { const w = { cmd, resolve }; RANDOM_WAITS.add(w); this.pending.push(w); this.schedule(0); });
  }

  /** Real-money purchase: the receipt is verified and the goods delivered by the server. */
  async purchase(ref: string, provider: string, receipt: string): Promise<{ ok: boolean; reason?: string; name?: string }> {
    await this.drain();
    try {
      const r = await this.server.rpc<SyncResponse>('ad_purchase', { ref, provider, receipt });
      this.adopt(r, this.pending.map((w) => w.cmd));
      return r.purchase ?? { ok: false, reason: 'no response' };
    } catch (e) {
      return { ok: false, reason: e instanceof Error ? e.message : 'purchase failed' };
    }
  }

  /** Call any server RPC after queued commands are delivered; adopts the returned save if there is one. */
  async call<T>(id: string, payload: unknown = {}): Promise<T> {
    await this.drain();
    const r = await this.server.rpc<T & { state?: GameState; serverNow?: number }>(id, payload);
    if (r && r.state) this.adopt(r as unknown as SyncResponse, this.pending.map((w) => w.cmd));
    return r;
  }

  async leaderboard(board: string) {
    return this.server.rpc<{ board: string; rows: { rank: number; name: string; value: number; you: boolean }[]; you: { rank: number; name: string; value: number; you: boolean } | null }>('ad_leaderboard', { board });
  }

  /** Pull fresh server state periodically (incoming raids, offline progress) when nothing is queued. */
  tick(now: number, every = 60_000) {
    if (this.status === 'online' && !this.inflight && !this.pending.length && now - this.lastSync > every) this.schedule(0);
  }
  /** Sync now (something changed on the server: another commander's dome moved). */
  /** Try the server right now instead of waiting out the backoff (the player pressed "Retry now"). */
  async retryNow(): Promise<boolean> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.retryMs = 2000;
    await this.flush();
    return this.status === 'online';
  }
  poke() { if (this.status === 'online' && !this.inflight && !this.pending.length) this.schedule(0); }

  private schedule(ms: number) {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; void this.flush(); }, ms);
  }

  /** Send everything still waiting, e.g. before this device switches account. */
  settle() { return this.drain(); }

  private async drain() {
    for (let i = 0; i < 20 && (this.pending.length || this.inflight); i++) {
      if (!this.inflight) await this.flush(); else await new Promise((r) => setTimeout(r, 50));
      if (this.status === 'offline') break;
    }
  }

  private async flush(): Promise<void> {
    if (this.inflight) return;
    this.inflight = true;
    const batch = this.pending.splice(0, 40);
    try {
      const r = batch.length
        ? await this.server.rpc<SyncResponse>('ad_act', { cmds: batch.map((w) => w.cmd) })
        : await this.server.rpc<SyncResponse>('ad_load');
      this.adopt(r, this.pending.map((w) => w.cmd));
      batch.forEach((w, i) => {
        const res = r.results?.[i] ?? { ok: false, reason: 'No result' };
        if (!res.ok) this.hooks.onRejected?.(w.cmd, res.reason ?? 'Rejected');
        w.resolve(res);
      });
      this.retryMs = 2000;
      if (this.status !== 'online') this.setStatus('online');
    } catch (e) {
      const network = e instanceof ServerError ? e.network || e.status === 409 : true;
      if (network) {
        this.pending.unshift(...batch.filter((w) => !RANDOM_WAITS.has(w)));
        for (const w of batch) if (RANDOM_WAITS.has(w)) { RANDOM_WAITS.delete(w); w.resolve({ ok: false, reason: 'Server unreachable' }); }
        this.setStatus('offline', detailOf(e));
        this.retryMs = Math.min(60_000, this.retryMs * 2);
        this.inflight = false;
        this.schedule(this.retryMs);
        return;
      }
      // The server refused the batch outright (bad request): resync from scratch and report.
      for (const w of batch) { this.hooks.onRejected?.(w.cmd, e instanceof Error ? e.message : 'Rejected'); w.resolve({ ok: false, reason: e instanceof Error ? e.message : 'Rejected' }); }
      try {
        this.adopt(await this.server.rpc<SyncResponse>('ad_load'), this.pending.map((w) => w.cmd));
        this.retryMs = 2000;
        if (this.status !== 'online') this.setStatus('online');
      } catch (e2) {
        // Still no usable answer (server error, sign-in refused): keep trying with backoff instead of going quiet.
        this.setStatus('offline', detailOf(e2));
        this.retryMs = Math.min(60_000, this.retryMs * 2);
        this.inflight = false;
        this.schedule(this.retryMs);
        return;
      }
    } finally {
      this.inflight = false;
    }
    if (this.pending.length) this.schedule(0);
  }

  /** Replace local state with the server's and replay commands the server has not seen yet. */
  private adopt(r: SyncResponse, replay: Command[]) {
    const s = r?.state;
    // A reply without a save (an empty body, a proxy's error page) must never replace the game in memory.
    if (!s || typeof s !== 'object' || !s.resources || !Array.isArray(s.marches)) throw new ServerError('Unexpected reply from the server', 0, true);
    for (const c of replay) runCommand(s, c);
    this.hooks.setState(s);
    this.lastSync = Date.now();
  }
}

