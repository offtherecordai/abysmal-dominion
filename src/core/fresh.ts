/**
 * Fresh-save shapes for the Trench Map nodes and the Covenant. Kept apart from gather.ts and covenant.ts
 * (which depend on state.ts) so state.ts can build a new game without an import cycle.
 */
import type { CovOrder } from './covorder';
import { DOCTRINES, FOUNDED_COLOR } from '../data/covenant';

export type NodeKind = 'kelp' | 'gas' | 'ore' | 'alloy' | 'isotope';
/**
 * A Strata Pocket on the Trench Map (saves call them nodes). `at`: where it sits on the seabed, in world units. Its
 * cell id names the map cell nearest to it (layouts before version 5 had no `at` and sat beside that cell).
 */
export interface ResourceNode { id: string; kind: NodeKind; level: number; tileId: string; amount: number; max: number; respawnAt: number; at?: { x: number; y: number } }
export interface GatherState {
  nodes: ResourceNode[]; /** Layout version: the pockets are laid out afresh when it changes. */ v?: number;
  /** Per pocket: the occupant window (slot number) that is over early: driven off by your fleet, or already contested. */
  cleared?: Record<string, number>;
}
export const newGather = (): GatherState => ({ nodes: [] });

export interface CovenantState {
  id: string | null; name: string; tag: string; color: string; joinedAt: number; founded: boolean;
  /** The charter: tier titles, Warlord Badges, locks and Covenant Flags (core/covorder.ts). */
  order?: CovOrder;
  /** Simulated members the Warlord removed. */
  kicked?: string[];
  /** Covenant Shop: Honor spent and today's purchases. Kept here (not on the territory) so server-mode members have it too. */
  merit?: { spent: number; day: number; bought: Record<string, number> };
  /** Honor: your contribution score (assists and donations). */
  honor: number;
  doctrines: Record<string, { level: number; xp: number }>;
  assist: { day: number; count: number; helped: string[] };
  donations: { day: number; count: number; /** Tech donation charges held, and when the oldest missing one started recharging. */ charges?: number; chargeAt?: number };
  lastTick: number;
  /** Simulated rallies you have joined (one join each). */
  joined: string[];
  /** Covenant Gifts opened today (core/covgifts.ts). */
  gifts?: { day: number; claimed: string[] };
}
const freshDoctrines = () => Object.fromEntries(DOCTRINES.map((d) => [d.id, { level: 0, xp: 0 }]));
export const newCovenant = (): CovenantState => ({
  id: null, name: '', tag: '', color: FOUNDED_COLOR, joinedAt: 0, founded: false, honor: 0,
  doctrines: freshDoctrines(), assist: { day: -1, count: 0, helped: [] }, donations: { day: -1, count: 0 }, lastTick: 0, joined: [],
});

/** Covenant territory (core/territory.ts): structures on the seabed, the reserves that pay for them, Accords and pins. */
export type StructureKindLite = 'bastion' | 'pylon' | 'lure';
export interface TerrStructure { id: string; kind: StructureKindLite; X: number; Y: number; builtAt: number; by: string }
export type PinKindLite = 'anchor' | 'target' | 'defend';
export interface TacticalPin { id: string; kind: PinKindLite; X: number; Y: number; label: string; by: string; at: number }
/** A 30-minute Abyssal Hunt: a Trench Behemoth summoned at the Lure. `hp` is out of `maxHp` hull points. */
export interface AbyssalHunt {
  startAt: number; endAt: number; maxHp: number; hp: number; tickAt: number; strikes: number; over?: boolean;
  /** Kraken Hunt: started by the 48-hour schedule (not the Lure), and the milestone chests paid when it ended. */
  auto?: boolean; paid?: { cov: number; mine: number };
}
export type AccordLite = 'allied' | 'truce' | 'neutral' | 'hostile';
export interface TerritoryState {
  /** The Covenant this territory belongs to: it resets when you join, found or leave one. */ covId: string | null;
  structures: TerrStructure[];
  /** Covenant Alloy & Isotope Reserves. */ reserves: { orichalcum: number; isotope: number };
  tickAt: number;
  /** Diplomacy by Covenant tag (missing = Neutral). */ accords: Record<string, AccordLite>;
  pins: TacticalPin[];
  lure: { charge: number; hunt: AbyssalHunt | null; fed: { day: number; count: number } };
  contrib: { day: number; count: number };
  /** Covenant Shop: Honor spent, and today's purchases by item. */ merit: { spent: number; day: number; bought: Record<string, number> };
  serial: number;
  /** Contested territory (core/beacons.ts): rival beacons you burned (until when), your Pylons a rival burned (until when), the last raid slot, and when this territory began. */
  burned?: Record<string, number>; scorched?: Record<string, number>; raidSlot?: number; since?: number;
  /** A server Covenant's territory (core/territory.ts, server/src/covterritory.ts): structures, reserves and pins are
   *  shared by every member; changes made in this save wait in `out` until the server applies them to the board. */
  real?: boolean; out?: TerrOp[];
  /** A server Covenant: Hostile Covenants' real beacons, mirrored by the server from their boards. */
  rivalsAt?: number;
  rivals?: { id: string; kind: 'bastion' | 'pylon'; X: number; Y: number; tag: string; name: string; color: string; level: number; burnedUntil: number; power: number }[];
}
export type TerrOp =
  | { id: string; op: 'build'; kind: 'bastion' | 'pylon' | 'lure'; X: number; Y: number }
  | { id: string; op: 'dismantle'; sid: string }
  | { id: string; op: 'contribute'; res: 'orichalcum' | 'isotope'; amount: number }
  | { id: string; op: 'pin'; kind: string; X: number; Y: number; label: string }
  | { id: string; op: 'unpin'; pid: string }
  | { id: string; op: 'feed'; n: number }
  | { id: string; op: 'hunt' }
  | { id: string; op: 'strike'; dmg: number; hunt: number }
  | { id: string; op: 'burn'; target: string }
  | { id: string; op: 'repair'; sid: string };
export const newTerritory = (covId: string | null = null, now = 0): TerritoryState => ({
  covId, structures: [], reserves: { orichalcum: 0, isotope: 0 }, tickAt: now, accords: {}, pins: [],
  lure: { charge: 0, hunt: null, fed: { day: -1, count: 0 } }, contrib: { day: -1, count: 0 }, merit: { spent: 0, day: -1, bought: {} }, serial: 0, since: now,
});
