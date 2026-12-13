/**
 * Commander Rank: the CMD badge by the Power pill. The rank itself is Prestige (monetization/prestige.ts: points from
 * purchases and play, perks per tier). Two daily freebies sit on its screen:
 *
 *  - Daily Commander Points: Prestige points, more for every day in a row (up to the 7th day).
 *  - Daily Free Chest: Oxygen Canisters, Hydro-Accelerators and BioTags, a little more at each Prestige level.
 */
import type { Grant } from '../monetization/catalog';
import { prestigeLevel } from '../monetization/prestige';
import { applyGrants } from './grants';
import { dayIndex, log, type GameState } from './state';

export interface CmdRankState { day: number; streak: number; chestDay: number }
const cmd = (s: GameState): CmdRankState => (s.cmdRank ??= { day: -1, streak: 0, chestDay: -1 });

/** Points for a claim on the nth day in a row: 30 on day 1, +10 a day, 90 from day 7. */
export const cmdPointsFor = (streak: number) => 20 + 10 * Math.min(Math.max(1, streak), 7);
export const cmdStreakNext = (s: GameState) => { const c = cmd(s), today = dayIndex(s.now); return c.day === today - 1 ? c.streak + 1 : c.day === today ? c.streak : 1; };
export const cmdPointsReady = (s: GameState) => cmd(s).day !== dayIndex(s.now);
export const cmdChestReady = (s: GameState) => cmd(s).chestDay !== dayIndex(s.now);
export const cmdReady = (s: GameState) => (cmdPointsReady(s) ? 1 : 0) + (cmdChestReady(s) ? 1 : 0);

export function cmdChestGrants(s: GameState): Grant[] {
  const lv = prestigeLevel(s.prestigePoints);
  return [
    { type: 'batteryCells', amount: 1 + Math.floor(lv / 2) },
    { type: 'acceleratorMinutes', amount: 15 + 5 * lv },
    { type: 'tagDraw', rarity: 'rare', amount: lv >= 5 ? 2 : 1 },
  ];
}

export function claimCmdPoints(s: GameState): number | null {
  if (!cmdPointsReady(s)) return null;
  const c = cmd(s), streak = cmdStreakNext(s), pts = cmdPointsFor(streak);
  c.day = dayIndex(s.now); c.streak = streak;
  s.prestigePoints += pts;
  log(s, `Commander Rank: +${pts} Commander Points (day ${streak} in a row).`);
  return pts;
}
export function claimCmdChest(s: GameState): Grant[] | null {
  if (!cmdChestReady(s)) return null;
  const g = cmdChestGrants(s);
  cmd(s).chestDay = dayIndex(s.now); applyGrants(s, g);
  return g;
}
