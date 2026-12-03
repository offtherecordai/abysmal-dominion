import type { BuildingId } from '../data/buildings';
import { PLOTS } from '../data/dome';
import { RESEARCH } from '../data/research';
import type { GearPiece, GearSlot } from '../data/heroes';
import { emptySquad, type Squad } from '../data/troops';
import type { FullResourceBag } from '../data/resources';
import type { StatKey } from '../data/content';
import { DEFAULT_COMPLIANCE, type ComplianceConfig } from '../monetization/compliance';
import type { Grant } from '../monetization/catalog';
import { createWorld, type WorldState } from './world';
import type { BattleReport } from './combat';

export const SAVE_VERSION = 2;
export const PERMANENT = 8.64e15;
export const DAY = 86_400_000;
export const HOUR = 3_600_000;
export const MIN = 60_000;

export type QueueKind = 'build' | 'research' | 'train';
export interface QueueItem {
  id: string; kind: QueueKind;
  /** plot id (build) · research id · troop class */
  target: string;
  /** building being constructed (build only) */
  building?: BuildingId;
  amount: number; startAt: number; endAt: number;
  helpsReceived?: number; helpRequested?: boolean;
}

export interface HeroState { id: string; stars: number; level: number; shards: number; skills: [number, number]; gear: Partial<Record<GearSlot, GearPiece>> }
export interface PlotState { building: BuildingId | null; level: number }

export interface March {
  id: string; target: { type: 'beast' | 'tile'; id: string }; squad: Squad; heroId: string | null;
  allies?: number; departAt: number; arriveAt: number; returnAt: number; resolved: boolean; loot?: Grant[];
}

export interface ActiveOffer {
  id: string; trigger: OfferTrigger; title: string; subtitle: string; usd: number; grants: Grant[];
  valuePct: number; createdAt: number; expiresAt: number; purchased: boolean;
}
export type OfferTrigger = 'resource_shortfall' | 'long_timer' | 'battle_lost' | 'obelisk_tier' | 'tutorial_done' | 'builder_busy' | 'stamina_empty';

export interface PurchaseRecord { sku: string; at: number; receiptId: string; provider: string; usd: number }

export interface GameState {
  version: number; createdAt: number; now: number; rngSeed: number; commander: string;
  resources: FullResourceBag; gems: number; stamina: number;
  plots: Record<string, PlotState>;
  research: Record<string, number>;
  troops: Squad; wounded: Squad;
  queues: { build: QueueItem[]; research: QueueItem | null; train: QueueItem | null };
  builderDroneUntil: number;
  heroes: Record<string, HeroState>;
  silverKeys: number; goldKeys: number; universalShards: number; skillManuals: number; relicEssence: number;
  pity: { silverEpic: number; goldMythic: number };
  speedupMinutes: number;
  vipPoints: number;
  thermal: { integrity: number; gasOut: boolean };
  stats: Record<StatKey, number>;
  /** Snapshot of stats at the start of the current day (daily quest progress = stats - dailyBase). */
  daily: { day: number; base: Record<StatKey, number>; claimed: string[]; milestonesClaimed: number[] };
  quests: { chapter: number; claimed: string[] };
  login: { streak: number; lastClaimDay: number };
  chests: { supplyReadyAt: number; beaconDay: number };
  bounties: { done: string[] };
  events: { points: Record<string, number>; claimed: Record<string, number[]> };
  expedition: { stage: number; idleSince: number };
  arena: { rating: number; day: number; attempts: number };
  tutorial: { step: number; done: boolean };
  monthlyCards: Record<'basic' | 'elite', { until: number; lastClaimDay: number }>;
  seasonPass: { season: number; startedAt: number; xp: number; premium: boolean; claimedFree: number[]; claimedPremium: number[] };
  skins: { owned: string[]; equipped: string };
  offers: ActiveOffer[];
  offerLog: Partial<Record<OfferTrigger, number>>;
  popups: { day: number; count: number; lastAt: number; queue: string[] };
  seenTier: number;
  purchases: PurchaseRecord[];
  purchaseCounters: Record<string, { count: number; windowStart: number }>;
  totalSpendUsd: number;
  compliance: ComplianceConfig;
  world: WorldState;
  marches: March[];
  log: { at: number; text: string }[];
  lastReport?: BattleReport & { title: string };
}

