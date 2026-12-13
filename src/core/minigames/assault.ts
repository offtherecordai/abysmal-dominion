/**
 * LEVIATHAN ASSAULT — your submarine against a Leviathan. Steer along the trench floor, tap to aim torpedoes, and
 * read the warnings: a red column before a tentacle slam, a flash at the maw before an ink volley, a lit gap before a
 * tail sweep across the floor. Armour shrugs off torpedoes; the gills always bite, the eyes only while they glow,
 * and the Magma Heart lies open for a moment after every slam, for the pilot who dodged it. Three phases, each with
 * new attacks and a faster cadence; encounters climb in level (more hull, faster tells) and rotate three beasts.
 *
 * Deterministic and server-checked like Abyssal Navigator: 30 Hz fixed steps, integer seeds, basic arithmetic and
 * Math.sqrt only; the client records its steering and its shots, and the `assaultrun` command replays them.
 */
import type { Grant } from '../../monetization/catalog';
import { applyGrants } from '../grants';
import { boostGrants } from '../themeweek';
import { dayIndex, type GameState } from '../state';
import { eraLock, eraLockText } from '../eras';

export const AS_HZ = 30, AS_W = 100, AS_H = 160, AS_LEVELS = 12, AS_RUNS_PER_DAY = 5, AS_MAX_TICKS = 150 * AS_HZ, AS_MAX_INPUTS = 5000;
export const SUB_Y = 142, SUB_R = 4, HULL = 5;
const TORP_SPEED = 190, TORP_CD = 10, TORP_DMG = 10, MAX_TORPS = 3, IFRAMES = 30;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const tri = (t: number, period: number) => { const p = ((t % period) + period) % period / period; return p < 0.5 ? 4 * p - 1 : 3 - 4 * p; };
function rnd(h: { s: number }): number {
  let t = (h.s = (h.s + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * Weak points, relative to the beast's centre (matched to its painting): the armour takes 20%, the soft flanks 100%,
 * the eyes 250% while they glow, the heart (or maw) 500% for a moment after every slam.
 */
export interface WeakPoint { id: 'eyeL' | 'eyeR' | 'gillL' | 'gillR' | 'heart'; dx: number; dy: number; r: number; mult: number }
export type BeastId = 'kraken' | 'leviathan' | 'angler';
export interface Beast { id: BeastId; name: string; title: string; sprite: string; w: number; h: number; heart: string; weak: WeakPoint[] }
const wp = (id: WeakPoint['id'], dx: number, dy: number, r: number): WeakPoint => ({ id, dx, dy, r, mult: id === 'heart' ? 5 : id.startsWith('eye') ? 2.5 : 1 });
export const BEASTS: Beast[] = [
  { id: 'kraken', name: 'Trench Kraken', title: 'Grasp of the Deep', sprite: 'map/kraken', w: 64, h: 48, heart: 'Maw',
    weak: [wp('eyeL', -4, -4, 3.6), wp('eyeR', 5, -4, 3.6), wp('gillL', -17, 8, 5.5), wp('gillR', 17, 8, 5.5), wp('heart', 1, 4, 5.5)] },
  { id: 'leviathan', name: 'Abyssal Leviathan', title: 'The Coiled Tide', sprite: 'beast_leviathan', w: 60, h: 54, heart: 'Magma Heart',
    weak: [wp('eyeL', -15, -15, 4.5), wp('eyeR', 15, -15, 4.5), wp('gillL', -20, 8, 5.5), wp('gillR', 18, 2, 5.5), wp('heart', 0, 2, 6)] },
  { id: 'angler', name: 'Void-Maw Angler', title: 'Lure of the Abyss', sprite: 'beast_angler', w: 62, h: 44, heart: 'Maw',
    weak: [wp('eyeL', 23, -17, 4), wp('eyeR', 9, -6, 3.6), wp('gillL', -10, 2, 5.5), wp('gillR', -22, 4, 5.5), wp('heart', 17, 5, 6)] },
];
export const beastOf = (level: number) => BEASTS[(level - 1) % BEASTS.length];
export const BODY_MULT = 0.2;

export type AttackKind = 'slam' | 'volley' | 'sweep';
export interface Attack { kind: AttackKind; warnAt: number; hitAt: number; endAt: number; x: number; gap?: number; dir?: 1 | -1 }
/** A torpedo runs to the point the pilot tapped and detonates there: whatever is at that point on arrival is hit. */
export interface Shot { id: number; x: number; y: number; vx: number; vy: number; tx: number; ty: number; left: number }
export interface Ink { id: number; x: number; y: number; vx: number; vy: number }
export interface AsEvent { kind: 'fire' | 'miss' | 'hit' | 'weak' | 'armor' | 'hurt' | 'warn' | 'slam' | 'volley' | 'sweep' | 'phase' | 'win' | 'lose'; x: number; y: number; part?: WeakPoint['id'] | 'body'; dmg?: number }

export const maxHp = (level: number) => Math.round(1200 * (1 + 0.32 * (level - 1)));
/** Telegraph lengths shrink with level and phase. */
const warnTicks = (level: number, phase: number) => Math.max(12, Math.round(30 - level * 1.1 - phase * 3));

export class AssaultSim {
  readonly level: number; readonly beast: Beast; readonly hpMax: number;
  tick = 0; hp: number; phase = 1; hull = HULL; iframes = 0;
  x = AS_W / 2; target = AS_W / 2; cd = 0;
  bx = AS_W / 2; by = 38;
  shots: Shot[] = []; ink: Ink[] = []; attacks: Attack[] = [];
  heartOpenUntil = 0; eyesOpen = false; roarUntil = 0;
  dealt = 0; weakHits = 0; fired = 0; landed = 0;
  done: 'win' | 'lose' | 'time' | null = null;
  events: AsEvent[] = [];
  private rng: { s: number }; private nextAttack = 45; private ids = 0;
  /** A sortie (Wrath of the Kraken): a fixed phase and beast, a time limit, and a hull the run cannot exhaust. */
  readonly sortie: { phase: number; ticks: number } | null;
  constructor(seed: number, level: number, sortie?: { phase: number; ticks: number; beast?: BeastId }) {
    this.level = level; this.beast = sortie?.beast ? BEASTS.find((b) => b.id === sortie.beast)! : beastOf(level);
    this.sortie = sortie ? { phase: sortie.phase, ticks: sortie.ticks } : null;
    this.hpMax = this.hp = sortie ? 1e9 : maxHp(level);
    if (sortie) this.phase = Math.max(1, Math.min(3, sortie.phase));
    this.rng = { s: seed | 0 };
  }
  /** One step: where the pilot steers (0..AS_W) and an optional shot at a point. */
  step(target: number, aim: [number, number] | null): AsEvent[] {
    if (this.done) return [];
    this.events = [];
    this.tick++;
    const t = this.tick, dt = 1 / AS_HZ;
    // The beast drifts side to side; faster each phase.
    this.bx = AS_W / 2 + (16 + this.phase * 3) * tri(t, Math.round(260 / (1 + this.phase * 0.25)));
    this.by = 38 + 4 * tri(t, 110);
    this.eyesOpen = tri(t, 150) > 0.35; // the eyes glow for part of every cycle
    // The sub: quick but not instant.
    this.target = clamp(target, 6, AS_W - 6);
    const dx = this.target - this.x, max = 90 * dt;
    this.x += clamp(dx, -max, max);
    if (this.iframes > 0) this.iframes--;
    if (this.cd > 0) this.cd--;
    // Shots.
    if (aim && this.cd <= 0 && this.shots.length < MAX_TORPS) {
      const ax = clamp(aim[0], 0, AS_W), ay = clamp(aim[1], 0, SUB_Y - 8);
      const vx = ax - this.x, vy = ay - (SUB_Y - 6), len = Math.sqrt(vx * vx + vy * vy) || 1;
      this.shots.push({ id: this.ids++, x: this.x, y: SUB_Y - 6, vx: (vx / len) * TORP_SPEED, vy: (vy / len) * TORP_SPEED, tx: ax, ty: ay, left: len });
      this.cd = TORP_CD; this.fired++; this.ev('fire', this.x, SUB_Y - 6);
    }
    for (const s of this.shots) { s.x += s.vx * dt; s.y += s.vy * dt; s.left -= TORP_SPEED * dt; }
    this.shots = this.shots.filter((s) => {
      if (s.left > 0) return true;
      // Detonation at the aimed point: an open weak point there, else the armour, else open water.
      const x = s.tx, y = s.ty;
      for (const w of this.beast.weak) {
        if (!this.isOpen(w)) continue;
        const ddx = x - (this.bx + w.dx), ddy = y - (this.by + w.dy);
        if (ddx * ddx + ddy * ddy <= w.r * w.r) { this.damage(TORP_DMG * w.mult, x, y, w.id); return false; }
      }
      const ex = (x - this.bx) / (this.beast.w / 2), ey = (y - this.by) / (this.beast.h / 2);
      if (ex * ex + ey * ey <= 1) this.damage(TORP_DMG * BODY_MULT, x, y, 'body');
      else this.ev('miss', x, y);
      return false;
    });
    if (this.done) return this.events;
    // Phase changes at 66% and 33%: a roar (no attacks for a moment), then a harder set.
    const want = this.sortie ? this.phase : this.hp <= this.hpMax / 3 ? 3 : this.hp <= (this.hpMax * 2) / 3 ? 2 : 1;
    if (want > this.phase) { this.phase = want; this.roarUntil = t + 30; this.attacks = []; this.ink = []; this.nextAttack = t + 45; this.ev('phase', this.bx, this.by); }
    // New attacks.
    if (t >= this.nextAttack && t >= this.roarUntil) this.startAttack();
    // Attacks in progress.
    for (const a of this.attacks) {
      if (t === a.warnAt) this.ev('warn', a.x, SUB_Y);
      if (t === a.hitAt) {
        if (a.kind === 'slam') { this.ev('slam', a.x, SUB_Y); this.heartOpenUntil = t + 48; }
        if (a.kind === 'volley') this.spawnVolley();
        if (a.kind === 'sweep') this.ev('sweep', a.dir === 1 ? 0 : AS_W, SUB_Y);
      }
      if (t >= a.hitAt && t < a.endAt) {
        if (a.kind === 'slam' && Math.abs(this.x - a.x) < 9 + SUB_R) this.hurt();
        if (a.kind === 'sweep') {
          // The sweep crosses the floor over its active time; the lit gap is safe.
          const f = (t - a.hitAt) / (a.endAt - a.hitAt), front = a.dir === 1 ? f * AS_W : AS_W - f * AS_W;
          if (Math.abs(this.x - front) < 8 && Math.abs(this.x - a.gap!) > 8) this.hurt();
        }
      }
    }
    this.attacks = this.attacks.filter((a) => t < a.endAt);
    for (const k of this.ink) { k.x += k.vx * dt; k.y += k.vy * dt; k.vy += 30 * dt; }
    this.ink = this.ink.filter((k) => {
      if (k.y > AS_H + 4) return false;
      const ddx = k.x - this.x, ddy = k.y - SUB_Y;
      if (ddx * ddx + ddy * ddy < (SUB_R + 1.4) * (SUB_R + 1.4)) { this.hurt(); return false; }
      return true;
    });
    if (!this.done && t >= (this.sortie?.ticks ?? AS_MAX_TICKS)) { this.done = 'time'; this.ev(this.sortie ? 'win' : 'lose', this.x, SUB_Y); }
    return this.events;
  }
  /** Gills always; eyes while they glow; the heart for a moment after a slam. */
  isOpen(w: WeakPoint) { return w.id === 'heart' ? this.tick < this.heartOpenUntil : w.id.startsWith('eye') ? this.eyesOpen : true; }
  private startAttack() {
    const t = this.tick, w = warnTicks(this.level, this.phase), r = rnd(this.rng);
    const kinds: AttackKind[] = this.phase === 1 ? ['slam', 'slam', 'volley'] : this.phase === 2 ? ['slam', 'volley', 'sweep'] : ['slam', 'sweep', 'volley', 'slam'];
    const kind = kinds[Math.floor(r * kinds.length)];
    if (kind === 'slam') {
      // Aimed where the sub is now; in phase 3 a second slam follows on the other side.
      this.attacks.push({ kind, warnAt: t, hitAt: t + w, endAt: t + w + 12, x: clamp(this.x, 9, AS_W - 9) });
      if (this.phase === 3) { const x2 = clamp(this.x + (this.x < AS_W / 2 ? 30 : -30), 9, AS_W - 9); this.attacks.push({ kind, warnAt: t + 10, hitAt: t + w + 14, endAt: t + w + 26, x: x2 }); }
    } else if (kind === 'volley') this.attacks.push({ kind, warnAt: t, hitAt: t + Math.round(w * 0.7), endAt: t + Math.round(w * 0.7) + 1, x: this.bx });
    else this.attacks.push({ kind, warnAt: t, hitAt: t + w + 8, endAt: t + w + 8 + 36, x: 0, gap: 12 + rnd(this.rng) * (AS_W - 24), dir: rnd(this.rng) < 0.5 ? 1 : -1 });
    const gapTicks = Math.max(26, Math.round(75 - this.level * 2.2 - this.phase * 9));
    this.nextAttack = t + w + gapTicks + Math.floor(rnd(this.rng) * 20);
  }
  private spawnVolley() {
    const n = 3 + this.phase + Math.min(3, Math.floor(this.level / 4)), mx = this.bx, my = this.by + 14;
    this.ev('volley', mx, my);
    for (let i = 0; i < n; i++) {
      const f = n === 1 ? 0 : i / (n - 1) - 0.5;
      this.ink.push({ id: this.ids++, x: mx, y: my, vx: f * 70 + (rnd(this.rng) - 0.5) * 8, vy: 30 + rnd(this.rng) * 18 });
    }
  }
  private damage(d: number, x: number, y: number, part: WeakPoint['id'] | 'body') {
    if (this.tick < this.roarUntil) d *= 0.25; // the roar hardens it
    const real = Math.min(this.hp, Math.round(d));
    this.hp -= real; this.dealt += real; this.landed++;
    if (part !== 'body') this.weakHits++;
    this.ev(part === 'body' ? 'armor' : 'weak', x, y, part, real);
    if (this.hp <= 0) { this.done = 'win'; this.ev('win', this.bx, this.by); }
  }
  private hurt() {
    if (this.iframes > 0 || this.done) return;
    this.hull--; this.iframes = IFRAMES; this.ev('hurt', this.x, SUB_Y);
    if (this.hull <= 0) { this.done = 'lose'; this.ev('lose', this.x, SUB_Y); }
  }
  private ev(kind: AsEvent['kind'], x: number, y: number, part?: AsEvent['part'], dmg?: number) { this.events.push({ kind, x, y, part, dmg }); }
  get score() { return assaultScore(this); }
}
export function assaultScore(r: { dealt: number; done: AssaultSim['done']; tick: number; hull: number; weakHits: number; landed: number; level: number }): number {
  const win = r.done === 'win';
  const acc = r.landed ? r.weakHits / r.landed : 0;
  return r.dealt + (win ? 500 * r.level + Math.max(0, AS_MAX_TICKS - r.tick) * 2 + r.hull * 300 : 0) + Math.round(acc * 400);
}

/** Inputs: steering changes [tick, x×4] and shots [tick, aimX×4, aimY×4]. */
export interface AssaultInputs { move: [number, number][]; fire: [number, number, number][] }
export function replayAssault(seed: number, level: number, inp: AssaultInputs, sortie?: { phase: number; ticks: number; beast?: BeastId }): AssaultSim {
  const sim = new AssaultSim(seed, level, sortie);
  let i = 0, j = 0, target = sim.x;
  while (!sim.done) {
    const t = sim.tick + 1;
    while (i < inp.move.length && inp.move[i][0] <= t) { target = inp.move[i][1] / 4; i++; }
    let aim: [number, number] | null = null;
    while (j < inp.fire.length && inp.fire[j][0] <= t) { aim = [inp.fire[j][1] / 4, inp.fire[j][2] / 4]; j++; }
    sim.step(target, aim);
  }
  return sim;
}

// ---------------- saved progress and rewards ----------------
export interface AssaultState { /** The encounter under way (`assaultstart` counts it, `assaultrun` files it). */ live?: { level: number; seed: number; rewarded: boolean } | null; cleared: number; day: number; runs: number; seed: number; best: number; bestByLevel: Record<number, number>; kills: number; firstClears: number[] }
export function assault(s: GameState): AssaultState {
  const m = (s.mini ??= {});
  return (m.assault ??= { cleared: 0, day: -1, runs: 0, seed: 1, best: 0, bestByLevel: {}, kills: 0, firstClears: [] });
}
export function assaultRunsLeft(s: GameState): number { const a = assault(s); return a.day === dayIndex(s.now) ? Math.max(0, AS_RUNS_PER_DAY - a.runs) : AS_RUNS_PER_DAY; }
export function assaultSeed(s: GameState): number { const a = assault(s); return (Math.imul(a.seed + 11, 0x9e3779b1) ^ Math.imul(dayIndex(s.now) + 5, 0x27d4eb2d)) | 0; }
export function assaultRewards(level: number, score: number, win: boolean, firstClear: boolean): Grant[] {
  const g: Grant[] = [{ type: 'resources', bag: { orichalcum: Math.round(score * (0.3 + level * 0.06)), obsidian: Math.round(score * (3 + level)) } }];
  if (win) g.push({ type: 'combatManuals', amount: 2 + Math.ceil(level / 2) });
  if (firstClear) g.push({ type: 'crystals', amount: 50 + level * 15 }, { type: 'skillManuals', amount: 3 + level });
  return g;
}
export interface AssaultResult { ok: true; score: number; done: AssaultSim['done']; dealt: number; hpMax: number; hull: number; weakHits: number; fired: number; landed: number; seconds: number; rewarded: boolean; firstClear: boolean; record: boolean; grants: Grant[] }
/** Start an encounter: it counts now, and fixes the seed the server will replay. */
export function startAssault(s: GameState, level: number): { ok: true; seed: number; rewarded: boolean } | { ok: false; reason: string } {
  const a = assault(s);
  if (!Number.isInteger(level) || level < 1 || level > AS_LEVELS) return { ok: false, reason: 'Unknown encounter' };
  if (level > a.cleared + 1) return { ok: false, reason: `Defeat encounter ${level - 1} first` };
  { const el = eraLock('assault', level, s.now); if (el) return { ok: false, reason: eraLockText(el) }; }
  const day = dayIndex(s.now);
  if (a.day !== day) { a.day = day; a.runs = 0; }
  const seed = assaultSeed(s), rewarded = a.runs < AS_RUNS_PER_DAY;
  a.runs++; a.seed++;
  a.live = { level, seed, rewarded };
  return { ok: true, seed, rewarded };
}
export function runAssault(s: GameState, level: number, raw: unknown): AssaultResult | { ok: false; reason: string } {
  const a = assault(s), live = a.live;
  if (!live || live.level !== level) return { ok: false, reason: 'No encounter under way' };
  const r = raw as Partial<AssaultInputs> | null;
  if (!r || !Array.isArray(r.move) || !Array.isArray(r.fire) || r.move.length + r.fire.length > AS_MAX_INPUTS) return { ok: false, reason: 'Invalid run' };
  const ok = (p: unknown, n: number) => Array.isArray(p) && p.length === n && p.every((v) => Number.isInteger(v) && v >= 0 && v <= AS_MAX_TICKS);
  let last = -1;
  for (const p of r.move) { if (!ok(p, 2) || p[0] < last || p[1] > AS_W * 4) return { ok: false, reason: 'Invalid run' }; last = p[0]; }
  last = -1;
  for (const p of r.fire) { if (!ok(p, 3) || p[0] < last || p[1] > AS_W * 4 || p[2] > AS_H * 4) return { ok: false, reason: 'Invalid run' }; last = p[0]; }
  const sim = replayAssault(live.seed, level, { move: r.move.map((p) => [p[0], p[1]]), fire: r.fire.map((p) => [p[0], p[1], p[2]]) });
  a.live = null;
  const rewarded = live.rewarded;
  const score = sim.score, win = sim.done === 'win';
  const firstClear = win && !a.firstClears.includes(level);
  if (firstClear) a.firstClears.push(level);
  if (win) { a.cleared = Math.max(a.cleared, level); a.kills++; s.stats.beastsSlain = (s.stats.beastsSlain ?? 0) + 1; }
  const record = score > (a.bestByLevel[level] ?? 0);
  if (record) a.bestByLevel[level] = score;
  a.best = Math.max(a.best, score);
  const grants = rewarded || firstClear ? assaultRewards(level, rewarded ? score : 0, rewarded && win, firstClear) : [];
  boostGrants(s.now, 'assault', grants, rewarded);
  applyGrants(s, grants);
  return { ok: true, score, done: sim.done, dealt: sim.dealt, hpMax: sim.hpMax, hull: sim.hull, weakHits: sim.weakHits, fired: sim.fired, landed: sim.landed, seconds: Math.round(sim.tick / AS_HZ), rewarded, firstClear, record, grants };
}
