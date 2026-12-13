import { currentOrNext } from './calendar';
import { CHAPTERS, DAILY_MILESTONES, DAILY_QUESTS, LOGIN_REWARDS, SERVER_EVENTS, type EventId, type QuestDef, type ServerEventDef } from '../data/content';
import type { BuildingId } from '../data/buildings';
import { HEROES } from '../data/heroes';
import type { Grant } from '../monetization/catalog';
import { maybeTrigger } from '../monetization/offers';
import { prestigePerks } from '../monetization/prestige';
import { rollPassSeason } from '../monetization/seasonPass';
import { level, magmaCoreLevel } from './economy';
import { applyGrants } from './grants';
import { DAY, HOUR, STAT_KEYS, dayIndex, log, type GameState } from './state';
import { LOGIN_BONUS, LOGIN_BONUS_POINTS, liveAward, liveReadyAll } from './liveops';

export const passXp = (s: GameState, n: number) => { s.seasonPass.xp += n; };

// ---------------- Server events ----------------
export interface EventWindow { def: ServerEventDef; cycle: number; key: string; startAt: number; endAt: number; active: boolean }
export function eventWindow(s: GameState, def: ServerEventDef): EventWindow {
  const sl = currentOrNext(s.now, def.id);
  const active = s.now >= sl.startAt && s.now < sl.endAt;
  return { def, cycle: sl.weekIdx, key: `${def.id}#w${sl.weekIdx}`, startAt: sl.startAt, endAt: sl.endAt, active };
}
export const eventWindows = (s: GameState) => SERVER_EVENTS.map((d) => eventWindow(s, d));

type AwardKind = 'kill' | 'monster' | 'build' | 'research' | 'train' | 'capture' | 'rally' | 'dredge' | 'haul';
const SCORING: Record<AwardKind, [EventId, number][]> = {
  kill: [['trench_kill', 1]], monster: [['trench_kill', 10]], build: [['mobilization', 20]], research: [['mobilization', 25]],
  train: [['mobilization', 0.2]], capture: [['throne_clash', 100]], rally: [['throne_clash', 60], ['trench_kill', 10]],
  dredge: [], haul: [],
};
/** Live-ops multipliers per server event (e.g. a double-points weekend). 0 disables an event's scoring. */
export const eventMultipliers: Record<string, number> = {};
export function award(s: GameState, kind: AwardKind, amount: number) {
  // The always-live events (liveops.ts) score from the same moments.
  if (kind !== 'kill' && kind !== 'capture') liveAward(s, kind, amount);
  for (const [id, pts] of SCORING[kind]) {
    const w = eventWindow(s, SERVER_EVENTS.find((e) => e.id === id)!);
    if (!w.active) continue;
    s.events.points[w.key] = (s.events.points[w.key] ?? 0) + pts * amount * (eventMultipliers[id] ?? 1);
  }
}
export function claimEventTier(s: GameState, id: EventId, tierIdx: number): boolean {
  const w = eventWindow(s, SERVER_EVENTS.find((e) => e.id === id)!);
  const pts = s.events.points[w.key] ?? 0;
  const tier = w.def.tiers[tierIdx];
  const claimed = (s.events.claimed[w.key] ??= []);
  if (!tier || pts < tier.points || claimed.includes(tierIdx)) return false;
  claimed.push(tierIdx); applyGrants(s, tier.reward);
  return true;
}

// ---------------- Chapter quests ----------------
export function questProgress(s: GameState, q: QuestDef): [number, number] {
  const g = q.goal;
  switch (g.kind) {
    case 'magmacore': return [Math.min(magmaCoreLevel(s), g.level), g.level];
    case 'building': return [Math.min(level(s, g.building as BuildingId), g.level), g.level];
    case 'stat': return [Math.min(s.stats[g.stat], g.count), g.count];
    case 'stage': return [Math.min(s.sublevel.stage, g.stage), g.stage];
    case 'heroStars': return [Math.min(Math.max(0, ...Object.values(s.heroes).map((h) => h.stars)), g.stars), g.stars];
    case 'power': { const p = powerFn(s); return [Math.min(p, g.power), g.power]; }
  }
}
let powerFn: (s: GameState) => number = () => 0;
export const registerPowerFn = (fn: (s: GameState) => number) => { powerFn = fn; };

