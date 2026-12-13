/**
 * REACTOR TECHNICIAN — engineering puzzles in the Dome's power plant. A grid of conduits has been knocked askew:
 * rotate each piece until the Magma Reactor feeds every module (sonar, hydroponics, drydock, vents…) with no live
 * conduit left open to the water. Cracked conduits must be repaired (one move) before they carry power; shielded
 * ones cannot be turned. Thirty grids grow from 4×4 to 7×7, with more junctions, cracks and locked pieces; the
 * move count against the grid's par earns one to three stars.
 *
 * Server-checked: the grid is generated from a seed (a random spanning tree), and the `reactorrun` command replays
 * the move list on a fresh copy and confirms the network is complete before it pays.
 */
import type { Grant } from '../../monetization/catalog';
import { applyGrants } from '../grants';
import { boostGrants } from '../themeweek';
import { dayIndex, type GameState } from '../state';
import { eraLock, eraLockText } from '../eras';

export const RX_LEVELS = 30, RX_RUNS_PER_DAY = 6, RX_MAX_MOVES = 600;
// Connection bits: N, E, S, W.
export const N = 1, E = 2, S = 4, W = 8;
const DIRS: [number, number, number, number][] = [[0, -1, N, S], [1, 0, E, W], [0, 1, S, N], [-1, 0, W, E]];
export const rotCW = (m: number) => ((m << 1) | (m >> 3)) & 15;

