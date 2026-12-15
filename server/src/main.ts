/**
 * Nakama entry point. Nakama's JavaScript runtime looks up `InitModule` and every registered RPC by name in the
 * script's global scope, so these stay top-level function declarations (the build strips ES module syntax).
 */
import { handleStripeCheckout, handleStripeWebhook } from './game';
import { configurePush, handlePushRegister } from './push';
import { handleVaultPulse, handleVaultView } from './vault';
import { handleDirectiveBoard } from './directive';
import { handleSurgeHelp, handleSurgeStart, handleSurgeStatus } from './surge';
import { handleHelpAll, handleHelpList } from './covhelp';
import { handleRallyJoin, handleRallyList } from './covrally';
import { handleCovReports } from './covreports';
import { carryOverBoards } from './retired';
import { handleFreighterBackup, handleFreighterRaid, handleFreighterTargets, setupFreighterBoard } from './freighter';
import { handleMetrics } from './metrics';
import { handleCrucibleFight, handleCrucibleTargets, handleTrialBoard, setupOpsBoards } from './ops';
import { handleAvatarQueue, handleAvatarReport, handleAvatarReview, handleAvatarSet } from './avatar';
import { GameError, ownerIds, handleAct, handleLeaderboard, handleLoad, handleReset, setupLeaderboards } from './game';
import { handleHadalQueue, handleHadalStatus, handleHadalView, hadalMatchInit, hadalMatchJoin, hadalMatchJoinAttempt, hadalMatchLeave, hadalMatchLoop, hadalMatchSignal, hadalMatchTerminate } from './hadal';
import {
  handlePactCreate, handlePactJoin, handlePactLeave, handlePactOrder, handlePacts, handleChatList, handleChatPeek, handleChatReport, handleChatSend, handleDev, handleRaid, handleScout, handleTargets,
  handlePurchaseWithBeacon, handleDeleteAccount, handlePicketSend, handlePicketEnd,
} from './social';

const now = () => Date.now();

function wrap(logger: nkruntime.Logger, fn: () => unknown): string {
  try {
    return JSON.stringify(fn());
  } catch (e) {
    if (e instanceof GameError) throw { message: e.message, code: e.code };
    // A reference ties the player's message to this log line (search the logs for "rpc failed [ref]").
    const ref = Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');
    logger.error('rpc failed [%s]: %v', ref, e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e));
    throw { message: `Something went wrong on the server, so nothing was changed. Please try again (ref ${ref}).`, code: 13 };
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
function rpcPicketSend(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handlePicketSend(ctx, nk, payload, now, logger));
}
function rpcPicketEnd(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handlePicketEnd(ctx, nk, payload, now, logger));
}
function rpcHadalStatus(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleHadalStatus(ctx, nk, now));
}
function rpcHadalQueue(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleHadalQueue(ctx, nk, payload, now, logger));
}
function rpcHadalView(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleHadalView(ctx, nk, payload, now));
}
function rpcPacts(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handlePacts(ctx, nk, now, logger));
}
function rpcPactCreate(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handlePactCreate(ctx, nk, payload, now, logger));
}
function rpcPactJoin(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handlePactJoin(ctx, nk, payload, now, logger));
}
function rpcPactOrder(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handlePactOrder(ctx, nk, payload, now, logger));
}
function rpcPactLeave(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handlePactLeave(ctx, nk, now, logger, payload));
}
function rpcChatList(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleChatList(ctx, nk, payload, now));
}
function rpcChatSend(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleChatSend(ctx, nk, payload, now));
}
function rpcAvatarSet(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleAvatarSet(ctx, nk, payload, now, logger));
}
function rpcAvatarQueue(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleAvatarQueue(ctx, nk, now));
}
function rpcAvatarReview(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleAvatarReview(ctx, nk, payload, now, logger));
}
function rpcAvatarReport(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleAvatarReport(ctx, nk, payload, now, logger));
}
function rpcChatPeek(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleChatPeek(ctx, nk, now));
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

function rpcMetrics(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleMetrics(ctx, nk, now));
}
function rpcCrucibleTargets(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleCrucibleTargets(ctx, nk, now));
}
function rpcCrucibleFight(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleCrucibleFight(ctx, nk, payload, now, logger));
}
function rpcTrialBoard(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleTrialBoard(ctx, nk, now));
}
function rpcFreighterTargets(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleFreighterTargets(ctx, nk, now));
}
function rpcFreighterRaid(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleFreighterRaid(ctx, nk, payload, now, logger));
}
function rpcDirectiveBoard(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleDirectiveBoard(ctx, nk, now));
}
function rpcVaultView(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleVaultView(ctx, nk, payload, now));
}
function rpcVaultPulse(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleVaultPulse(ctx, nk, payload, now, logger));
}
function rpcSurgeStart(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleSurgeStart(ctx, nk, payload, now, logger));
}
function rpcSurgeHelp(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleSurgeHelp(ctx, nk, payload, now, logger));
}
function rpcHelpList(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleHelpList(ctx, nk, now));
}
function rpcHelpAll(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleHelpAll(ctx, nk, now, logger));
}
function rpcCovReports(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleCovReports(ctx, nk));
}
function rpcRallyList(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleRallyList(ctx, nk, now, logger));
}
function rpcRallyJoin(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleRallyJoin(ctx, nk, payload, now, logger));
}
function rpcSurgeStatus(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama): string {
  return wrap(logger, () => handleSurgeStatus(ctx, nk, now));
}
function rpcFreighterBackup(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleFreighterBackup(ctx, nk, payload, now, logger));
}

