import type { Grant } from './catalog';

export const PASS_LEVELS = 30;
export const XP_PER_LEVEL = 100;
export const PASS_DAYS = 30;

export interface PassLevel { level: number; free: Grant[]; premium: Grant[] }

export const PASS_TRACK: PassLevel[] = Array.from({ length: PASS_LEVELS }, (_, i) => {
  const level = i + 1;
  const milestone = level % 5 === 0;
  const free: Grant[] = milestone ? [{ type: 'silverKeys', amount: 2 }] : [{ type: 'resources', bag: { obsidian: 1200 * level, ventgas: 900 * level } }];
  let premium: Grant[] = milestone
    ? [{ type: 'goldKeys', amount: 1 }, { type: 'bioSignatures', heroId: 'gideon', amount: 10 }, { type: 'crystals', amount: 300 }]
    : [{ type: 'acceleratorMinutes', amount: 45 }, { type: 'resources', bag: { orichalcum: 150 * level } }, { type: 'relicEssence', amount: 3 }];
  if (level === 15) premium = [{ type: 'skin', skinId: 'magmacore_eclipse' }, { type: 'goldKeys', amount: 2 }];
  if (level === 30) premium = [{ type: 'skin', skinId: 'sovereign_gold' }, { type: 'goldKeys', amount: 3 }, { type: 'bioSignatures', heroId: 'gideon', amount: 40 }];
  return { level, free, premium };
});

export const passLevel = (xp: number) => Math.min(PASS_LEVELS, Math.floor(xp / XP_PER_LEVEL));