function rnd(h: { s: number }): number {
  let t = (h.s = (h.s + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export type ModuleKind = 'sonar' | 'hydro' | 'drydock' | 'vent' | 'lab' | 'armory';
const MODULES: ModuleKind[] = ['sonar', 'hydro', 'drydock', 'vent', 'lab', 'armory'];
export interface Cell { mask: number; rot: number; core: boolean; module: ModuleKind | null; cracked: boolean; locked: boolean }
export interface Grid { w: number; h: number; cells: Cell[]; core: number; par: number; level: number }

export const sizeOf = (level: number) => (level <= 6 ? 4 : level <= 14 ? 5 : level <= 22 ? 6 : 7);

/** The solved mask of a cell turned `rot` quarter-turns. */
export const maskOf = (c: Cell) => { let m = c.mask; for (let i = 0; i < c.rot; i++) m = rotCW(m); return m; };

export function buildGrid(seed: number, level: number): Grid {
  const n = sizeOf(level), w = n, h = n, rng = { s: seed | 0 };
  const cells: Cell[] = Array.from({ length: w * h }, () => ({ mask: 0, rot: 0, core: false, module: null, cracked: false, locked: false }));
  const core = Math.floor(h / 2) * w + Math.floor(w / 2);
  cells[core].core = true;
  // Randomised depth-first spanning tree from the core; later levels prefer branching (more junctions).
  const seen = new Set([core]), stack = [core];
  const branchy = 0.25 + Math.min(0.5, level * 0.02);
  while (stack.length) {
    const i = rnd(rng) < branchy ? Math.floor(rnd(rng) * stack.length) : stack.length - 1;
    const at = stack[i], x = at % w, y = Math.floor(at / w);
    const opts = DIRS.filter(([dx, dy]) => { const nx = x + dx, ny = y + dy; return nx >= 0 && ny >= 0 && nx < w && ny < h && !seen.has(ny * w + nx); });
    if (!opts.length) { stack.splice(i, 1); continue; }
    const [dx, dy, b, back] = opts[Math.floor(rnd(rng) * opts.length)], to = (y + dy) * w + x + dx;
    cells[at].mask |= b; cells[to].mask |= back; seen.add(to); stack.push(to);
  }
  // Leaves are modules.
  let mi = 0;
  cells.forEach((c, i) => { if (i !== core && [N, E, S, W].filter((b) => c.mask & b).length === 1) c.module = MODULES[mi++ % MODULES.length]; });
  // Cracks and shields grow with the level (never on the core or a module).
  const pipes = cells.map((_, i) => i).filter((i) => i !== core && !cells[i].module);
  const cracks = Math.min(pipes.length - 1, Math.floor(level / 3)), locks = Math.min(pipes.length - cracks - 1, Math.floor(level / 5));
  for (let k = 0; k < cracks; k++) { const p = pipes.splice(Math.floor(rnd(rng) * pipes.length), 1)[0]; cells[p].cracked = true; }
  for (let k = 0; k < locks; k++) { const p = pipes.splice(Math.floor(rnd(rng) * pipes.length), 1)[0]; cells[p].locked = true; }
  // Scramble: every turnable piece gets a random turn; the par counts the fewest turns back (straights and crosses
  // look the same at more than one turn) plus one repair per crack.
  let par = 0;
  for (const c of cells) {
    if (c.locked) continue;
    const solved = c.mask;
    c.rot = Math.floor(rnd(rng) * 4);
    // Store the scrambled mask as the base; the pilot must find a turn whose mask fits.
    let m = solved; for (let i = 0; i < c.rot; i++) m = rotCW(m);
    c.mask = m; c.rot = 0;
    let best = 4, t = m;
    for (let k = 0; k < 4; k++) { if (t === solved) { best = k; break; } t = rotCW(t); }
    par += best;
  }
  par += cracks;
  return { w, h, cells, core, par, level };
}

/** Which cells carry power right now, and whether the network is complete (all powered, nothing open). */
export function powered(g: Grid): { on: boolean[]; complete: boolean; leaks: number } {
  const on = g.cells.map(() => false), q = [g.core];
  on[g.core] = true;
  let leaks = 0;
  while (q.length) {
    const i = q.pop()!, x = i % g.w, y = Math.floor(i / g.w), m = maskOf(g.cells[i]);
    if (g.cells[i].cracked) continue;
    for (const [dx, dy, b, back] of DIRS) {
      if (!(m & b)) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) { leaks++; continue; }
      const j = ny * g.w + nx;
      if (!(maskOf(g.cells[j]) & back)) { leaks++; continue; }
      if (!on[j]) { on[j] = true; q.push(j); }
    }
  }
  return { on, complete: leaks === 0 && on.every(Boolean) && g.cells.every((c) => !c.cracked), leaks };
}

/** A move: [cell, 0] turns it a quarter clockwise, [cell, 1] repairs a crack. Returns false for an illegal move. */
export function applyMove(g: Grid, mv: [number, number]): boolean {
  const c = g.cells[mv[0]];
  if (!c) return false;
  if (mv[1] === 1) { if (!c.cracked) return false; c.cracked = false; return true; }
  if (mv[1] !== 0 || c.locked) return false;
  c.rot = (c.rot + 1) % 4;
  return true;
}
export const starsFor = (moves: number, par: number) => (moves <= par ? 3 : moves <= Math.ceil(par * 1.5) + 2 ? 2 : 1);

// ---------------- saved progress and rewards ----------------
export interface ReactorState { live?: { level: number; seed: number; rewarded: boolean } | null; cleared: number; day: number; runs: number; seed: number; stars: Record<number, number>; best: Record<number, number> }
export function reactor(s: GameState): ReactorState {
  const m = (s.mini ??= {});
  return (m.reactor ??= { cleared: 0, day: -1, runs: 0, seed: 1, stars: {}, best: {} });
}
export function reactorRunsLeft(s: GameState): number { const r = reactor(s); return r.day === dayIndex(s.now) ? Math.max(0, RX_RUNS_PER_DAY - r.runs) : RX_RUNS_PER_DAY; }
export const totalStars = (s: GameState) => Object.values(reactor(s).stars).reduce((a, n) => a + n, 0);
export function reactorRewards(level: number, stars: number, firstClear: boolean, newStars: number): Grant[] {
  const g: Grant[] = [{ type: 'resources', bag: { ventgas: 900 * level * stars, orichalcum: 40 * level * stars } }];
  if (firstClear) g.push({ type: 'acceleratorMinutes', amount: 20 + level * 4 });
  if (newStars > 0) g.push({ type: 'crystals', amount: newStars * (5 + Math.ceil(level / 3)) });
  return g;
}
export function startReactor(s: GameState, level: number): { ok: true; seed: number; rewarded: boolean } | { ok: false; reason: string } {
  const r = reactor(s);
  if (!Number.isInteger(level) || level < 1 || level > RX_LEVELS) return { ok: false, reason: 'Unknown grid' };
  if (level > r.cleared + 1) return { ok: false, reason: `Restore grid ${level - 1} first` };
  { const el = eraLock('reactor', level, s.now); if (el) return { ok: false, reason: eraLockText(el) }; }
  const day = dayIndex(s.now);
  if (r.day !== day) { r.day = day; r.runs = 0; }
  const seed = (Math.imul(r.seed + 17, 0x9e3779b1) ^ Math.imul(level + 1, 0x85ebca6b)) | 0, rewarded = r.runs < RX_RUNS_PER_DAY;
  r.runs++; r.seed++;
  r.live = { level, seed, rewarded };
  return { ok: true, seed, rewarded };
}
export interface ReactorResult { ok: true; solved: boolean; moves: number; par: number; stars: number; rewarded: boolean; firstClear: boolean; record: boolean; grants: Grant[] }
export function runReactor(s: GameState, level: number, raw: unknown): ReactorResult | { ok: false; reason: string } {
  const r = reactor(s), live = r.live;
  if (!live || live.level !== level) return { ok: false, reason: 'No grid under repair' };
  if (!Array.isArray(raw) || raw.length > RX_MAX_MOVES) return { ok: false, reason: 'Invalid run' };
  const g = buildGrid(live.seed, level);
  for (const mv of raw) {
    if (!Array.isArray(mv) || mv.length !== 2 || !Number.isInteger(mv[0]) || !Number.isInteger(mv[1]) || !applyMove(g, [mv[0], mv[1]])) return { ok: false, reason: 'Invalid run' };
  }
  r.live = null;
  const solved = powered(g).complete, moves = raw.length;
  if (!solved) return { ok: true, solved, moves, par: g.par, stars: 0, rewarded: live.rewarded, firstClear: false, record: false, grants: [] };
  const stars = starsFor(moves, g.par), firstClear = level > r.cleared;
  r.cleared = Math.max(r.cleared, level);
  const newStars = Math.max(0, stars - (r.stars[level] ?? 0));
  r.stars[level] = Math.max(r.stars[level] ?? 0, stars);
  const record = !r.best[level] || moves < r.best[level];
  if (record) r.best[level] = moves;
  const grants = live.rewarded || firstClear ? reactorRewards(level, live.rewarded ? stars : 0, firstClear, newStars) : [];
  boostGrants(s.now, 'reactor', grants, live.rewarded);
  applyGrants(s, grants);
  return { ok: true, solved, moves, par: g.par, stars, rewarded: live.rewarded, firstClear, record, grants };
}
