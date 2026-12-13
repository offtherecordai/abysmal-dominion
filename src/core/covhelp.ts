/**
 * REAL COVENANT HELP (online). Every Covenant has one help board on the game server (server/src/covhelp.ts). When a
 * member taps Help on a construction, research or repair timer, the server posts that timer to the board from the
 * member's own save (nothing the client sends can forge it). Other members see the open requests; Help All shaves
 * each requester's real timer by max(1 minute, 1% of what is left), up to the requester's help limit
 * (6 + 2 per Covenant Hall level), and earns the helper Honor, within their own daily assist cap.
 *
 * This module is pure: the board rules and the save changes. The server does the storage and the fan-out; the
 * offline sandbox keeps its NPC helpers (core/actions.ts processHelps), which never run for a real Covenant.
 */
import { BUILDINGS, type BuildingId } from '../data/buildings';
import { RESEARCH_BY_ID } from '../data/research';
import { ASSISTS_PER_DAY, HONOR_PER_ASSIST } from '../data/covenant';
import { maxHelps } from './actions';
import { teamCredit } from './covenant';
import { DAY, log, type GameState, type QueueItem } from './state';

export interface HelpRequest {
  /** `${userId}:${queueId}` */ id: string;
  userId: string; name: string;
  kind: 'build' | 'research' | 'repair'; label: string;
  queueId: string; startAt: number; endAt: number;
  helps: number; maxHelps: number; helpers: string[];
}
export interface HelpBoard { reqs: HelpRequest[] }
export const emptyBoard = (): HelpBoard => ({ reqs: [] });
/** A request as one helper sees it. */
export interface HelpView { id: string; name: string; kind: HelpRequest['kind']; label: string; endAt: number; helps: number; maxHelps: number }

const MIN = 60_000;
const askedQueues = (s: GameState): QueueItem[] => [...s.queues.build, s.queues.research, s.queues.repair].filter((q): q is QueueItem => !!q && !!q.helpRequested && q.kind !== 'train');
function labelOf(q: QueueItem): string {
  if (q.kind === 'build') { const b = BUILDINGS[q.building as BuildingId]; return `${b?.name ?? 'Construction'} → Lv ${q.amount}`; }
  if (q.kind === 'research') return `${RESEARCH_BY_ID[q.target]?.name ?? 'Research'} Lv ${q.amount}`;
  return `Repairing ${q.amount} damaged subs`;
}
const kindOf = (q: QueueItem): HelpRequest['kind'] => (q.kind === 'build' ? 'build' : q.kind === 'research' ? 'research' : 'repair');

/**
 * Bring one member's requests on the board in line with their save: post timers they asked help for, update end
 * times (finished early, sped up), drop ones that ended. Also clears anything expired or fully helped. Returns
 * whether the board changed and which requests are new.
 */
export function syncMember(board: HelpBoard, s: GameState, userId: string, name: string, now: number): { changed: boolean; added: HelpRequest[] } {
  const before = JSON.stringify(board.reqs);
  const mine = new Map(board.reqs.filter((r) => r.userId === userId).map((r) => [r.queueId, r]));
  const others = board.reqs.filter((r) => r.userId !== userId);
  const added: HelpRequest[] = [], kept: HelpRequest[] = [];
  const cap = maxHelps(s);
  for (const q of askedQueues(s)) {
    if (q.endAt <= now) continue;
    const old = mine.get(q.id);
    const r: HelpRequest = old ? { ...old, name, endAt: q.endAt, maxHelps: cap, helps: Math.max(old.helps, q.helpsReceived ?? 0) }
      : { id: `${userId}:${q.id}`, userId, name, kind: kindOf(q), label: labelOf(q), queueId: q.id, startAt: q.startAt, endAt: q.endAt, helps: q.helpsReceived ?? 0, maxHelps: cap, helpers: [] };
    if (!old) added.push(r);
    kept.push(r);
  }
  board.reqs = [...others, ...kept].filter((r) => r.endAt > now && r.helps < r.maxHelps).slice(-200);
  return { changed: JSON.stringify(board.reqs) !== before, added };
}
/** Requests this helper can answer: not their own, not helped by them yet, still open. */
export function openFor(board: HelpBoard, helperId: string, now: number): HelpRequest[] {
  return board.reqs.filter((r) => r.userId !== helperId && !r.helpers.includes(helperId) && r.helps < r.maxHelps && r.endAt > now);
}
export const viewOf = (r: HelpRequest): HelpView => ({ id: r.id, name: r.name, kind: r.kind, label: r.label, endAt: r.endAt, helps: r.helps, maxHelps: r.maxHelps });

/** Assists this commander may still give today (shared with the offline counter). */
export function assistsLeftToday(s: GameState): number {
  const a = s.covenant.assist, today = Math.floor(s.now / DAY);
  return ASSISTS_PER_DAY - (a.day === today ? a.count : 0);
}
/** The requester's side: one help on their timer. Returns the milliseconds shaved (0 if the timer is gone or full). */
export function receiveHelp(s: GameState, queueId: string, from: string): number {
  const q = askedQueues(s).find((x) => x.id === queueId);
  if (!q || q.endAt <= s.now || (q.helpsReceived ?? 0) >= maxHelps(s)) return 0;
  const left = q.endAt - s.now, cut = Math.min(left, Math.max(MIN, left * 0.01));
  q.endAt -= cut; q.helpsReceived = (q.helpsReceived ?? 0) + 1;
  log(s, `🤝 ${from} helped: ${labelOf(q)} −${Math.round(cut / 1000)}s.`);
  return cut;
}
/** The helper's side: count `n` assists today and pay their Honor. */
export function creditHelper(s: GameState, n: number) {
  if (n <= 0) return;
  const c = s.covenant, today = Math.floor(s.now / DAY);
  if (c.assist.day !== today) c.assist = { day: today, count: 0, helped: c.assist.helped.slice(-60) };
  c.assist.count += n;
  c.honor += n * HONOR_PER_ASSIST; teamCredit(s, 'honor', n * HONOR_PER_ASSIST);
  log(s, `Helped ${n} Covenant member${n === 1 ? '' : 's'}: +${n * HONOR_PER_ASSIST} Honor.`);
}
