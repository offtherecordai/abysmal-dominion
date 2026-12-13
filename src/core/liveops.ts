/**
 * Always-live events: three point events that never stop. They run on a shared 3-day cycle (a fresh round, fresh
 * milestones, every 3 days at 00:00 UTC), so the Events hub always has them live beside the calendar's event of the
 * day and the daily Leviathan Trial:
 *
 *  - Trench Mobilization: building upgrades, Naval Academy (Trench Engineering) research, training Hullguards,
 *    Spearheads, Divers and Goliaths.
 *  - Abyssal Hunt: Sea Monsters and Leviathans beaten on the Trench Map, Kraken rallies.
 *  - Deep Dredge Rush: Dredging Strata Pockets (per pocket reached, plus the haul).
 *
 * Points come from progress.ts award(), the same hook the calendar events score through, so the game server keeps
 * the same score. Also here: the 7-Day sign-in's "Earn It" bonus row.
 */
import type { Grant } from '../monetization/catalog';
import { applyGrants } from './grants';
import { DAY, log, type GameState } from './state';

export type LiveId = 'mobilize' | 'hunt' | 'dredge';
export type LiveAward = 'build' | 'research' | 'train' | 'monster' | 'rally' | 'dredge' | 'haul';
export interface LiveEventDef {
  id: LiveId; name: string; short: string; blurb: string;
  /** How each action scores, shown on the card. */ scoring: string;
  /** Where GO takes you. */ go: { act: string; v: string; label: string };
  tiers: { points: number; reward: Grant[] }[];
}
export const LIVE_CYCLE_DAYS = 3;
export const LIVE_EVENTS: LiveEventDef[] = [
  { id: 'mobilize', name: 'Trench Mobilization', short: 'Mobilize', blurb: 'Build, research and train to mobilize the trench.',
    scoring: '20 per upgrade · 25 per research · 1 per 5 subs trained', go: { act: 'evgo', v: 'mobilize', label: 'Queues' },
    tiers: [
      { points: 60, reward: [{ type: 'acceleratorMinutes', amount: 30 }] },
      { points: 180, reward: [{ type: 'batteryCells', amount: 3 }, { type: 'resources', bag: { obsidian: 4000, ventgas: 3000 } }] },
      { points: 400, reward: [{ type: 'blankTags', rarity: 'rare', amount: 1 }, { type: 'acceleratorMinutes', amount: 60 }] },
      { points: 800, reward: [{ type: 'crystals', amount: 120 }, { type: 'batteryPacks', amount: 1 }] },
      { points: 1500, reward: [{ type: 'acceleratorMinutes', amount: 180 }, { type: 'silverKeys', amount: 2 }] },
      { points: 2500, reward: [{ type: 'goldKeys', amount: 1 }, { type: 'crystals', amount: 200 }] },
    ] },
  { id: 'hunt', name: 'Abyssal Hunt', short: 'Hunt', blurb: 'Hunt Sea Monsters and lead Kraken rallies on the Trench Map.',
    scoring: '10 per Sea Monster · 40 per Kraken rally', go: { act: 'evgo', v: 'hunt', label: 'Sea Monsters' },
    tiers: [
      { points: 30, reward: [{ type: 'batteryCells', amount: 2 }] },
      { points: 100, reward: [{ type: 'combatManuals', amount: 10 }, { type: 'acceleratorMinutes', amount: 30 }] },
      { points: 250, reward: [{ type: 'bioSignatures', heroId: 'universal', amount: 3 }, { type: 'batteryPacks', amount: 1 }] },
      { points: 500, reward: [{ type: 'crystals', amount: 120 }, { type: 'skillManuals', amount: 4 }] },
      { points: 900, reward: [{ type: 'bioSignatures', heroId: 'universal', amount: 6 }, { type: 'silverKeys', amount: 2 }] },
      { points: 1500, reward: [{ type: 'goldKeys', amount: 1 }, { type: 'crystals', amount: 200 }] },
    ] },
  { id: 'dredge', name: 'Deep Dredge Rush', short: 'Dredge', blurb: 'Dredge Strata Pockets on the Trench Map: every pocket and every haul scores.',
    scoring: '20 per Strata Pocket reached · 1 per 1,000 dredged', go: { act: 'evgo', v: 'dredge', label: 'Strata Pockets' },
    tiers: [
      { points: 40, reward: [{ type: 'resources', bag: { rations: 3000, ventgas: 3000 } }] },
      { points: 120, reward: [{ type: 'batteryCells', amount: 3 }, { type: 'acceleratorMinutes', amount: 30 }] },
      { points: 300, reward: [{ type: 'resources', bag: { orichalcum: 1500 } }, { type: 'blankTags', rarity: 'rare', amount: 1 }] },
      { points: 600, reward: [{ type: 'crystals', amount: 120 }, { type: 'batteryPacks', amount: 1 }] },
      { points: 1000, reward: [{ type: 'acceleratorMinutes', amount: 180 }, { type: 'silverKeys', amount: 2 }] },
      { points: 1600, reward: [{ type: 'goldKeys', amount: 1 }, { type: 'crystals', amount: 200 }] },
    ] },
];
export const LIVE_BY_ID = Object.fromEntries(LIVE_EVENTS.map((e) => [e.id, e])) as Record<LiveId, LiveEventDef>;
const SCORE: Record<LiveAward, [LiveId, number][]> = {
  build: [['mobilize', 20]], research: [['mobilize', 25]], train: [['mobilize', 0.2]],
  monster: [['hunt', 10]], rally: [['hunt', 40]], dredge: [['dredge', 20]], haul: [['dredge', 0.001]],
};