export const currentChapter = (s: GameState) => CHAPTERS.find((c) => c.n === s.quests.chapter) ?? null;
export const questDone = (s: GameState, q: QuestDef) => { const [a, b] = questProgress(s, q); return a >= b; };
export function claimQuest(s: GameState, id: string): boolean {
  const ch = currentChapter(s);
  const q = ch?.quests.find((x) => x.id === id);
  if (!q || s.quests.claimed.includes(id) || !questDone(s, q)) return false;
  s.quests.claimed.push(id); applyGrants(s, q.reward); passXp(s, 10);
  return true;
}
export const chapterChestReady = (s: GameState) => { const ch = currentChapter(s); return !!ch && ch.quests.every((q) => s.quests.claimed.includes(q.id)); };
export function claimChapterChest(s: GameState): boolean {
  const ch = currentChapter(s);
  if (!ch || !chapterChestReady(s)) return false;
  applyGrants(s, ch.chest); log(s, `Chapter ${ch.n} "${ch.title}" complete!`);
  s.quests.chapter++; passXp(s, 50);
  if (ch.n >= 2) maybeTrigger(s, 'chapter_done', {});
  return true;
}

// ---------------- Daily quests ----------------
export function rolloverDaily(s: GameState) {
  const d = dayIndex(s.now);
  // A save from before a task's stat existed: today's count for it starts now.
  for (const k of STAT_KEYS) { s.stats[k] ??= 0; if (s.daily.base[k] == null) s.daily.base[k] = s.stats[k]; }
  rollPassSeason(s);
  if (s.daily.day === d) return;
  s.daily = { day: d, base: Object.fromEntries(STAT_KEYS.map((k) => [k, s.stats[k]])) as GameState['stats'], claimed: [], milestonesClaimed: [] };
}
export const dailyProgress = (s: GameState, id: string) => {
  const q = DAILY_QUESTS.find((x) => x.id === id)!;
  // Counters added after a save was made start at 0 (old saves and today's base lack them).
  return Math.min(q.count, Math.max(0, (s.stats[q.stat] ?? 0) - (s.daily.base[q.stat] ?? 0)));
};
export function claimDaily(s: GameState, id: string): boolean {
  const q = DAILY_QUESTS.find((x) => x.id === id);
  if (!q || s.daily.claimed.includes(id) || dailyProgress(s, id) < q.count) return false;
  s.daily.claimed.push(id); passXp(s, Math.max(5, Math.ceil(q.points / 2))); // Abyssal Pass: tiers fill from Daily Activity
  return true;
}
export const dailyPoints = (s: GameState) => DAILY_QUESTS.filter((q) => s.daily.claimed.includes(q.id)).reduce((a, q) => a + q.points, 0);
export function claimDailyMilestone(s: GameState, idx: number): boolean {
  const m = DAILY_MILESTONES[idx];
  if (!m || dailyPoints(s) < m.points || s.daily.milestonesClaimed.includes(idx)) return false;
  s.daily.milestonesClaimed.push(idx); applyGrants(s, m.reward);
  return true;
}

// ---------------- Login streak ----------------
export const loginClaimable = (s: GameState) => s.login.lastClaimDay !== dayIndex(s.now);
/** One missed day is forgiven, once every 7 days: losing a long streak to a single busy day makes people quit. */
export const STREAK_GRACE_EVERY_DAYS = 7;
export const loginGraceUsed = (s: GameState) => {
  const today = dayIndex(s.now), g = s.login.graceDay;
  return s.login.streak > 0 && s.login.lastClaimDay === today - 2 && (g == null || today - g >= STREAK_GRACE_EVERY_DAYS);
};
/** Next streak day index (0-6). Missing two days (or a second day inside a week) resets the streak. */
export const nextLoginDay = (s: GameState) => (s.login.lastClaimDay === dayIndex(s.now) - 1 || loginGraceUsed(s) ? s.login.streak % 7 : 0);
export function claimLogin(s: GameState): Grant[] | null {
  if (!loginClaimable(s)) return null;
  const idx = nextLoginDay(s);
  if (loginGraceUsed(s)) { s.login.graceDay = dayIndex(s.now); log(s, 'You missed a day: your login streak was kept.'); }
  s.login.streak = idx + 1; s.login.lastClaimDay = dayIndex(s.now);
  const g = LOGIN_REWARDS[idx];
  applyGrants(s, g); s.prestigePoints += 25;
  return g;
}