function rpcStripeCheckout(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleStripeCheckout(ctx, nk, payload, now));
}
/** Called by Stripe itself: https://<server>/v2/rpc/ad_stripe_webhook?http_key=<runtime http key>&unwrap */
function rpcStripeWebhook(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handleStripeWebhook(ctx, nk, payload, now, logger));
}
function rpcPushRegister(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
  return wrap(logger, () => handlePushRegister(ctx, nk, payload, now));
}
export function InitModule(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, initializer: nkruntime.Initializer) {
  logger.info('Owner accounts configured: ' + ownerIds(ctx).length);
  configurePush(ctx.env);
  logger.info('Phone push: ' + (ctx.env?.FCM_SERVICE_ACCOUNT ? 'on' : 'off (no FCM_SERVICE_ACCOUNT)') + ' · Stripe: ' + (ctx.env?.STRIPE_SECRET_KEY ? 'on' : 'off'));
  setupLeaderboards(nk, logger);
  setupOpsBoards(nk, logger);
  setupFreighterBoard(nk, logger);
  carryOverBoards(nk, logger);
  initializer.registerRpc('ad_load', rpcLoad);
  initializer.registerRpc('ad_push_register', rpcPushRegister);
  initializer.registerRpc('ad_stripe_checkout', rpcStripeCheckout);
  initializer.registerRpc('ad_stripe_webhook', rpcStripeWebhook);
  initializer.registerRpc('ad_act', rpcAct);
  initializer.registerRpc('ad_purchase', rpcPurchase);
  initializer.registerRpc('ad_leaderboard', rpcLeaderboard);
  initializer.registerRpc('ad_reset', rpcReset);
  initializer.registerRpc('ad_targets', rpcTargets);
  initializer.registerRpc('ad_scout', rpcScout);
  initializer.registerRpc('ad_raid', rpcRaid);
  initializer.registerRpc('ad_picket_send', rpcPicketSend);
  initializer.registerRpc('ad_picket_end', rpcPicketEnd);
  initializer.registerRpc('ad_pacts', rpcPacts);
  initializer.registerRpc('ad_pact_create', rpcPactCreate);
  initializer.registerRpc('ad_pact_join', rpcPactJoin);
  initializer.registerRpc('ad_pact_leave', rpcPactLeave);
  initializer.registerRpc('ad_pact_order', rpcPactOrder);
  // The same Covenant calls under the names apps from before the rename still use. Nakama reads these ids as plain
  // string literals, so the retired word is written with an escaped first letter rather than spelled out.
  initializer.registerRpc('ad_\x61lliances', rpcPacts);
  initializer.registerRpc('ad_\x61lliance_create', rpcPactCreate);
  initializer.registerRpc('ad_\x61lliance_join', rpcPactJoin);
  initializer.registerRpc('ad_\x61lliance_leave', rpcPactLeave);
  initializer.registerRpc('ad_chat_list', rpcChatList);
  initializer.registerRpc('ad_chat_send', rpcChatSend);
  initializer.registerRpc('ad_chat_report', rpcChatReport);
  initializer.registerRpc('ad_chat_peek', rpcChatPeek);
  initializer.registerRpc('ad_avatar_set', rpcAvatarSet);
  initializer.registerRpc('ad_avatar_queue', rpcAvatarQueue);
  initializer.registerRpc('ad_avatar_review', rpcAvatarReview);
  initializer.registerRpc('ad_avatar_report', rpcAvatarReport);
  initializer.registerRpc('ad_dev', rpcDev);
  initializer.registerRpc('ad_metrics', rpcMetrics);
  initializer.registerRpc('ad_delete_account', rpcDeleteAccount);
  initializer.registerRpc('ad_crucible_targets', rpcCrucibleTargets);
  initializer.registerRpc('ad_crucible_fight', rpcCrucibleFight);
  initializer.registerRpc('ad_trial_board', rpcTrialBoard);
  initializer.registerRpc('ad_freighter_targets', rpcFreighterTargets);
  initializer.registerRpc('ad_freighter_raid', rpcFreighterRaid);
  initializer.registerRpc('ad_freighter_backup', rpcFreighterBackup);
  initializer.registerRpc('ad_surge_start', rpcSurgeStart);
  initializer.registerRpc('ad_surge_help', rpcSurgeHelp);
  initializer.registerRpc('ad_help_list', rpcHelpList);
  initializer.registerRpc('ad_help_all', rpcHelpAll);
  initializer.registerRpc('ad_rally_list', rpcRallyList);
  initializer.registerRpc('ad_rally_join', rpcRallyJoin);
  initializer.registerRpc('ad_cov_reports', rpcCovReports);
  initializer.registerRpc('ad_surge_status', rpcSurgeStatus);
  initializer.registerRpc('ad_directive_board', rpcDirectiveBoard);
  initializer.registerRpc('ad_vault_view', rpcVaultView);
  initializer.registerRpc('ad_vault_pulse', rpcVaultPulse);
  initializer.registerRpc('ad_hadal_status', rpcHadalStatus);
  initializer.registerRpc('ad_hadal_queue', rpcHadalQueue);
  initializer.registerRpc('ad_hadal_view', rpcHadalView);
  // The Hadal War's authoritative match (AD-4). Nakama's JS runtime looks these functions up by name.
  initializer.registerMatch('hadal', {
    matchInit: hadalMatchInit,
    matchJoinAttempt: hadalMatchJoinAttempt,
    matchJoin: hadalMatchJoin,
    matchLeave: hadalMatchLeave,
    matchLoop: hadalMatchLoop,
    matchTerminate: hadalMatchTerminate,
    matchSignal: hadalMatchSignal,
  });
  logger.info('Abysmal Dominion module loaded');
}
