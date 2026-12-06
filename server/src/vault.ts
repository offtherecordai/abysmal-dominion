/**
 * The Dome Observation Vault on the game server: inspect another commander's Vault, and send one Sonar Pulse /
 * Commendation a day to it (both saves gain the small gift in one write). Rules in src/core/systems/pressureVault.ts.
 */
import * as Vt from '../../src/core/systems/pressureVault';
import type { VaultState } from '../../src/core/systems/state';
import { GameError, boardName, loadState, transact, type SyncResponse } from './game';

const PERMISSION = 7;
const requireUser = (ctx: nkruntime.Context) => { if (!ctx.userId) throw new GameError('Sign in first', PERMISSION); return ctx.userId; };
const isUserId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
function parse<T>(payload: string): T {
  try { const v = JSON.parse(payload || '{}'); return (v && typeof v === 'object' ? v : {}) as T; } catch { throw new GameError('Invalid request'); }
}
export interface VaultView { id: string; name: string; tag: string; vault: VaultState; rating: number; pinged: boolean }
export function handleVaultView(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number): VaultView {
  const me = requireUser(ctx);
  const req = parse<{ target?: unknown }>(payload);
  if (!isUserId(req.target)) throw new GameError('Pick a commander');
  const t = now(), s = loadState(nk, req.target, t, true)?.state;
  if (!s) throw new GameError('Commander not found');
  const mine = loadState(nk, me, t, true)?.state;
  const v = Vt.vault(s);
  // Only what the Vault shows: the layout, its rating and commendations (no purchases or daily sends).
  const pub: VaultState = { sectors: v.sectors, pads: [...v.pads], owned: [], day: -1, sent: [], got: v.got, log: [] };
  const day = Math.floor(t / 86_400_000);
  return { id: req.target, name: boardName(s, req.target), tag: s.pact?.tag ?? '', vault: pub, rating: Vt.rating(v), pinged: !!mine && mine.systems?.vault?.day === day && (mine.systems.vault.sent ?? []).includes(req.target) };
}
export function handleVaultPulse(ctx: nkruntime.Context, nk: nkruntime.Nakama, payload: string, now: () => number, logger?: nkruntime.Logger): SyncResponse & { result: { ok: boolean; reason?: string } } {
  const me = requireUser(ctx);
  const req = parse<{ target?: unknown }>(payload);
  if (!isUserId(req.target) || req.target === me) throw new GameError('Pick a commander');
  const target = req.target;
  const { state, out } = transact(nk, ctx, now, (s, tx) => {
    const other = tx.other(target);
    if (!other) return { ok: false as const, reason: 'Commander not found' };
    const r = Vt.sendPulse(s, target);
    if (r.ok) Vt.receivePulse(other, boardName(s, me));
    return r;
  }, logger);
  const o = out as { ok: boolean; reason?: string };
  return { state, serverNow: state.now, result: o.ok ? { ok: true } : { ok: false, reason: o.reason } };
}
