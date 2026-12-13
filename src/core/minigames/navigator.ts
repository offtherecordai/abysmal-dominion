/**
 * ABYSSAL NAVIGATOR — pilot a submarine by hand through a seeded trench: cave walls, stalactites, drifting mines,
 * vent currents, pressure pockets near the floor, branching channels (the deep channel pays more and bites harder),
 * a sunken wreck to discover, crystals, ancient relics and hull patches. Ten dive tiers; each one cleared opens the
 * next, and speed and hazard density climb with the tier and with distance.
 *
 * Deterministic and server-checked: the simulation steps at a fixed 30 Hz with integer-hash noise and only basic
 * arithmetic (no Math.sin, no engine-dependent maths), the client records just its control changes, and the
 * `navrun` command replays them on the server, which awards the result. A replay that does not finish is a crash.
 */
import type { Grant } from '../../monetization/catalog';
import { applyGrants } from '../grants';
import { boostGrants } from '../themeweek';
import { dayIndex, type GameState } from '../state';
import { eraLock, eraLockText } from '../eras';

export const NAV_HZ = 30, NAV_TIERS = 10, NAV_RUNS_PER_DAY = 5, NAV_MAX_TICKS = 300 * NAV_HZ, NAV_MAX_INPUTS = 6000;
export const H = 100; // the trench is 100 units tall on screen; x is metres along the trench
export const HULL_MAX = 3;
const SUB_R = 2.4, INVULN = 45;

