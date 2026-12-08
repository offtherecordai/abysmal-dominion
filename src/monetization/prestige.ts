import type { GameState } from '../core/state';

export interface PrestigeTier {
  level: number; pointsRequired: number;
  buildSpeedPct: number; researchSpeedPct: number; trainSpeedPct: number; productionPct: number; troopAttackPct: number;
  freeFinishMinutes: number; extraMarches: number; staminaCapBonus: number;
  /** Auto-gather drones: passive resource income per hour (0 = locked). */
  autoGatherPerHour: number;
  /** Auto-claims Sub-Level Push idle loot when it fills. */
  autoClaimIdle: boolean;
  dailyChestCrystals: number;
}

/** Prestige 0–12. Points: 100 per USD spent + daily login points. Permanent, never expires. */
export const PRESTIGE_TIERS: PrestigeTier[] = [
  { level: 0, pointsRequired: 0, buildSpeedPct: 0, researchSpeedPct: 0, trainSpeedPct: 0, productionPct: 0, troopAttackPct: 0, freeFinishMinutes: 5, extraMarches: 0, staminaCapBonus: 0, autoGatherPerHour: 0, autoClaimIdle: false, dailyChestCrystals: 0 },
  { level: 1, pointsRequired: 99, buildSpeedPct: 3, researchSpeedPct: 0, trainSpeedPct: 0, productionPct: 3, troopAttackPct: 0, freeFinishMinutes: 6, extraMarches: 0, staminaCapBonus: 10, autoGatherPerHour: 0, autoClaimIdle: false, dailyChestCrystals: 20 },
  { level: 2, pointsRequired: 400, buildSpeedPct: 5, researchSpeedPct: 3, trainSpeedPct: 3, productionPct: 5, troopAttackPct: 1, freeFinishMinutes: 7, extraMarches: 0, staminaCapBonus: 15, autoGatherPerHour: 0, autoClaimIdle: false, dailyChestCrystals: 30 },
  { level: 3, pointsRequired: 1200, buildSpeedPct: 7, researchSpeedPct: 5, trainSpeedPct: 5, productionPct: 7, troopAttackPct: 2, freeFinishMinutes: 8, extraMarches: 1, staminaCapBonus: 20, autoGatherPerHour: 0, autoClaimIdle: false, dailyChestCrystals: 45 },
  { level: 4, pointsRequired: 3000, buildSpeedPct: 9, researchSpeedPct: 7, trainSpeedPct: 7, productionPct: 9, troopAttackPct: 3, freeFinishMinutes: 10, extraMarches: 1, staminaCapBonus: 25, autoGatherPerHour: 0, autoClaimIdle: true, dailyChestCrystals: 60 },
  { level: 5, pointsRequired: 6500, buildSpeedPct: 11, researchSpeedPct: 9, trainSpeedPct: 9, productionPct: 11, troopAttackPct: 4, freeFinishMinutes: 12, extraMarches: 1, staminaCapBonus: 30, autoGatherPerHour: 1500, autoClaimIdle: true, dailyChestCrystals: 80 },
  { level: 6, pointsRequired: 15000, buildSpeedPct: 13, researchSpeedPct: 11, trainSpeedPct: 11, productionPct: 13, troopAttackPct: 5, freeFinishMinutes: 14, extraMarches: 2, staminaCapBonus: 40, autoGatherPerHour: 3000, autoClaimIdle: true, dailyChestCrystals: 100 },
  { level: 7, pointsRequired: 35000, buildSpeedPct: 15, researchSpeedPct: 13, trainSpeedPct: 13, productionPct: 15, troopAttackPct: 6, freeFinishMinutes: 16, extraMarches: 2, staminaCapBonus: 50, autoGatherPerHour: 5000, autoClaimIdle: true, dailyChestCrystals: 130 },
  { level: 8, pointsRequired: 80000, buildSpeedPct: 18, researchSpeedPct: 15, trainSpeedPct: 15, productionPct: 18, troopAttackPct: 8, freeFinishMinutes: 18, extraMarches: 2, staminaCapBonus: 60, autoGatherPerHour: 8000, autoClaimIdle: true, dailyChestCrystals: 160 },
  { level: 9, pointsRequired: 180000, buildSpeedPct: 21, researchSpeedPct: 18, trainSpeedPct: 18, productionPct: 21, troopAttackPct: 10, freeFinishMinutes: 21, extraMarches: 3, staminaCapBonus: 70, autoGatherPerHour: 12000, autoClaimIdle: true, dailyChestCrystals: 200 },
  { level: 10, pointsRequired: 400000, buildSpeedPct: 24, researchSpeedPct: 21, trainSpeedPct: 21, productionPct: 24, troopAttackPct: 12, freeFinishMinutes: 24, extraMarches: 3, staminaCapBonus: 80, autoGatherPerHour: 18000, autoClaimIdle: true, dailyChestCrystals: 250 },
  { level: 11, pointsRequired: 900000, buildSpeedPct: 27, researchSpeedPct: 24, trainSpeedPct: 24, productionPct: 27, troopAttackPct: 14, freeFinishMinutes: 27, extraMarches: 3, staminaCapBonus: 90, autoGatherPerHour: 25000, autoClaimIdle: true, dailyChestCrystals: 320 },
  { level: 12, pointsRequired: 2000000, buildSpeedPct: 30, researchSpeedPct: 27, trainSpeedPct: 27, productionPct: 30, troopAttackPct: 16, freeFinishMinutes: 30, extraMarches: 4, staminaCapBonus: 100, autoGatherPerHour: 35000, autoClaimIdle: true, dailyChestCrystals: 400 },
];

export const PRESTIGE_POINTS_PER_USD = 100;
export const PRESTIGE_DAILY_LOGIN_POINTS = 25;

export function prestigeLevel(points: number): number {
  let lvl = 0;
  for (const t of PRESTIGE_TIERS) if (points >= t.pointsRequired) lvl = t.level;
  return lvl;
}
export const prestigePerks = (s: Pick<GameState, 'prestigePoints'>): PrestigeTier => PRESTIGE_TIERS[prestigeLevel(s.prestigePoints)];
export const nextPrestigeTier = (points: number): PrestigeTier | null => PRESTIGE_TIERS[prestigeLevel(points) + 1] ?? null;