/** 7-Day sign-in, "Earn It": once today's sign-in is claimed and the day's activity reaches LOGIN_BONUS_POINTS. */
export const loginBonusIdx = (s: GameState) => (s.login.lastClaimDay === dayIndex(s.now) ? (s.login.streak - 1 + 7) % 7 : nextLoginDay(s));
export const loginBonusClaimed = (s: GameState) => s.login.bonusDay === dayIndex(s.now);
export const loginBonusReady = (s: GameState) => !loginClaimable(s) && !loginBonusClaimed(s) && dailyPoints(s) >= LOGIN_BONUS_POINTS;
export function claimLoginBonus(s: GameState): Grant[] | null {
  if (!loginBonusReady(s)) return null;
  const g = LOGIN_BONUS[loginBonusIdx(s)];
  s.login.bonusDay = dayIndex(s.now); applyGrants(s, g);
  return g;
}

// ---------------- Free chests ----------------
export const SUPPLY_CHEST_HOURS = 4;
export const supplyChestReady = (s: GameState) => s.now >= s.chests.supplyReadyAt;
export function supplyChestContents(s: GameState): Grant[] {
  const o = Math.max(1, magmaCoreLevel(s));
  return [{ type: 'resources', bag: { obsidian: 400 * o, ventgas: 350 * o, rations: 350 * o, orichalcum: o >= 6 ? 25 * o : 0 } }, { type: 'acceleratorMinutes', amount: 5 }];
}
export function claimSupplyChest(s: GameState): boolean {
  if (!supplyChestReady(s)) return false;
  applyGrants(s, supplyChestContents(s)); s.chests.supplyReadyAt = s.now + SUPPLY_CHEST_HOURS * HOUR;
  return true;
}
export const beaconFreeReady = (s: GameState) => level(s, 'relicbeacon') > 0 && s.chests.beaconDay !== dayIndex(s.now);
export function claimBeaconFree(s: GameState): boolean {
  if (!beaconFreeReady(s)) return false;
  s.chests.beaconDay = dayIndex(s.now); s.silverKeys += 1 + Math.floor(level(s, 'relicbeacon') / 5);
  return true;
}
export function prestigeChestGrants(s: GameState): Grant[] {
  const v = prestigePerks(s);
  return [{ type: 'crystals', amount: v.dailyChestCrystals }, { type: 'stamina', amount: 10 + v.level * 5 }, { type: 'acceleratorMinutes', amount: 10 * v.level }];
}

// ---------------- Tutorial ----------------
/** `short` is the one-line label the floating Quest Tracker pill shows; `text` is the full hint. */
export interface TutorialStep { text: string; short: string; tab: string; target: string; done: (s: GameState) => boolean }
/**
 * The 90-second opening (new saves): one pulsing pointer at a time, four steps, then the Next Objective pill takes
 * over. Any step already done is skipped, and returning players can Skip Tutorial from the pill.
 */
export const TUTORIAL: TutorialStep[] = [
  { text: 'The cold is creeping in. Tap the Magma Core and upgrade it: the first upgrade finishes free.', short: 'Upgrade the Magma Core', tab: 'base', target: 'build-p_magmacore', done: (s) => magmaCoreLevel(s) >= 2 },
  { text: 'More heat, more power: upgrade the Thermal Exchanger (or raise the Naval Academy).', short: 'Upgrade the Thermal Exchanger', tab: 'base', target: 'build-p_exchanger', done: (s) => level(s, 'exchanger') >= 2 || level(s, 'archive') >= 1 },
  { text: 'Into the Depths: QUICK DEPLOY your heroes and win Stage 1-1.', short: 'Win Depths Stage 1-1', tab: 'sublevel', target: 'exp-fight', done: (s) => s.sublevel.stage >= 1 },
  { text: 'Open Sonar Search and send your first fleet at a nearby Sea Monster. It only costs a little Oxygen (O₂).', short: 'Hunt your first Sea Monster', tab: 'map', target: 'sonar-search', done: (s) => s.stats.monstersKilled > 0 || s.marches.some((m) => m.target.type === 'monster') },
];
/** Paid once when the last step is done: enough ALLOY to forge a first piece of hero gear, plus a little to spend. */
export const TUTORIAL_REWARD: Grant[] = [{ type: 'crystals', amount: 100 }, { type: 'resources', bag: { orichalcum: 200 } }, { type: 'acceleratorMinutes', amount: 15 }];
/** Skip Tutorial (returning players, testing): straight to the Next Objective pill. The stipend is kept for finishing. */
export function skipTutorial(s: GameState): boolean {
  if (s.tutorial.done) return false;
  s.tutorial.done = true; s.tutorial.step = TUTORIAL.length;
  return true;
}
export function advanceTutorial(s: GameState): boolean {
  if (s.tutorial.done) return false;
  let changed = false;
  while (s.tutorial.step < TUTORIAL.length && TUTORIAL[s.tutorial.step].done(s)) { s.tutorial.step++; changed = true; }
  if (s.tutorial.step >= TUTORIAL.length) { s.tutorial.done = true; applyGrants(s, TUTORIAL_REWARD); log(s, 'Tutorial complete. The trench is yours to conquer. A commander\'s stipend has been added to your stores.'); return true; }
  return changed;
}

