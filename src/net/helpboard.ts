/**
 * The real Covenant's help board as this client last saw it (server/src/covhelp.ts): open requests from other
 * members and the assists left today. Refreshed on the Dome / Covenant screens, on a live "help" hint and after
 * Help All. Offline (no real Covenant) the NPC sandbox in core/covenant.ts is used instead.
 */
import type { HelpView } from '../core/covhelp';
import type { GameState } from '../core/state';

let board: { requests: HelpView[]; assistsLeft: number; at: number } = { requests: [], assistsLeft: 0, at: 0 };
export function setHelpBoard(r: { requests: HelpView[]; assistsLeft?: number }, at = Date.now()) {
  board = { requests: r.requests ?? [], assistsLeft: r.assistsLeft ?? board.assistsLeft, at };
}
export const helpBoard = () => board;
/** Is this commander in a real (server) Covenant, so help goes through the board? */
export const realHelp = (s: GameState) => !!s.pact?.id;
/** Open requests still answerable today, for the chip and the tab pip. */
export const realHelpCount = (s: GameState) => (realHelp(s) ? Math.min(board.assistsLeft, board.requests.filter((r) => r.endAt > s.now && r.helps < r.maxHelps).length) : 0);

/** The real Covenant's shared battle-report archive (server/src/covreports.ts), newest first. */
export interface CovReportView { id: string; name: string; kind: string; title: string; won: boolean; at: number; power: number; enemy: number; lost: number; allies?: number }
let archive: { reports: CovReportView[]; at: number } = { reports: [], at: 0 };
export function setCovReports(r: { reports?: CovReportView[] }, at = Date.now()) { archive = { reports: r.reports ?? [], at }; }
export const covReports = () => archive;

/** The real Covenant's rally board as this client last saw it (server/src/covrally.ts). */
import type { RallyView } from '../core/covrally';
let rallies: { open: RallyView[]; recent: RallyView[]; at: number } = { open: [], recent: [], at: 0 };
export function setRallyBoard(r: { open?: RallyView[]; recent?: RallyView[] }, at = Date.now()) { rallies = { open: r.open ?? [], recent: r.recent ?? [], at }; }
export const rallyBoard = () => rallies;
