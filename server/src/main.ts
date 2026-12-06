/**
 * Nakama entry point. Nakama's JavaScript runtime looks up `InitModule` and every registered RPC by name in the
 * script's global scope, so these stay top-level function declarations (the build strips ES module syntax).
 */
import { handleArenaFight, handleArenaTargets, handleTrialBoard, setupOpsBoards } from './ops';
import { GameError, ownerIds, handleAct, handleLeaderboard, handleLoad, handleReset, setupLeaderboards } from './game';
import {
  handleAllianceCreate, handleAllianceJoin, handleAllianceLeave, handleAlliances, handleChatList, handleChatReport, handleChatSend, handleDev, handleRaid, handleScout, handleTargets,
  handlePurchaseWithBeacon, handleDeleteAccount,
} from './social';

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
  return wrap(logger, () => handlePurchaseWithBeacon(ctx, nk, payload, now, logger));
}
function rpcLeaderboard(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleLeaderboard(ctx, nk, payload));
}
function rpcReset(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleReset(ctx, nk, now));
}

function rpcTargets(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleTargets(ctx, nk, now));
}
function rpcScout(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleScout(ctx, nk, payload, now, logger));
}
function rpcRaid(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleRaid(ctx, nk, payload, now, logger));
}
function rpcAlliances(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleAlliances(ctx, nk, now, logger));
}
function rpcAllianceCreate(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleAllianceCreate(ctx, nk, payload, now, logger));
}
function rpcAllianceJoin(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleAllianceJoin(ctx, nk, payload, now, logger));
}
function rpcAllianceLeave(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleAllianceLeave(ctx, nk, now, logger));
}
function rpcChatList(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleChatList(ctx, nk, payload, now));
}
function rpcChatSend(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleChatSend(ctx, nk, payload, now));
}
function rpcChatReport(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleChatReport(ctx, nk, payload, now));
}

function rpcDeleteAccount(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleDeleteAccount(ctx, nk, payload, logger));
}
function rpcDev(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleDev(ctx, nk, payload, now, logger));
}

function rpcArenaTargets(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleArenaTargets(ctx, nk, now));
}
function rpcArenaFight(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleArenaFight(ctx, nk, payload, now, logger));
}
function rpcTrialBoard(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleTrialBoard(ctx, nk, now));
}

export function InitModule(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, initializer: nkruntime.Initializer) {
  logger.info('Owner accounts configured: ' + ownerIds(ctx).length);
  setupLeaderboards(nk, logger);
  setupOpsBoards(nk, logger);
  initializer.registerRpc('ad_load', rpcLoad);
  initializer.registerRpc('ad_act', rpcAct);
  initializer.registerRpc('ad_purchase', rpcPurchase);
  initializer.registerRpc('ad_leaderboard', rpcLeaderboard);
  initializer.registerRpc('ad_reset', rpcReset);
  initializer.registerRpc('ad_targets', rpcTargets);
  initializer.registerRpc('ad_scout', rpcScout);
  initializer.registerRpc('ad_raid', rpcRaid);
  initializer.registerRpc('ad_alliances', rpcAlliances);
  initializer.registerRpc('ad_alliance_create', rpcAllianceCreate);
  initializer.registerRpc('ad_alliance_join', rpcAllianceJoin);
  initializer.registerRpc('ad_alliance_leave', rpcAllianceLeave);
  initializer.registerRpc('ad_chat_list', rpcChatList);
  initializer.registerRpc('ad_chat_send', rpcChatSend);
  initializer.registerRpc('ad_chat_report', rpcChatReport);
  initializer.registerRpc('ad_dev', rpcDev);
  initializer.registerRpc('ad_delete_account', rpcDeleteAccount);
  initializer.registerRpc('ad_arena_targets', rpcArenaTargets);
  initializer.registerRpc('ad_arena_fight', rpcArenaFight);
  initializer.registerRpc('ad_trial_board', rpcTrialBoard);
  logger.info('Abysmal Dominion module loaded');
}