export const STAT_KEYS: StatKey[] = ['troopsTrained', 'beastsKilled', 'recruits', 'buildsCompleted', 'researchCompleted', 'rallies', 'tilesCaptured', 'arenaWins', 'bountiesDone', 'staminaSpent', 'helpsRequested', 'gearUpgrades'];
const zeroStats = () => Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Record<StatKey, number>;
export const dayIndex = (ms: number) => Math.floor(ms / DAY);

export function newGame(now = Date.now(), seed = 0x5eabed): GameState {
  const plots: Record<string, PlotState> = Object.fromEntries(PLOTS.map((p) => [p.id, { building: null, level: 0 }]));
  const put = (id: string, b: BuildingId, lvl: number) => { plots[id] = { building: b, level: lvl }; };
  put('p_obelisk', 'obelisk', 1); put('p_furnace', 'furnace', 1); put('p_dome', 'dome', 1); put('p_barracks', 'barracks', 1);
  put('o1', 'quarry', 1); put('o2', 'ventrig', 1); put('o3', 'kelpfarm', 1);
  return {
    version: SAVE_VERSION, createdAt: now, now, rngSeed: seed, commander: 'Commander',
    resources: { obsidian: 1800, ventgas: 1500, rations: 1800, orichalcum: 150 }, gems: 300, stamina: 120,
    plots, research: Object.fromEntries(RESEARCH.map((r) => [r.id, 0])),
    troops: { ironclad: 40, rifleman: 30, sapper: 15 }, wounded: emptySquad(),
    queues: { build: [], research: null, train: null }, builderDroneUntil: 0,
    heroes: { brack: { id: 'brack', stars: 1, level: 1, shards: 0, skills: [1, 1], gear: {} } },
    silverKeys: 1, goldKeys: 0, universalShards: 0, skillManuals: 0, relicEssence: 0, pity: { silverEpic: 0, goldMythic: 0 },
    speedupMinutes: 30, vipPoints: 0,
    thermal: { integrity: 100, gasOut: false },
    stats: zeroStats(),
    daily: { day: dayIndex(now), base: zeroStats(), claimed: [], milestonesClaimed: [] },
    quests: { chapter: 1, claimed: [] },
    login: { streak: 0, lastClaimDay: -1 },
    chests: { supplyReadyAt: now, beaconDay: -1 },
    bounties: { done: [] },
    events: { points: {}, claimed: {} },
    expedition: { stage: 0, idleSince: now },
    arena: { rating: 1000, day: dayIndex(now), attempts: 0 },
    tutorial: { step: 0, done: false },
    monthlyCards: { basic: { until: 0, lastClaimDay: -1 }, elite: { until: 0, lastClaimDay: -1 } },
    seasonPass: { season: 1, startedAt: now, xp: 0, premium: false, claimedFree: [], claimedPremium: [] },
    skins: { owned: ['default'], equipped: 'default' },
    offers: [], offerLog: {}, popups: { day: dayIndex(now), count: 0, lastAt: 0, queue: [] }, seenTier: 1,
    purchases: [], purchaseCounters: {}, totalSpendUsd: 0,
    compliance: { ...DEFAULT_COMPLIANCE },
    world: createWorld(seed), marches: [],
    log: [{ at: now, text: 'The Obelisk sputters to life inside a salvaged bathysphere. The cold presses in.' }],
  };
}

export function log(state: GameState, text: string) {
  state.log.unshift({ at: state.now, text });
  if (state.log.length > 80) state.log.length = 80;
}

let idCounter = 0;
export const uid = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${(idCounter++).toString(36)}`;
