/**
 * Sonar Salvage: a daily 7 × 7 seabed under fog. Each Sonar Pulse clears one tile and rings it by what lies in the
 * 8 tiles around it: teal (empty seabed), purple (a buried cache or the Master Beacon nearby) or red (a mine or an
 * unstable vent nearby; it outranks purple). Pulsing a mine costs an extra charge. A cache found is lifted with a
 * Deep-Claw. Finding the Master Beacon, or clearing 80% of the seabed, opens the next Sonar Depth (richer loot).
 *
 * The seabed is laid out from a seed, so the browser and the server agree on every tile.
 */
import type { Grant } from '../../monetization/catalog';
import { applyGrants } from '../grants';
import { dayIndex, type GameState } from '../state';
import { ops, type SonarOps } from './state';

export const SIZE = 7, CELLS = SIZE * SIZE;
export const DAILY_CHARGES = 8, DAILY_CLAWS = 2;
export const CLEAR_TO_DESCEND = 0.8;
export type Cell = 'empty' | 'cache' | 'mine' | 'beacon';
export type Ring = 'teal' | 'purple' | 'red';

function rng(seed: number) {
  let s = seed | 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** The seabed for a grid seed and depth: 5 caches, 1 Master Beacon, and more mines the deeper it goes. */
export function layout(seed: number, depth: number): Cell[] {
  const r = rng(seed), cells: Cell[] = Array(CELLS).fill('empty');
  const place = (kind: Cell, n: number) => { let left = n, guard = 0; while (left > 0 && guard++ < 999) { const i = Math.floor(r() * CELLS); if (cells[i] === 'empty') { cells[i] = kind; left--; } } };
  place('beacon', 1); place('cache', 5); place('mine', Math.min(10, 4 + depth));
  return cells;
}
export const neighbours = (i: number) => {
  const x = i % SIZE, y = Math.floor(i / SIZE), out: number[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < SIZE && ny < SIZE) out.push(ny * SIZE + nx); }
  return out;
};
export function ringOf(cells: Cell[], i: number): Ring {
  const n = neighbours(i).map((k) => cells[k]);
  return n.includes('mine') ? 'red' : n.some((c) => c === 'cache' || c === 'beacon') ? 'purple' : 'teal';
}

const gridSeed = (s: GameState, day: number, depth: number) => (Math.imul(day + 1, 0x9e3779b1) ^ Math.imul(depth, 0x85ebca77) ^ (s.createdAt % 0x7fffffff)) | 0;
/** Today's sonar, reset at 00:00 UTC (charges and claws refill; the depth carries over). */
export function sonar(s: GameState): SonarOps {
  const o = ops(s).sonar, day = dayIndex(s.now);
  if (o.day !== day) {
    Object.assign(o, { day, charges: DAILY_CHARGES, claws: DAILY_CLAWS, grid: gridSeed(s, day, o.depth), revealed: [], found: [], taken: [], beacon: false });
  }
  return o;
}
export const cellsOf = (s: GameState) => { const o = sonar(s); return layout(o.grid, o.depth); };
export const clearedShare = (o: SonarOps) => o.revealed.length / CELLS;
export const canDescend = (o: SonarOps) => o.beacon || clearedShare(o) >= CLEAR_TO_DESCEND;

/** What one Deep-Claw lifts from a cache at this depth (cache index varies the pick). */
export function cacheLoot(depth: number, i: number): Grant[] {
  const k = 1 + (depth - 1) * 0.35;
  const pick = i % 4;
  if (pick === 0) return [{ type: 'acceleratorMinutes', amount: Math.round(30 * k) }];
  if (pick === 1) return [{ type: 'resources', bag: { orichalcum: Math.round(150 * k) } }];
  if (pick === 2) return [{ type: 'combatManuals', amount: Math.round(6 * k) }];
  return [{ type: 'blueprints', amount: Math.round(4 * k) }];
}
export const CACHE_NAMES = ['Magma Core Catalyst', 'Abyssal Alloy', 'Hero XP manuals', 'Blueprint Fragments'];
export const BEACON_LOOT = (depth: number): Grant[] => [{ type: 'crystals', amount: 30 + depth * 10 }, { type: 'expManuals', amount: 6 + depth * 2 }];

type R<T = object> = ({ ok: true } & T) | { ok: false; reason: string };
export function pulse(s: GameState, i: number): R<{ cell: Cell; ring: Ring; grants: Grant[] }> {
  const o = sonar(s);
  if (!Number.isInteger(i) || i < 0 || i >= CELLS) return { ok: false, reason: 'Off the grid' };
  if (o.revealed.includes(i)) return { ok: false, reason: 'Already scanned' };
  if (o.charges < 1) return { ok: false, reason: 'No Sonar Charges left today' };
  const cells = cellsOf(s), cell = cells[i];
  o.charges -= 1;
  if (cell === 'mine') o.charges = Math.max(0, o.charges - 1);
  o.revealed.push(i);
  let grants: Grant[] = [];
  if (cell === 'cache') o.found.push(i);
  if (cell === 'beacon' && !o.beacon) { o.beacon = true; grants = BEACON_LOOT(o.depth); applyGrants(s, grants); }
  return { ok: true, cell, ring: ringOf(cells, i), grants };
}
export function extract(s: GameState, i: number): R<{ grants: Grant[] }> {
  const o = sonar(s);
  if (!o.found.includes(i) || o.taken.includes(i)) return { ok: false, reason: 'No cache there' };
  if (o.claws < 1) return { ok: false, reason: 'No Deep-Claw Extractions left today' };
  o.claws -= 1; o.taken.push(i);
  const grants = cacheLoot(o.depth, i);
  applyGrants(s, grants);
  return { ok: true, grants };
}
/** Go down one Sonar Depth: a fresh seabed (today's charges stay as they are). */
export function descend(s: GameState): R {
  const o = sonar(s);
  if (!canDescend(o)) return { ok: false, reason: 'Find the Master Beacon or clear 80% of the seabed first' };
  o.depth += 1;
  Object.assign(o, { grid: gridSeed(s, o.day, o.depth), revealed: [], found: [], taken: [], beacon: false });
  return { ok: true };
}