// ---------------- deterministic helpers ----------------
function ihash(a: number, b: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise in [0,1]: cubic-eased interpolation between hashed lattice points (basic arithmetic only). */
function vnoise(seed: number, x: number, cell: number): number {
  const p = x / cell, i = Math.floor(p), f = p - i, u = f * f * (3 - 2 * f);
  return ihash(seed, i) * (1 - u) + ihash(seed, i + 1) * u;
}
/** A triangle wave in [-1,1] with the given period (in ticks): mines bob on it. */
const tri = (t: number, period: number) => { const p = ((t % period) + period) % period / period; return p < 0.5 ? 4 * p - 1 : 3 - 4 * p; };
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

// ---------------- the course ----------------
export type ObKind = 'spikeTop' | 'spikeBot' | 'mine' | 'crystal' | 'relic' | 'patch' | 'wreck';
export interface Ob { id: number; kind: ObKind; x: number; y: number; r: number; h?: number; bob?: number }
export interface Branch { x0: number; x1: number; mid: number; half: number; deep: 'top' | 'bot' }
export interface Zone { kind: 'current' | 'pressure'; x0: number; x1: number; push: number }
export interface Course { seed: number; tier: number; length: number; obs: Ob[]; branches: Branch[]; zones: Zone[]; wreckX: number }

export const courseLength = (tier: number) => 1100 + 260 * tier;
export const baseSpeed = (tier: number) => 16 + 1.6 * tier;

/** Ceiling and floor at x (before branch islands): a winding channel that narrows with the tier. */
export function walls(c: Pick<Course, 'seed' | 'tier'>, x: number): { top: number; bot: number } {
  const gap = clamp(52 - c.tier * 1.8 - x * 0.002, 30, 52);
  const centre = 22 + gap / 2 + (H - 44 - gap) * vnoise(c.seed, x, 140) + 6 * (vnoise(c.seed + 7, x, 37) - 0.5);
  const rough = 3 * (vnoise(c.seed + 13, x, 9) - 0.5);
  return { top: clamp(centre - gap / 2 + rough, 4, H - 30), bot: clamp(centre + gap / 2 - rough, 30, H - 4) };
}
export function buildCourse(seed: number, tier: number): Course {
  const length = courseLength(tier), obs: Ob[] = [], branches: Branch[] = [], zones: Zone[] = [];
  let id = 0, k = 0;
  const r = () => ihash(seed + 101, k++);
  const c = { seed, tier };
  // Branches: an island splits the channel every ~380 m; one side runs deep (richer and nastier).
  for (let x = 260 + r() * 120; x < length - 240; x += 330 + r() * 140) {
    const w = walls(c, x + 90), gap = w.bot - w.top;
    if (gap < 40) continue;
    branches.push({ x0: x, x1: x + 170 + r() * 50, mid: (w.top + w.bot) / 2, half: clamp(gap * 0.16, 5, 9), deep: r() < 0.5 ? 'top' : 'bot' });
  }
  const inBranch = (x: number) => branches.find((b) => x >= b.x0 - 20 && x <= b.x1 + 20);
  // The wreck lies in one branch's deep channel.
  const wb = branches[Math.floor(r() * branches.length)] ?? null;
  const wreckX = wb ? (wb.x0 + wb.x1) / 2 : length * 0.6;
  if (wb) { const w = walls(c, wreckX); obs.push({ id: id++, kind: 'wreck', x: wreckX, y: wb.deep === 'top' ? (w.top + wb.mid - wb.half) / 2 : (wb.mid + wb.half + w.bot) / 2, r: 7 }); }
  // Hazards, denser with tier and distance.
  for (let x = 120; x < length - 60; x += 26 + r() * 30) {
    const dens = 0.22 + tier * 0.035 + x / length * 0.18;
    const w = walls(c, x), b = inBranch(x);
    if (r() < dens) {
      const roll = r();
      // A spike never closes the channel: it reaches at most 42% across, leaving at least 16 units to pass.
      if (roll < 0.42 && !b) { const gap = w.bot - w.top; obs.push({ id: id++, kind: r() < 0.5 ? 'spikeTop' : 'spikeBot', x, y: 0, r: 4 + r() * 3, h: Math.min(9 + r() * (6 + tier * 0.8), gap * 0.42, gap - 16) }); }
      else if (roll < 0.8) {
        // A mine: in a branch, it sits in the deep channel.
        const lo = b ? (b.deep === 'top' ? w.top : b.mid + b.half) : w.top, hi = b ? (b.deep === 'top' ? b.mid - b.half : w.bot) : w.bot;
        // A mine leaves a clear lane on both sides of its bob.
        const bob = 2 + r() * 3;
        if (hi - lo > 30) obs.push({ id: id++, kind: 'mine', x, y: lo + 13 + bob + r() * (hi - lo - 26 - 2 * bob), r: 3.2, bob });
      }
    }
    // Crystals in short arcs; branch deep channels carry more.
    if (r() < (b ? 0.55 : 0.28)) {
      const lo = b ? (b.deep === 'top' ? w.top : b.mid + b.half) : w.top, hi = b ? (b.deep === 'top' ? b.mid - b.half : w.bot) : w.bot;
      const y = lo + 5 + r() * Math.max(1, hi - lo - 10), n = 2 + Math.floor(r() * 3);
      for (let j = 0; j < n; j++) obs.push({ id: id++, kind: 'crystal', x: x + 8 + j * 6, y: clamp(y + (j - n / 2) * 1.5, lo + 4, hi - 4), r: 2.2 });
    }
  }
  // Relics: rare, in deep channels; hull patches: once every ~500 m.
  for (const b of branches) if (r() < 0.6) { const x = b.x0 + 40 + r() * (b.x1 - b.x0 - 80), w = walls(c, x); obs.push({ id: id++, kind: 'relic', x, y: b.deep === 'top' ? (w.top + b.mid - b.half) / 2 : (b.mid + b.half + w.bot) / 2, r: 3 }); }
  for (let x = 480 + r() * 100; x < length - 100; x += 460 + r() * 160) { const w = walls(c, x); obs.push({ id: id++, kind: 'patch', x, y: (w.top + w.bot) / 2, r: 2.8 }); }
  // Zones: vent currents push up or down; pressure pockets punish hugging the floor.
  for (let x = 300 + r() * 200; x < length - 100; x += 240 + r() * 260) {
    if (r() < 0.55) zones.push({ kind: 'current', x0: x, x1: x + 40 + r() * 50, push: (r() < 0.5 ? -1 : 1) * (14 + tier * 1.2) });
    else zones.push({ kind: 'pressure', x0: x, x1: x + 70 + r() * 70, push: 0 });
  }
  obs.sort((a, b) => a.x - b.x);
  return { seed, tier, length, obs, branches, zones, wreckX };
}
/** The island of a branch at x, if any: its top and bottom edge. */
export function islandAt(c: Course, x: number): { top: number; bot: number } | null {
  const b = c.branches.find((q) => x >= q.x0 && x <= q.x1);
  if (!b) return null;
  // Tapered ends: the island grows in over the first and last 30 m.
  const e = clamp(Math.min(x - b.x0, b.x1 - x) / 30, 0, 1), half = b.half * e;
  return half > 0.5 ? { top: b.mid - half, bot: b.mid + half } : null;
}
export const mineY = (o: Ob, tick: number) => o.y + (o.bob ?? 0) * tri(tick + o.id * 17, 90);

// ---------------- the simulation ----------------
export interface NavEvent { kind: 'hit' | 'mine' | 'crystal' | 'relic' | 'patch' | 'wreck' | 'pressure' | 'finish' | 'wrecked'; x: number; y: number }
export class NavSim {
  readonly course: Course;
  tick = 0; x = 0; y: number; vy = 0; target: number;
  hull = HULL_MAX; invuln = 0; pressure = 0;
  crystals = 0; relics = 0; wreck = false; deepMetres = 0;
  taken = new Set<number>();
  done: 'finish' | 'wrecked' | 'time' | null = null;
  events: NavEvent[] = [];
  /** What caused the last hull hit (for the crash screen). */
  lastHit: 'wall' | 'island' | 'spike' | 'mine' | 'pressure' | null = null;
  private next = 0; // first obstacle not yet behind the sub
  constructor(seed: number, tier: number) {
    this.course = buildCourse(seed, tier);
    const w = walls(this.course, 0);
    this.y = this.target = (w.top + w.bot) / 2;
  }
  get speed() { return baseSpeed(this.course.tier) + this.x * 0.006; }
  /** One fixed step with the pilot's target depth (0..H). Returns the events of this step. */
  step(target: number): NavEvent[] {
    if (this.done) return [];
    this.events = [];
    const dt = 1 / NAV_HZ, c = this.course;
    this.tick++;
    this.target = clamp(target, 0, H);
    this.x += this.speed * dt;
    // Vertical handling: a damped spring toward the target depth, plus any vent current.
    let push = 0, inPressure = false;
    for (const z of c.zones) if (this.x >= z.x0 && this.x <= z.x1) { if (z.kind === 'current') push += z.push; else inPressure = true; }
    const acc = (this.target - this.y) * 9 - this.vy * 5.2 + push;
    this.vy = clamp(this.vy + acc * dt, -60, 60);
    this.y += this.vy * dt;
    if (this.invuln > 0) this.invuln--;
    // Walls and the branch island.
    const w = walls(c, this.x), isl = islandAt(c, this.x);
    let hit = false;
    const why = (k: NonNullable<NavSim['lastHit']>) => { if (!hit) this.lastHit = k; hit = true; };
    if (this.y - SUB_R < w.top) { this.y = w.top + SUB_R + 0.5; this.vy = Math.abs(this.vy) * 0.4; why('wall'); }
    if (this.y + SUB_R > w.bot) { this.y = w.bot - SUB_R - 0.5; this.vy = -Math.abs(this.vy) * 0.4; why('wall'); }
    if (isl && this.y + SUB_R > isl.top && this.y - SUB_R < isl.bot) {
      const up = this.y < (isl.top + isl.bot) / 2;
      this.y = up ? isl.top - SUB_R - 0.5 : isl.bot + SUB_R + 0.5; this.vy = (up ? -1 : 1) * Math.abs(this.vy) * 0.4; why('island');
    }
    // In a branch: metres sailed in the deep channel.
    const br = c.branches.find((b) => this.x >= b.x0 && this.x <= b.x1);
    if (br && ((br.deep === 'top' && this.y < br.mid) || (br.deep === 'bot' && this.y > br.mid))) this.deepMetres += this.speed * dt;
    // Pressure pockets: hugging the floor inside one builds pressure; full pressure cracks the hull.
    if (inPressure && this.y > w.bot - 14) { this.pressure += 2.4; if (this.pressure >= 100) { this.pressure = 0; why('pressure'); this.ev('pressure'); } }
    else this.pressure = Math.max(0, this.pressure - 1.2);
    // Obstacles near the sub.
    while (this.next < c.obs.length && c.obs[this.next].x < this.x - 12) this.next++;
    for (let i = this.next; i < c.obs.length && c.obs[i].x < this.x + 12; i++) {
      const o = c.obs[i];
      if (this.taken.has(o.id)) continue;
      if (o.kind === 'spikeTop' || o.kind === 'spikeBot') {
        // A triangle: base r wide on the wall, tip h into the channel.
        const dx = Math.abs(this.x - o.x);
        if (dx > o.r + SUB_R) continue;
        const reach = o.h! * (1 - dx / (o.r + SUB_R));
        const ww = walls(c, o.x);
        if (o.kind === 'spikeTop' ? this.y - SUB_R < ww.top + reach : this.y + SUB_R > ww.bot - reach) why('spike');
        continue;
      }
      const oy = o.kind === 'mine' ? mineY(o, this.tick) : o.y;
      const dx = this.x - o.x, dy = this.y - oy, rr = o.r + SUB_R;
      if (dx * dx + dy * dy > rr * rr) continue;
      if (o.kind === 'mine') { if (this.invuln <= 0) { this.taken.add(o.id); why('mine'); this.ev('mine'); } continue; }
      this.taken.add(o.id);
      if (o.kind === 'crystal') { this.crystals++; this.ev('crystal'); }
      else if (o.kind === 'relic') { this.relics++; this.ev('relic'); }
      else if (o.kind === 'patch') { this.hull = Math.min(HULL_MAX, this.hull + 1); this.ev('patch'); }
      else if (o.kind === 'wreck') { this.wreck = true; this.ev('wreck'); }
    }
    if (hit && this.invuln <= 0) {
      this.hull--; this.invuln = INVULN; this.ev('hit');
      if (this.hull <= 0) { this.done = 'wrecked'; this.ev('wrecked'); }
    }
    if (!this.done && this.x >= c.length) { this.done = 'finish'; this.ev('finish'); }
    if (!this.done && this.tick >= NAV_MAX_TICKS) this.done = 'time';
    return this.events;
  }
  private ev(kind: NavEvent['kind']) { this.events.push({ kind, x: this.x, y: this.y }); }
  get score() { return navScore(this); }
}
export function navScore(r: { x: number; crystals: number; relics: number; wreck: boolean; hull: number; done: NavSim['done']; deepMetres: number; course: { tier: number } }): number {
  const fin = r.done === 'finish';
  return Math.round(r.x) + r.crystals * 25 + r.relics * 250 + (r.wreck ? 400 : 0) + Math.round(r.deepMetres * 0.5) + (fin ? 600 * r.course.tier + r.hull * 200 : 0);
}

/** Inputs: target-depth changes as [tick, depth×4] pairs, in tick order. */
export type NavInputs = [number, number][];
/** Replay a run from its inputs (what the server does). */
export function replayNav(seed: number, tier: number, inputs: NavInputs): NavSim {
  const sim = new NavSim(seed, tier);
  let i = 0, target = sim.target;
  while (!sim.done) {
    while (i < inputs.length && inputs[i][0] <= sim.tick) { target = inputs[i][1] / 4; i++; }
    sim.step(target);
  }
  return sim;
}

// ---------------- saved progress, daily runs and rewards ----------------
export interface NavState { /** The run under way: started (and counted) by `navstart`, filed by `navrun`. */ live?: { tier: number; seed: number; rewarded: boolean } | null; tier: number; cleared: number; day: number; runs: number; seed: number; best: number; bestByTier: Record<number, number>; wrecks: number; relics: number; firstClears: number[] }
export function nav(s: GameState): NavState {
  const m = (s.mini ??= {});
  return (m.nav ??= { tier: 1, cleared: 0, day: -1, runs: 0, seed: 1, best: 0, bestByTier: {}, wrecks: 0, relics: 0, firstClears: [] });
}
export function navRunsLeft(s: GameState): number { const n = nav(s); return n.day === dayIndex(s.now) ? Math.max(0, NAV_RUNS_PER_DAY - n.runs) : NAV_RUNS_PER_DAY; }
/** The seed of the next run: fixed by the save, so the server replays the same trench the pilot flew. */
export function navSeed(s: GameState): number { const n = nav(s); return (Math.imul(n.seed + 1, 0x9e3779b1) ^ Math.imul(dayIndex(s.now) + 3, 0x85ebca6b)) | 0; }

/** Rewards for a run: resources from the score (rewarded runs only), relic Crystals, and a first-clear chest per tier. */
export function navRewards(tier: number, score: number, relics: number, firstClear: boolean): Grant[] {
  const g: Grant[] = [{ type: 'resources', bag: { obsidian: Math.round(score * (4 + tier)), ventgas: Math.round(score * (3 + tier)), rations: Math.round(score * 3) } }];
  if (relics) g.push({ type: 'relicEssence', amount: relics * (2 + tier) });
  if (firstClear) g.push({ type: 'crystals', amount: 40 + tier * 15 }, { type: 'acceleratorMinutes', amount: 30 + tier * 10 });
  return g;
}
export interface NavResult { ok: true; score: number; done: NavSim['done']; distance: number; crystals: number; relics: number; wreck: boolean; hull: number; rewarded: boolean; firstClear: boolean; record: boolean; grants: Grant[] }

/** Start a run: it counts now (quitting does not hand it back), and fixes the trench the server will replay. */
export function startNav(s: GameState, tier: number): { ok: true; seed: number; rewarded: boolean } | { ok: false; reason: string } {
  const n = nav(s);
  if (!Number.isInteger(tier) || tier < 1 || tier > NAV_TIERS) return { ok: false, reason: 'Unknown dive tier' };
  if (tier > n.cleared + 1) return { ok: false, reason: `Clear tier ${tier - 1} first` };
  { const el = eraLock('nav', tier, s.now); if (el) return { ok: false, reason: eraLockText(el) }; }
  const day = dayIndex(s.now);
  if (n.day !== day) { n.day = day; n.runs = 0; }
  const seed = navSeed(s), rewarded = n.runs < NAV_RUNS_PER_DAY;
  n.runs++; n.seed++; n.tier = tier;
  n.live = { tier, seed, rewarded };
  return { ok: true, seed, rewarded };
}
/** File the run under way: replay its inputs on its seed, then award it. Practice runs (none left today) keep records only. */
export function runNav(s: GameState, tier: number, inputs: unknown): NavResult | { ok: false; reason: string } {
  const n = nav(s), live = n.live;
  if (!live || live.tier !== tier) return { ok: false, reason: 'No dive under way' };
  if (!Array.isArray(inputs) || inputs.length > NAV_MAX_INPUTS) return { ok: false, reason: 'Invalid run' };
  const list: NavInputs = [];
  let last = -1;
  for (const p of inputs) {
    if (!Array.isArray(p) || !Number.isInteger(p[0]) || !Number.isInteger(p[1]) || p[0] < last || p[0] > NAV_MAX_TICKS || p[1] < 0 || p[1] > H * 4) return { ok: false, reason: 'Invalid run' };
    last = p[0]; list.push([p[0], p[1]]);
  }
  const sim = replayNav(live.seed, tier, list);
  n.live = null;
  s.stats.pilotRuns = (s.stats.pilotRuns ?? 0) + 1;
  const rewarded = live.rewarded;
  const score = sim.score, fin = sim.done === 'finish';
  const firstClear = fin && !n.firstClears.includes(tier);
  if (firstClear) n.firstClears.push(tier);
  if (fin) n.cleared = Math.max(n.cleared, tier);
  const record = score > (n.bestByTier[tier] ?? 0);
  if (record) n.bestByTier[tier] = score;
  n.best = Math.max(n.best, score);
  if (sim.wreck) n.wrecks++;
  n.relics += sim.relics;
  const grants = rewarded || firstClear ? navRewards(tier, rewarded ? score : 0, rewarded ? sim.relics : 0, firstClear) : [];
  boostGrants(s.now, 'nav', grants, rewarded);
  applyGrants(s, grants);
  return { ok: true, score, done: sim.done, distance: Math.round(sim.x), crystals: sim.crystals, relics: sim.relics, wreck: sim.wreck, hull: sim.hull, rewarded, firstClear, record, grants };
}
