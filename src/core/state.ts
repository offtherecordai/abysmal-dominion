import type { BuildingId } from '../data/buildings';
import { PLOTS } from '../data/dome';
import { RESEARCH } from '../data/research';
import type { GearItem, GearPiece, GearSlot } from '../data/heroes';
import { emptySquad, type Squad } from '../data/troops';
import type { FullResourceBag } from '../data/resources';
import type { StatKey } from '../data/content';
import { DEFAULT_COMPLIANCE, type ComplianceConfig } from '../monetization/compliance';
import type { Grant } from '../monetization/catalog';
import { createWorld, type WorldState } from './world';
import type { ResourceId } from '../data/resources';
import { newCovenant, newGather } from './fresh';
import type { BattleReport } from './combat';
import type { IntelState } from './intel';
import type { CovenantState, GatherState } from './fresh';
import type { CombatReport } from './reports';

export const SAVE_VERSION = 3;
export const PERMANENT = 8.64e15;
export const DAY = 86_400_000;
export const HOUR = 3_600_000;
export const MIN = 60_000;
export const PEACE_DAYS = 3;
export type ResourceBagLite = Partial<Record<'obsidian' | 'ventgas' | 'rations' | 'orichalcum', number>>;

export type QueueKind = 'build' | 'research' | 'train' | 'repair';
export interface QueueItem {
  id: string; kind: QueueKind;
  /** plot id (build) · research id · troop class */
  target: string;
  /** building being constructed (build only) */
  building?: BuildingId;
  amount: number; startAt: number; endAt: number;
  helpsReceived?: number; helpRequested?: boolean;
  /** Repair only: the damaged subs in the bay. */
  squad?: Squad;
}

export interface HeroState { id: string; stars: number; level: number; xp: number; shards: number; skills: [number, number, number]; gear: Partial<Record<GearSlot, GearPiece>> }
export interface PlotState { building: BuildingId | null; level: number }

export interface March {
  /** 'player' = simulated rival; 'realplayer' = another account on the game server (id = their user id). */
  id: string; target: { type: 'monster' | 'tile' | 'player' | 'realplayer' | 'intel' | 'node'; id: string }; squad: Squad;
  /** Lead hero (heroIds[0]); kept for older saves and the game server. */
  heroId: string | null;
  /** Up to three heroes sailing with the fleet, lead first. */
  heroIds?: string[];
  allies?: number; departAt: number; arriveAt: number; returnAt: number; resolved: boolean; loot?: Grant[];
  /** The fleet stays at its target until this time (gathering), then sails home. */
  holdUntil?: number;
  /** Gathering: the node, the resource and how much the cargo holds will bring home. */
  gather?: { nodeId: string; res: ResourceId; amount: number };
  /** Trench Kraken rally: the 5-minute join window, then the launch (departAt = launchAt). */
  rally?: { leader: string; you: boolean; startAt: number; launchAt: number; joiners: { name: string; power: number; at: number }[] };
  /** Real raids only: shared id on both players' saves, and the defender's display name. */
  raidId?: string; targetName?: string;
}

/** A raid by a real player that is on its way to this dome (server mode). */
export interface RealIncoming { raidId: string; attackerId: string; attackerName: string; troops: number; arriveAt: number }

export interface ActiveOffer {
  id: string; trigger: OfferTrigger; title: string; subtitle: string; usd: number; grants: Grant[];
  valuePct: number; createdAt: number; expiresAt: number; purchased: boolean;
}
export type OfferTrigger = 'resource_shortfall' | 'long_timer' | 'battle_lost' | 'obelisk_tier' | 'tutorial_done' | 'builder_busy' | 'stamina_empty';

export interface PvpState {
  shieldUntil: number;
  /** Newcomer protection; ends early the moment you attack another commander. */
  peaceUntil: number;
  scouted: Record<string, number>;
  /** Last time each target was raided by you (their loot refills over 6h). */
  raidedAt: Record<string, number>;
  nextIncomingAt: number;
  incoming: { attacker: string; alliance: string; squad: Squad; tier: number; arriveAt: number } | null;
  history: { at: number; dir: 'out' | 'in'; name: string; won: boolean; loot: ResourceBagLite; real?: boolean }[];
  wins: number;
  /** Server mode: raids launched by real players against this dome. */
  realIncoming?: RealIncoming[];
}

export function newPvp(now: number): PvpState {
  return { shieldUntil: 0, peaceUntil: now + PEACE_DAYS * DAY, scouted: {}, raidedAt: {}, nextIncomingAt: now + PEACE_DAYS * DAY + 4 * HOUR, incoming: null, history: [], wins: 0 };
}

export interface PurchaseRecord { sku: string; at: number; receiptId: string; provider: string; usd: number }

