import type { Squad } from '../data/troops';
import { emptySquad, TROOP_CLASSES } from '../data/troops';
import type { Grant } from '../monetization/catalog';
import type { BattleReport } from './combat';
import { uid, type GameState } from './state';

export type ReportKind = 'hunt' | 'rally' | 'assault' | 'intel' | 'sublevel' | 'raid' | 'bounty' | 'crucible' | 'gather' | 'defense' | 'contest';

/** How the battle scene stages a fight: each encounter type has its own pacing, layout and effects. */
export type BattleMode = 'hunt' | 'siege' | 'boss' | 'sublevel' | 'beacon' | 'contest';
export interface BattleScene {
  mode: BattleMode; name: string; level?: number;
  /** Sea-monster id (for its art), a Kraken sighting, the map location kind, or an outpost rather than a dome. */
  monster?: string; kraken?: boolean; tile?: string; outpost?: boolean;
  /** Sub-Level Push: stage number, boss stage, and the vanguard's Sortie power bonus (%). */
  stage?: number; boss?: boolean; heroBonus?: number;
}

/** A battle as players read it: who fought, what the heroes did, what was lost, damaged and won. */
export interface CombatReport {
  id: string; at: number; kind: ReportKind; title: string; won: boolean;
  battle: BattleReport;
  /** Your subs that were damaged and sent to the Trench Medbay, and those lost outright (Medbay full or sunk). */
  damaged: Squad; lost: Squad;
  loot: Grant[];
  /** Sub-Level battles cost no subs. */
  noLosses?: boolean;
  allies?: number;
  /** What the battle scene shows (missing on reports from older saves: shown as a plain hunt). */
  scene?: BattleScene;
  read: boolean;
}

export const REPORT_CAP = 20;

/** File a report (newest first) and keep `lastReport` in step for older screens. */
export function fileReport(s: GameState, kind: ReportKind, title: string, battle: BattleReport,
  extra: { damaged?: Squad; lost?: Squad; loot?: Grant[]; noLosses?: boolean; allies?: number; scene?: BattleScene } = {}): CombatReport {
  const r: CombatReport = {
    id: uid('r'), at: s.now, kind, title, won: battle.winner === 'attacker', battle,
    damaged: extra.damaged ?? emptySquad(), lost: extra.lost ?? emptySquad(), loot: extra.loot ?? [],
    noLosses: extra.noLosses, allies: extra.allies, scene: extra.scene, read: false,
  };
  s.reports = [r, ...(s.reports ?? [])].slice(0, REPORT_CAP);
  s.lastReport = { ...battle, title };
  return r;
}

export const unreadReports = (s: GameState) => (s.reports ?? []).filter((r) => !r.read).length;
export function markReportsRead(s: GameState) { for (const r of s.reports ?? []) r.read = true; }

/** Per-class casualties of a fleet (start − end). */
export function casualties(start: Squad, end: Squad): Squad {
  const out = emptySquad();
  for (const c of TROOP_CLASSES) out[c] = Math.max(0, (start[c] ?? 0) - (end[c] ?? 0));
  return out;
}
