/**
 * Fresh-save shapes for the Trench Map nodes and the Covenant. Kept apart from gather.ts and covenant.ts
 * (which depend on state.ts) so state.ts can build a new game without an import cycle.
 */
import { DOCTRINES, FOUNDED_COLOR } from '../data/covenant';

export type NodeKind = 'kelp' | 'gas' | 'ore' | 'alloy' | 'isotope';
/** A Strata Pocket on the Trench Map (saves call them nodes). `tileId`: the trench cell it sits beside. */
export interface ResourceNode { id: string; kind: NodeKind; level: number; tileId: string; amount: number; max: number; respawnAt: number }
export interface GatherState {
  nodes: ResourceNode[]; /** Layout version: pockets are re-seeded by depth ring when it changes. */ v?: number;
  /** Per pocket: the occupant window (slot number) that is over early: driven off by your fleet, or already contested. */
  cleared?: Record<string, number>;
}
export const newGather = (): GatherState => ({ nodes: [] });

export interface CovenantState {
  id: string | null; name: string; tag: string; color: string; joinedAt: number; founded: boolean;
  /** Honor: your contribution score (assists and donations). */
  honor: number;
  doctrines: Record<string, { level: number; xp: number }>;
  assist: { day: number; count: number; helped: string[] };
  donations: { day: number; count: number };
  lastTick: number;
  /** Simulated rallies you have joined (one join each). */
  joined: string[];
}
const freshDoctrines = () => Object.fromEntries(DOCTRINES.map((d) => [d.id, { level: 0, xp: 0 }]));
export const newCovenant = (): CovenantState => ({
  id: null, name: '', tag: '', color: FOUNDED_COLOR, joinedAt: 0, founded: false, honor: 0,
  doctrines: freshDoctrines(), assist: { day: -1, count: 0, helped: [] }, donations: { day: -1, count: 0 }, lastTick: 0, joined: [],
});