export interface GameState {
  /** Last surge announcement logged (dedupe). */
  surgeLogKey?: string;
  /** Server mode: the real alliance this commander belongs to. */
  alliance?: { id: string; name: string; tag: string } | null;
  /** Server mode: user ids whose chat messages are hidden. */
  blocked?: string[];
  version: number; createdAt: number; now: number; rngSeed: number; commander: string;
  resources: FullResourceBag; gems: number; stamina: number;
  /**
   * Searchlight Charge (like stamina: +1 every 5 minutes up to the cap; items may push it past the cap),
   * Small Battery Cells (+30) and Heavy Battery Packs (+100), and today's Instant Crystal Refills.
   */
  charge: number; batteryCells: number; batteryPacks: number; chargeRefills: { day: number; count: number };
  /** Sonar Radar Intel contacts and the Radar Array level (core/intel.ts). */
  intel: IntelState;
  plots: Record<string, PlotState>;
  research: Record<string, number>;
  troops: Squad; wounded: Squad;
  queues: { build: QueueItem[]; research: QueueItem | null; train: QueueItem | null; repair: QueueItem | null };
  builderDroneUntil: number;
  heroes: Record<string, HeroState>;
  silverKeys: number; goldKeys: number; universalShards: number; skillManuals: number; relicEssence: number;
  /** Hero XP items (100 XP each). */
  combatManuals: number;
  /** Unequipped gear pieces. */
  armory: GearItem[];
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
  /** Expedition: deepest stage cleared, idle salvage chest timer, and the 3-hero vanguard. */
  expedition: { stage: number; idleSince: number; heroes: string[] };
  arena: { rating: number; day: number; attempts: number };
  tutorial: { step: number; done: boolean };
  introSeen: boolean;
  /** Live-ops compensation/mail ids already claimed. */
  mailClaimed: string[];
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
  /** Harvestable Kelp Groves, Gas Vents and Ore Veins on the Trench Map. */
  gather: GatherState;
  /** The offline Covenant (server mode uses `alliance`). */
  covenant: CovenantState;
  /** Readable combat reports, newest first. */
  reports: CombatReport[];
  pvp: PvpState;
  log: { at: number; text: string }[];
  lastReport?: BattleReport & { title: string };
}

export const STAT_KEYS: StatKey[] = ['troopsTrained', 'monstersKilled', 'recruits', 'buildsCompleted', 'researchCompleted', 'rallies', 'tilesCaptured', 'arenaWins', 'bountiesDone', 'staminaSpent', 'helpsRequested', 'gearUpgrades', 'raidsWon'];
const zeroStats = () => Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Record<StatKey, number>;
export const dayIndex = (ms: number) => Math.floor(ms / DAY);

export function newGame(now = Date.now(), seed = 0x5eabed): GameState {
  const plots: Record<string, PlotState> = Object.fromEntries(PLOTS.map((p) => [p.id, { building: null, level: 0 }]));
  const put = (id: string, b: BuildingId, lvl: number) => { plots[id] = { building: b, level: lvl }; };
  put('p_obelisk', 'obelisk', 1); put('p_furnace', 'furnace', 1); put('p_dome', 'dome', 1); put('p_barracks', 'barracks', 1);
  put('o1', 'quarry', 1); put('o2', 'ventrig', 1); put('o3', 'kelpfarm', 1);
  return {
    version: SAVE_VERSION, createdAt: now, now, rngSeed: seed, commander: 'Commander',
    resources: { obsidian: 1800, ventgas: 1500, rations: 1800, orichalcum: 150 }, gems: 300, stamina: 120, charge: 120, batteryCells: 2, batteryPacks: 1, chargeRefills: { day: 0, count: 0 },
    intel: { level: 1, xp: 0, done: 0, batch: -1, serial: 0, contacts: [], beacons: 1, forced: { day: 0, count: 0 } },
    plots, research: Object.fromEntries(RESEARCH.map((r) => [r.id, 0])),
    troops: { ironclad: 40, rifleman: 30, sapper: 15, rally: 0 }, wounded: emptySquad(),
    queues: { build: [], research: null, train: null, repair: null }, builderDroneUntil: 0,
    heroes: { rory: { id: 'rory', stars: 1, level: 1, xp: 0, shards: 0, skills: [1, 1, 1], gear: {} } },
    silverKeys: 1, goldKeys: 0, universalShards: 0, skillManuals: 0, relicEssence: 0, combatManuals: 20, armory: [], pity: { silverEpic: 0, goldMythic: 0 },
    speedupMinutes: 30, vipPoints: 0,
    thermal: { integrity: 100, gasOut: false },
    stats: zeroStats(),
    daily: { day: dayIndex(now), base: zeroStats(), claimed: [], milestonesClaimed: [] },
    quests: { chapter: 1, claimed: [] },
    login: { streak: 0, lastClaimDay: -1 },
    chests: { supplyReadyAt: now, beaconDay: -1 },
    bounties: { done: [] },
    events: { points: {}, claimed: {} },
    expedition: { stage: 0, idleSince: now, heroes: [] },
    arena: { rating: 1000, day: dayIndex(now), attempts: 0 },
    tutorial: { step: 0, done: false }, introSeen: false, mailClaimed: [],
    monthlyCards: { basic: { until: 0, lastClaimDay: -1 }, elite: { until: 0, lastClaimDay: -1 } },
    seasonPass: { season: 1, startedAt: now, xp: 0, premium: false, claimedFree: [], claimedPremium: [] },
    skins: { owned: ['default'], equipped: 'default' },
    offers: [], offerLog: {}, popups: { day: dayIndex(now), count: 0, lastAt: 0, queue: [] }, seenTier: 1,
    purchases: [], purchaseCounters: {}, totalSpendUsd: 0,
    compliance: { ...DEFAULT_COMPLIANCE },
    world: createWorld(seed), marches: [], gather: newGather(), covenant: newCovenant(), reports: [], pvp: newPvp(now),
    log: [{ at: now, text: 'The Magma Core sputters to life inside a salvaged bathysphere. The cold presses in.' }],
  };
}

export function log(state: GameState, text: string) {
  state.log.unshift({ at: state.now, text });
  if (state.log.length > 80) state.log.length = 80;
}

/** Unique-enough id for queue items and marches. No module counter: the game server freezes module globals between requests. */
export const uid = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
