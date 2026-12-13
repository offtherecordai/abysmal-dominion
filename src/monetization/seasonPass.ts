import type { Grant } from './catalog';
import type { GameState } from '../core/state';
import { applyGrants } from '../core/grants';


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

/**
 * The Abyssal Pass (the 30-day, 30-tier pass; its SKU is still relic_pass). Tiers fill on their own from Daily Activity
 * (core/progress.ts claimDaily: half of each task's activity points), chapters and quests: no separate grind.
 */
export const PASS_NAME = 'Abyssal Pass';
const DAY_MS = 86_400_000;
/** When this season ends. A save from before the season clock gets a fresh 30 days, so nobody's pass is cut short. */
export function passEndsAt(s: GameState): number {
  const p = s.seasonPass;
  p.endsAt ??= Math.max(p.startedAt + PASS_DAYS * DAY_MS, s.now + PASS_DAYS * DAY_MS);
  return p.endsAt;
}
/** Tier rewards reached and not yet claimed (the Premium track only counts once it is unlocked). */
export function passReady(s: GameState): number {
  const p = s.seasonPass, lv = passLevel(p.xp);
  let n = 0;
  for (const t of PASS_TRACK) {
    if (t.level > lv) break;
    if (!p.claimedFree.includes(t.level)) n++;
    if (p.premium && !p.claimedPremium.includes(t.level)) n++;
  }
  return n;
}
/** CLAIM ALL: every reached tier on both tracks. Returns what was granted. */
export function claimAllPass(s: GameState): Grant[] {
  const p = s.seasonPass, lv = passLevel(p.xp), out: Grant[] = [];
  for (const t of PASS_TRACK) {
    if (t.level > lv) break;
    if (!p.claimedFree.includes(t.level)) { p.claimedFree.push(t.level); out.push(...t.free); }
    if (p.premium && !p.claimedPremium.includes(t.level)) { p.claimedPremium.push(t.level); out.push(...t.premium); }
  }
  applyGrants(s, out);
  return out;
}
/** The season turns over: anything reached but unclaimed is paid first, so nothing earned is lost. */
export function rollPassSeason(s: GameState): boolean {
  const end = passEndsAt(s);
  if (s.now < end) return false;
  claimAllPass(s);
  const p = s.seasonPass, seasons = 1 + Math.floor((s.now - end) / (PASS_DAYS * DAY_MS));
  s.seasonPass = { season: p.season + seasons, startedAt: end + (seasons - 1) * PASS_DAYS * DAY_MS, endsAt: end + seasons * PASS_DAYS * DAY_MS, xp: 0, premium: false, claimedFree: [], claimedPremium: [] };
  return true;
}