// ---------------- Red-dot badges ----------------
/**
 * A dock badge means "a finished reward is waiting here to be claimed", never "there is something you could do"
 * or "you have something unspent". The counts the core cannot see (other modules) come in through `x`.
 */
export interface BadgeInputs {
  /** Heroes with enough BioTags to recruit or raise a star. */
  heroActions: number;
  /** Dome extras: the AFK Salvage Chest and idle queues (main.ts). */
  baseExtras?: number;
  /** Depth Milestones reached and not yet claimed. */
  depthsMilestones: number;
  /** Sonar Contacts whose fleet is home with a reward to collect. */
  contactsReady: number;
  /** Open help requests from Covenant members that you can still answer today. */
  covenantHelp: number;
  /** Covenant Gifts ready to open, plus a Crucible rank payout waiting. */
  covenantClaims: number;
  /** Free claims in the Shop: the daily Supply Card payouts and the free daily pack. */
  shopClaims: number;
  /** Other claimable Quests-screen rewards: catch-up Milestones, mail and the Re-Supply Crate. */
  questExtras: number;
  /** Event rewards outside the points tiers (storm milestones). */
  eventExtras: number;
  /** A newly rotated event is live and the Events tab has not been opened since. */
  eventNew: boolean;
}
export function badges(s: GameState, x: BadgeInputs) {
  const ch = currentChapter(s);
  const quests = (ch?.quests.filter((q) => !s.quests.claimed.includes(q.id) && questDone(s, q)).length ?? 0)
    + (chapterChestReady(s) ? 1 : 0)
    + DAILY_QUESTS.filter((q) => !s.daily.claimed.includes(q.id) && dailyProgress(s, q.id) >= q.count).length
    + DAILY_MILESTONES.filter((m, i) => dailyPoints(s) >= m.points && !s.daily.milestonesClaimed.includes(i)).length
    + (loginClaimable(s) ? 1 : 0) + (loginBonusReady(s) ? 1 : 0) + x.questExtras;
  const events = eventWindows(s).reduce((a, w) => a + (w.active ? w.def.tiers.filter((t, i) => (s.events.points[w.key] ?? 0) >= t.points && !(s.events.claimed[w.key] ?? []).includes(i)).length : 0), 0)
    + liveReadyAll(s) + x.eventExtras + (x.eventNew ? 1 : 0);
  return {
    base: (supplyChestReady(s) ? 1 : 0) + (x.baseExtras ?? 0),
    quests, events,
    sublevel: x.depthsMilestones,
    heroes: x.heroActions,
    covenant: x.covenantHelp + x.covenantClaims,
    store: x.shopClaims,
    map: x.contactsReady,
    barracks: 0, research: 0, raids: 0,
  };
}
/** Chapter 1 and the first 45 minutes: the dock only points where the chapter does. */
export const NEW_COMMANDER_MS = 45 * 60_000;
export const newCommander = (s: GameState) => (currentChapter(s)?.n ?? 99) <= 1 && s.now - s.createdAt < NEW_COMMANDER_MS;
export const HEROES_COUNT = HEROES.length;
export { DAY };
