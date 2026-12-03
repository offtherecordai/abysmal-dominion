import type { GameState } from '../core/state';

export interface VipTier {
  level: number;
  pointsRequired: number;
  buildSpeedPct: number;
  researchSpeedPct: number;
  trainSpeedPct: number;
  productionPct: number;
  /** Instant-finish window: queues with <= this many minutes left can be completed free. */
  freeFinishMinutes: number;
  dailyGems: number;
  extraMarchSlots: number;
}

/** VIP ladder. Points come from purchases (100 VIP pts per USD) and daily logins. */
export const VIP_TIERS: VipTier[] = [
  { level: 0, pointsRequired: 0, buildSpeedPct: 0, researchSpeedPct: 0, trainSpeedPct: 0, productionPct: 0, freeFinishMinutes: 3, dailyGems: 0, extraMarchSlots: 0 },
  { level: 1, pointsRequired: 100, buildSpeedPct: 2, researchSpeedPct: 0, trainSpeedPct: 0, productionPct: 2, freeFinishMinutes: 5, dailyGems: 10, extraMarchSlots: 0 },
  { level: 2, pointsRequired: 500, buildSpeedPct: 4, researchSpeedPct: 2, trainSpeedPct: 2, productionPct: 4, freeFinishMinutes: 6, dailyGems: 20, extraMarchSlots: 0 },
  { level: 3, pointsRequired: 1500, buildSpeedPct: 6, researchSpeedPct: 4, trainSpeedPct: 4, productionPct: 6, freeFinishMinutes: 8, dailyGems: 30, extraMarchSlots: 1 },
  { level: 4, pointsRequired: 4000, buildSpeedPct: 8, researchSpeedPct: 6, trainSpeedPct: 6, productionPct: 8, freeFinishMinutes: 10, dailyGems: 45, extraMarchSlots: 1 },
  { level: 5, pointsRequired: 10000, buildSpeedPct: 10, researchSpeedPct: 8, trainSpeedPct: 8, productionPct: 10, freeFinishMinutes: 12, dailyGems: 60, extraMarchSlots: 1 },
  { level: 6, pointsRequired: 25000, buildSpeedPct: 12, researchSpeedPct: 10, trainSpeedPct: 10, productionPct: 12, freeFinishMinutes: 15, dailyGems: 80, extraMarchSlots: 2 },
  { level: 7, pointsRequired: 60000, buildSpeedPct: 15, researchSpeedPct: 12, trainSpeedPct: 12, productionPct: 15, freeFinishMinutes: 18, dailyGems: 100, extraMarchSlots: 2 },
  { level: 8, pointsRequired: 150000, buildSpeedPct: 18, researchSpeedPct: 15, trainSpeedPct: 15, productionPct: 18, freeFinishMinutes: 22, dailyGems: 130, extraMarchSlots: 2 },
  { level: 9, pointsRequired: 400000, buildSpeedPct: 22, researchSpeedPct: 18, trainSpeedPct: 18, productionPct: 22, freeFinishMinutes: 26, dailyGems: 160, extraMarchSlots: 3 },
  { level: 10, pointsRequired: 1000000, buildSpeedPct: 25, researchSpeedPct: 20, trainSpeedPct: 20, productionPct: 25, freeFinishMinutes: 30, dailyGems: 200, extraMarchSlots: 3 },
];

export const VIP_POINTS_PER_USD = 100;
export const VIP_DAILY_LOGIN_POINTS = 20;

export function vipLevel(points: number): number {
  let lvl = 0;
  for (const t of VIP_TIERS) if (points >= t.pointsRequired) lvl = t.level;
  return lvl;
}
export function vipPerks(state: Pick<GameState, 'vipPoints'>): VipTier {
  return VIP_TIERS[vipLevel(state.vipPoints)];
}
export function nextVipTier(points: number): VipTier | null {
  return VIP_TIERS[vipLevel(points) + 1] ?? null;
}
