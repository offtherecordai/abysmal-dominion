/**
 * Live pushes over Nakama's realtime socket (the client listens in src/net/socket.ts), and phone pushes for the
 * players who opted in (server/src/push.ts). Every push is a hint to sync: the authoritative state still comes from
 * ad_load / ad_act, so a missed push only means the change shows at the next periodic sync.
 */
import { sendPush, type PushCategory } from './push';

export const LIVE = {
  /** sectors.ts: a dome in your sector moved. */ DOME_MOVED: 101,
  /** A message in your Covenant chat. */ COV_CHAT: 102,
  /** A Covenant member asked for help, donated to Covenant tech, or a Covenant gift arrived. */ COV_EVENT: 103,
  /** A hostile fleet is sailing at your dome. */ RAID_INCOMING: 105,
  /** A Covenant rally is mustering. */ RALLY: 106,
} as const;

/** One commander: a socket hint, plus a phone push in a category they opted into. */
export function notifyUser(nk: nkruntime.Nakama, userId: string, code: number, subject: string, content: Record<string, unknown>, push?: { cat: PushCategory; title: string; body: string }, logger?: nkruntime.Logger) {
  try { nk.notificationsSend([{ userId, subject, content, code, persistent: false }]); } catch (e) { logger?.warn('live notify failed: %v', String(e)); }
  if (push) sendPush(nk, userId, push.cat, push.title, push.body, logger);
}
/** Every member of a Covenant (Nakama group) except the sender. */
export function notifyCovenant(nk: nkruntime.Nakama, groupId: string, except: string, code: number, subject: string, content: Record<string, unknown>, push?: { cat: PushCategory; title: string; body: string }, logger?: nkruntime.Logger): number {
  let ids: string[] = [];
  try { ids = (nk.groupUsersList(groupId, 100, undefined).groupUsers ?? []).filter((u) => u.state <= 2).map((u) => u.user.userId).filter((id) => id !== except); } catch (e) { logger?.warn('covenant roster failed: %v', String(e)); return 0; }
  if (!ids.length) return 0;
  try { nk.notificationsSend(ids.map((userId) => ({ userId, subject, content, code, persistent: false }))); } catch (e) { logger?.warn('covenant notify failed: %v', String(e)); }
  if (push) for (const id of ids) sendPush(nk, id, push.cat, push.title, push.body, logger);
  return ids.length;
}
/**
 * A celebratory system line in a Covenant's chat, drawn as a cheer (a member unlocked an animated dome skin, reached the top of a
 * leaderboard, or claimed a big pack). Sent as the member, marked so the client draws it as a cheer.
 */
export function covenantCheer(nk: nkruntime.Nakama, userId: string, username: string, groupId: string, from: string, tag: string, text: string, logger?: nkruntime.Logger) {
  try { nk.channelMessageSend(nk.channelIdBuild(userId, groupId, 3), { text, name: from, tag, cheer: true }, userId, username, true); }
  catch (e) { logger?.warn('covenant cheer failed: %v', String(e)); }
}
/** The Covenant (Nakama group) a commander belongs to, if any. */
export function groupOf(nk: nkruntime.Nakama, userId: string): string | null {
  try { return (nk.userGroupsList(userId, 10).userGroups ?? []).find((g) => g.state <= 2)?.group.id ?? null; } catch { return null; }
}
