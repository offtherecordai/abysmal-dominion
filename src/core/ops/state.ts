/**
 * Saved state for the Trench Ops side-modes: the Abyssal Crucible, the Deep-Core Dive, Sonar Salvage and the Leviathan
 * Trial. Kept free of game-logic imports so the save code can use it without import cycles. Every counter that resets
 * is stamped with the UTC day (or 48-hour cycle / week) it belongs to, so a refresh never loses a run.
 */
import type { GameState } from '../state';
import type { CargoTier, EscortSub, Freighter, TelemetryEntry } from './freighterEscort';

export interface CrucibleOps {
  /** The 5-hero defense squad other commanders fight (slots 0-1 front, 2-4 back). */
  defense: string[];
  /** The attack squad ('' slots fall back to the Strike Squad). */
  attack: string[];
  tokens: number;
  /** Seeds the three simulated opponents; Refresh Targets bumps it. */
  seed: number; refreshAt: number;
  /** Crucible Sonar Passes bought today (each is one more challenge). */
  passes: { day: number; n: number };
  /** Daily rank payout and weekly season chest: the last day / week paid, and the best rating this week. */
  paidDay: number; paidWeek: number; weekBest: number;
  /** Exchange Shop buys this week, by item. */
  shop: { week: number; bought: Record<string, number> };
}
export interface DiveHero { hp: number; energy: number }
export interface DiveRun {
  cycle: number; floor: number;
  /** Node ids cleared on this floor (the current position is the last one). */
  path: string[];
  /** Hull (fraction of max) and energy per hero: carried from node to node. 0 hull = fallen. */
  heroes: Record<string, DiveHero>;
  squad: string[];
  relics: string[];
  /** Relic choices waiting after a won fight. */
  draft: string[] | null;
  /** A Sunken Blackbox waiting for a choice (its node id). */
  event: string | null;
  /** The Thermal Vent already used (one choice per vent). */
  vented?: string;
  done: boolean;
}
export interface DiveOps { run: DiveRun | null; pearls: number; best: number; shop: { cycle: number; bought: Record<string, number> } }
export interface SonarOps {
  day: number; depth: number; charges: number; claws: number;
  /** Seed of the current grid; 49 cells: -1 fogged, else revealed. */
  grid: number;
  revealed: number[];
  /** Caches found but not yet extracted, and caches extracted. */
  found: number[]; taken: number[];
  beacon: boolean;
}
export interface TrialOps { day: number; attempts: number; best: number; manual: boolean; chests: number[]; history: { day: number; best: number }[]; /** Days whose leaderboard payout mail was sent. */ paid?: number[] }
/** Sunken Freighter Escort (core/ops/freighterEscort.ts). Daily counters are stamped with their UTC day. */
export interface FreighterOps {
  day: number; dispatched: number; raids: number;
  /** Rival freighters you ambushed today (one ambush each). */
  hit: string[];
  /** The manifest of the next freighter, upgrade rolls so far, and rolls since the last Hadal Vault. */
  manifest: CargoTier; rolls: number; pity: number;
  escort: string[]; sub: EscortSub;
  fleet: Freighter[];
  log: TelemetryEntry[]; logSeq: number;
  /** Seeds the radar sweep (Refresh Radar bumps it) and the voyage rolls; the next freighter id. */
  seed: number; radarAt: number; next: number;
}
export interface OpsState { crucible: CrucibleOps; dive: DiveOps; sonar: SonarOps; trial: TrialOps; freighter: FreighterOps }

export const newOps = (): OpsState => ({
  crucible: { defense: ['', '', '', '', ''], attack: ['', '', '', '', ''], tokens: 0, seed: 1, refreshAt: 0, passes: { day: -1, n: 0 }, paidDay: -1, paidWeek: -1, weekBest: 0, shop: { week: -1, bought: {} } },
  dive: { run: null, pearls: 0, best: 0, shop: { cycle: -1, bought: {} } },
  sonar: { day: -1, depth: 1, charges: 0, claws: 0, grid: 0, revealed: [], found: [], taken: [], beacon: false },
  trial: { day: -1, attempts: 0, best: 0, manual: false, chests: [], history: [] },
  freighter: { day: -1, dispatched: 0, raids: 0, hit: [], manifest: 0, rolls: 0, pity: 0, escort: ['', '', '', '', ''], sub: 'sentinel', fleet: [], log: [], logSeq: 0, seed: 1, radarAt: 0, next: 1 },
});

const five = (v: unknown) => { const a = Array.isArray(v) ? v : []; return Array.from({ length: 5 }, (_, i) => (typeof a[i] === 'string' ? a[i] as string : '')); };
export function normalizeOps(raw: Partial<OpsState> | undefined): OpsState {
  const b = newOps(), r = raw ?? {};
  const crucible = { ...b.crucible, ...(r.crucible ?? {}) } as CrucibleOps;
  crucible.defense = five(crucible.defense); crucible.attack = five(crucible.attack);
  crucible.passes = { ...b.crucible.passes, ...(crucible.passes ?? {}) }; crucible.shop = { week: crucible.shop?.week ?? -1, bought: { ...(crucible.shop?.bought ?? {}) } };
  const dive = { ...b.dive, ...(r.dive ?? {}) } as DiveOps;
  dive.shop = { cycle: dive.shop?.cycle ?? -1, bought: { ...(dive.shop?.bought ?? {}) } };
  const sonar = { ...b.sonar, ...(r.sonar ?? {}) } as SonarOps;
  for (const k of ['revealed', 'found', 'taken'] as const) sonar[k] = Array.isArray(sonar[k]) ? sonar[k].filter((n) => Number.isInteger(n)) : [];
  const trial = { ...b.trial, ...(r.trial ?? {}) } as TrialOps;
  trial.chests = Array.isArray(trial.chests) ? trial.chests : []; trial.history = Array.isArray(trial.history) ? trial.history.slice(0, 14) : []; trial.paid = Array.isArray(trial.paid) ? trial.paid.slice(-14) : [];
  const fr = { ...b.freighter, ...(r.freighter ?? {}) } as FreighterOps;
  fr.escort = five(fr.escort); fr.hit = Array.isArray(fr.hit) ? fr.hit.filter((x) => typeof x === 'string').slice(-20) : [];
  fr.fleet = Array.isArray(fr.fleet) ? fr.fleet.filter((x) => x && typeof x.id === 'string' && Array.isArray(x.cargo)).map((x) => ({ ...x, raids: Array.isArray(x.raids) ? x.raids : [], backup: x.backup ?? null })).slice(-6) : [];
  fr.log = Array.isArray(fr.log) ? fr.log.filter((x) => x && typeof x.id === 'string').slice(0, 30) : [];
  if (![0, 1, 2].includes(fr.manifest)) fr.manifest = 0;
  if (fr.sub !== 'sentinel' && fr.sub !== 'striker') fr.sub = 'sentinel';
  return { crucible, dive, sonar, trial, freighter: fr };
}
/** The side-mode state, created or repaired in place. */
export function ops(s: GameState): OpsState {
  const o = s.ops as OpsState | undefined;
  if (!o || !o.crucible || !o.dive || !o.sonar || !o.trial || !o.freighter) s.ops = normalizeOps(o);
  return s.ops;
}
