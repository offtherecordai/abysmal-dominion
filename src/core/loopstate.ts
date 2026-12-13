/**
 * Saved state for the Dome's engagement loops (core/loops.ts): Harvest Caches over the producers, Abyssal Roulette,
 * the Auto-Dredge Pass and its haul, and Covenant Pack Gift Chests. Kept free of game-logic imports so grants.ts and
 * the save code can reach it without import cycles. Created on first use; older saves simply have none yet.
 */
import type { GameState } from './state';
import type { Grant } from '../monetization/catalog';

export type AutoMode = 'dredge' | 'hunt';
/** A Covenant Gift Chest: dropped for every member when one of them buys a $4.99+ pack. */
export interface PackGift { id: string; from: string; pack: string; usd: number; at: number; claimed: boolean }
export interface AutoHaul { at: number; awayMs: number; mode: AutoMode; fleets: number; grants: Grant[] }
export interface LoopsState {
  /** Harvest Caches: when each producer's cache was last emptied (a missing plot counts from the commander's start). */
  harvest: Record<string, number>;
  roulette: {
    /** The round (a week) the counters below belong to. */
    round: number;
    /** UTC day of the last free spin. */
    freeDay: number;
    /** Spins this round, and the milestone chests opened. */
    spins: number; got: number[];
    /** Roulette Chips: each is one paid spin. Kept across rounds. */
    chips: number;
    /** The last spin's wedges, for the wheel to land on. */
    last: { at: number; picks: number[] } | null;
  };
  /** Auto-Dredge / Auto-Hunt Pass: active until, and what idle fleets do while you are away. */
  auto: { until: number; mode: AutoMode };
  /** What the idle fleets brought home while you were away, waiting to be claimed. */
  haul: AutoHaul | null;
  gifts: PackGift[];
}
export function newLoops(): LoopsState {
  return { harvest: {}, roulette: { round: -1, freeDay: -1, spins: 0, got: [], chips: 0, last: null }, auto: { until: 0, mode: 'dredge' }, haul: null, gifts: [] };
}
/** The loops state, made (or repaired) on first use. */
export function loops(s: GameState): LoopsState {
  const l = s.loops as Partial<LoopsState> | undefined;
  if (!l || !l.harvest || !l.roulette || !l.auto || !l.gifts) {
    const n = newLoops();
    s.loops = { ...n, ...(l ?? {}), harvest: l?.harvest ?? n.harvest, roulette: { ...n.roulette, ...(l?.roulette ?? {}) }, auto: { ...n.auto, ...(l?.auto ?? {}) }, gifts: l?.gifts ?? [], haul: l?.haul ?? null };
  }
  return s.loops!;
}
