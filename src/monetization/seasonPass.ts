import type { Grant } from './catalog';

export const PASS_LEVELS = 30;
export const XP_PER_LEVEL = 100;
export const ELITE_BONUS_LEVELS = 10;

export interface PassLevel { level: number; free: Grant[]; premium: Grant[] }

/** Generated reward track — milestone levels (every 5th) carry the headline rewards. */
export const PASS_TRACK: PassLevel[] = Array.from({ length: PASS_LEVELS }, (_, i) => {
  const level = i + 1;
  const milestone = level % 5 === 0;
  const free: Grant[] = milestone
    ? [{ type: 'abyssKeys', amount: 1 }]
    : [{ type: 'resources', bag: { obsidian: 1000 * level, ventgas: 800 * level } }];
  const premium: Grant[] = milestone
    ? [{ type: 'heroShards', heroId: level === 30 ? 'isolde' : 'universal', amount: level === 30 ? 50 : 10 }, { type: 'gems', amount: 200 }]
    : [{ type: 'speedupMinutes', amount: 30 }, { type: 'resources', bag: { orichalcum: 100 * level } }];
  return { level, free, premium };
});

export const passLevel = (xp: number) => Math.min(PASS_LEVELS, Math.floor(xp / XP_PER_LEVEL));
