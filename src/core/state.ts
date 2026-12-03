import { BUILDING_IDS, type BuildingId } from '../data/buildings';
import { RESEARCH } from '../data/research';
import { HEROES, type GearSlot, type RelicGear } from '../data/heroes';
import { emptySquad, type Squad, type TroopClass } from '../data/troops';
import type { FullResourceBag } from '../data/resources';
import { createWorld, type WorldState } from './world';

export const SAVE_VERSION = 1;

export type QueueKind = 'build' | 'research' | 'train';

export interface QueueItem {
  id: string;
  kind: QueueKind;
  /** building id / research id / troop class */
  target: string;
  /** Target level (build/research) or unit count (train). */
  amount: number;
  startAt: number;
  endAt: number;
}

export interface HeroState {
  id: string;
  stars: number;
  level: number;
  shards: number;
  gear: Partial<Record<GearSlot, RelicGear>>;
}

export interface March {
  id: string;
  target: { type: 'expedition' | 'tile'; id: string };
  squad: Squad;
  heroId: string | null;
  departAt: number;
  arriveAt: number;
  returnAt: number;
  resolved: boolean;
  report?: import('./combat').BattleReport;
  loot?: Partial<FullResourceBag>;
}

export interface PurchaseRecord { sku: string; at: number; receiptId: string; provider: string }

export interface GameState {
  version: number;
  createdAt: number;
  now: number;
  rngSeed: number;
  commander: string;
  resources: FullResourceBag;
  gems: number;
  buildings: Record<BuildingId, number>;
  research: Record<string, number>;
  troops: Squad;
  wounded: Squad;
  queues: { build: QueueItem[]; research: QueueItem | null; train: QueueItem | null };
  /** Timestamp until which the 2nd builder is active; Infinity-equivalent sentinel for permanent. */
  secondBuilderUntil: number;
  heroes: Record<string, HeroState>;
  abyssKeys: number;
  universalShards: number;
  recruitPity: number;
  speedupMinutes: number;
  vipPoints: number;
  lastVipLoginDay: number;
  monthlyCard: { until: number; lastClaimDay: number };
  seasonPass: { season: number; xp: number; premium: boolean; claimedFree: number[]; claimedPremium: number[] };
  purchases: PurchaseRecord[];
  /** SKU -> count purchased within its limit window. */
  purchaseCounters: Record<string, { count: number; windowStart: number }>;
  world: WorldState;
  marches: March[];
  log: { at: number; text: string }[];
  lastReport?: import('./combat').BattleReport;
}

export const PERMANENT = 8.64e15; // max Date ms

export function newGame(now = Date.now(), seed = 0x5eabed): GameState {
  const buildings = Object.fromEntries(BUILDING_IDS.map((id) => [id, 0])) as Record<BuildingId, number>;
  Object.assign(buildings, { obelisk: 2, habitat: 1, quarry: 1, ventrig: 1, kelpfarm: 1, barracks: 1 });
  const troops: Squad = { ironclad: 40, rifleman: 30, sapper: 15 };
  return {
    version: SAVE_VERSION,
    createdAt: now,
    now,
    rngSeed: seed,
    commander: 'Commander',
    resources: { obsidian: 2500, ventgas: 2000, rations: 2500, orichalcum: 300 },
    gems: 500,
    buildings,
    research: Object.fromEntries(RESEARCH.map((r) => [r.id, 0])),
    troops,
    wounded: emptySquad(),
    queues: { build: [], research: null, train: null },
    secondBuilderUntil: 0,
    heroes: {
      brack: { id: 'brack', stars: 1, level: 1, shards: 0, gear: {} },
      tamsin: { id: 'tamsin', stars: 1, level: 1, shards: 0, gear: {} },
    },
    abyssKeys: 3,
    universalShards: 0,
    recruitPity: 0,
    speedupMinutes: 60,
    vipPoints: 0,
    lastVipLoginDay: -1,
    monthlyCard: { until: 0, lastClaimDay: -1 },
    seasonPass: { season: 1, xp: 0, premium: false, claimedFree: [], claimedPremium: [] },
    purchases: [],
    purchaseCounters: {},
    world: createWorld(seed),
    marches: [],
    log: [{ at: now, text: 'The Obelisk hums to life on the trench floor. The Dominion awakens.' }],
  };
}

export function log(state: GameState, text: string) {
  state.log.unshift({ at: state.now, text });
  if (state.log.length > 60) state.log.length = 60;
}

let idCounter = 0;
export const uid = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${(idCounter++).toString(36)}`;

export const dayIndex = (ms: number) => Math.floor(ms / 86_400_000);

export function heroDefined(id: string) { return HEROES.some((h) => h.id === id); }
export type { TroopClass };