export interface LiveState { cycle: number; pts: Partial<Record<LiveId, number>>; got: Partial<Record<LiveId, number[]>> }
export const liveCycle = (now: number) => Math.floor(now / (LIVE_CYCLE_DAYS * DAY));
export const liveEndsAt = (now: number) => (liveCycle(now) + 1) * LIVE_CYCLE_DAYS * DAY;
/** This round's scores (a new round starts clean). */
export function live(s: GameState): LiveState {
  const c = liveCycle(s.now);
  if (!s.live || s.live.cycle !== c) s.live = { cycle: c, pts: {}, got: {} };
  return s.live;
}
export const livePoints = (s: GameState, id: LiveId) => Math.floor(live(s).pts[id] ?? 0);
export function liveAward(s: GameState, kind: LiveAward, amount: number) {
  const l = live(s);
  for (const [id, p] of SCORE[kind] ?? []) l.pts[id] = (l.pts[id] ?? 0) + p * amount;
}
export const liveReady = (s: GameState, id: LiveId) => LIVE_BY_ID[id].tiers.filter((t, i) => livePoints(s, id) >= t.points && !(live(s).got[id] ?? []).includes(i)).length;
export const liveReadyAll = (s: GameState) => LIVE_EVENTS.reduce((a, e) => a + liveReady(s, e.id), 0);
export function claimLive(s: GameState, id: LiveId, tier: number): Grant[] | null {
  const def = LIVE_BY_ID[id], t = def?.tiers[tier];
  if (!t || livePoints(s, id) < t.points) return null;
  const got = (live(s).got[id] ??= []);
  if (got.includes(tier)) return null;
  got.push(tier); applyGrants(s, t.reward);
  log(s, `${def.name}: ${t.points} points milestone claimed.`);
  return t.reward;
}
/** Every reached milestone of one event (or of all three). */
export function claimLiveAll(s: GameState, id?: LiveId): Grant[] {
  const out: Grant[] = [];
  for (const e of LIVE_EVENTS) if (!id || e.id === id) e.tiers.forEach((_, i) => { const g = claimLive(s, e.id, i); if (g) out.push(...g); });
  return out;
}

// ---------------- 7-Day sign-in: the "Earn It" bonus row ----------------
/** Daily activity points that unlock the day's bonus (after the day's sign-in is claimed). */
export const LOGIN_BONUS_POINTS = 40;
export const LOGIN_BONUS: Grant[][] = [
  [{ type: 'batteryCells', amount: 2 }],
  [{ type: 'acceleratorMinutes', amount: 60 }],
  [{ type: 'blankTags', rarity: 'rare', amount: 1 }],
  [{ type: 'batteryPacks', amount: 1 }, { type: 'crystals', amount: 50 }],
  [{ type: 'acceleratorMinutes', amount: 120 }],
  [{ type: 'bioSignatures', heroId: 'universal', amount: 5 }],
  [{ type: 'goldKeys', amount: 1 }, { type: 'batteryPacks', amount: 2 }],
];
