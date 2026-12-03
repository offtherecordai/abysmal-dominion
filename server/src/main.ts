/**
 * Nakama entry point. Nakama's JavaScript runtime looks up `InitModule` and every registered RPC by name in the
 * script's global scope, so these stay top-level function declarations (the build strips ES module syntax).
 */
import { GameError, handleAct, handleLeaderboard, handleLoad, handlePurchase, handleReset, setupLeaderboards } from './game';

const now = () => Date.now();

function wrap(logger: nkruntime.Logger, fn: () => unknown): string {
  try {
    return JSON.stringify(fn());
  } catch (e) {
    if (e instanceof GameError) throw { message: e.message, code: e.code };
    logger.error('rpc failed: %v', e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e));
    throw { message: 'Server error', code: 13 };
  }
}

function rpcLoad(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleLoad(ctx, nk, now, logger));
}
function rpcAct(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleAct(ctx, nk, payload, now, logger));
}
function rpcPurchase(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handlePurchase(ctx, nk, payload, now, logger));
}
function rpcLeaderboard(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleLeaderboard(ctx, nk, payload));
}
function rpcReset(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleReset(ctx, nk, now));
}

export function InitModule(_ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, initializer: nkruntime.Initializer) {
  setupLeaderboards(nk, logger);
  initializer.registerRpc('ad_load', rpcLoad);
  initializer.registerRpc('ad_act', rpcAct);
  initializer.registerRpc('ad_purchase', rpcPurchase);
  initializer.registerRpc('ad_leaderboard', rpcLeaderboard);
  initializer.registerRpc('ad_reset', rpcReset);
  logger.info('Abysmal Dominion module loaded');
}
