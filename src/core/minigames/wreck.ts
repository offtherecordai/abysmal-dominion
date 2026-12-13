/**
 * WRECK RECOVERY — a salvage sub on the surface line lowers a recovery claw on a cable into a wreck field. The claw
 * swings behind the sub (real pendulum physics: start and stop smoothly or it drifts), drops on a tap, closes on
 * whatever it lands on and hauls it up; heavy finds rise slowly. Cargo crates, salvaged equipment, ancient artifacts
 * and the rare Abyssal relic score; fragile amphorae shatter if the descending claw strikes them (a penalty) unless
 * they are the thing it closes on; sea urchins fray the cable (three frays and the dive ends). Currents sway the line.
 * Fifteen sites grow deeper, busier and rougher.
 *
 * Deterministic and server-checked like the other pilot games: Verlet physics at 30 Hz with Math.sqrt only; the
 * client records the sub's target position and its drop taps; `wreckrun` replays them.
 */
import type { Grant } from '../../monetization/catalog';
import { applyGrants } from '../grants';
import { boostGrants } from '../themeweek';
import { dayIndex, type GameState } from '../state';
import { eraLock, eraLockText } from '../eras';

export const WR_HZ = 30, WR_W = 100, WR_H = 150, WR_SITES = 15, WR_RUNS_PER_DAY = 5, WR_MAX_INPUTS = 4000;
export const TOP_Y = 14, CLAW_R = 3, FRAYS = 3;
const L_MIN = 10, DROP_SPEED = 75, LIFT_SPEED = 62, GRAB_TICKS = 8;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
function rnd(h: { s: number }): number {
  let t = (h.s = (h.s + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const tri = (t: number, period: number) => { const p = ((t % period) + period) % period / period; return p < 0.5 ? 4 * p - 1 : 3 - 4 * p; };

export type ItemKind = 'crate' | 'gear' | 'artifact' | 'relic' | 'amphora' | 'urchin';
export const ITEM: Record<ItemKind, { value: number; r: number; weight: number; label: string }> = {
  crate: { value: 100, r: 4.5, weight: 1.3, label: 'Cargo crate' },
  gear: { value: 220, r: 4, weight: 1.6, label: 'Salvaged equipment' },
  artifact: { value: 450, r: 3.5, weight: 1, label: 'Ancient artifact' },
  relic: { value: 1200, r: 3.2, weight: 2.2, label: 'Abyssal relic' },
  amphora: { value: 300, r: 3.6, weight: 1.1, label: 'Sealed amphora' },
  urchin: { value: 0, r: 3.4, weight: 0, label: 'Sea urchin' },
};
export const AMPHORA_PENALTY = 150;
export interface Item { id: number; kind: ItemKind; x: number; y: number; r: number; gone: boolean; broken: boolean }
export interface Site { seed: number; level: number; floor: number[]; items: Item[]; seconds: number; current: number }

/** The seabed height at x (sampled every 2 units). */
export const floorAt = (s: Site, x: number) => { const i = clamp(x / 2, 0, s.floor.length - 1), a = Math.floor(i), f = i - a; return s.floor[a] * (1 - f) + s.floor[Math.min(s.floor.length - 1, a + 1)] * f; };

export function buildSite(seed: number, level: number): Site {
  const rng = { s: seed | 0 }, depth = WR_H - 30 + Math.min(14, level), floor: number[] = [];
  let h = depth;
  for (let x = 0; x <= WR_W; x += 2) { h = clamp(h + (rnd(rng) - 0.5) * 3, depth - 10, WR_H - 6); floor.push(h); }
  const site: Site = { seed, level, floor, items: [], seconds: 85 + Math.min(30, level * 2), current: level < 3 ? 0 : 3 + level * 0.6 };
  // Finds and hazards on the seabed, never overlapping; the deeper the site the richer and nastier.
  const want: ItemKind[] = [];
  const add = (k: ItemKind, n: number) => { for (let i = 0; i < n; i++) want.push(k); };
  add('crate', 4 + Math.floor(level / 3)); add('gear', 2 + Math.floor(level / 4)); add('artifact', 1 + Math.floor(level / 5));
  add('amphora', 2 + Math.floor(level / 3)); add('urchin', Math.min(9, 1 + Math.floor(level / 2)));
  if (level >= 4) add('relic', level >= 10 ? 2 : 1);
  let id = 0;
  for (const kind of want) {
    for (let tries = 0; tries < 40; tries++) {
      const r = ITEM[kind].r, x = 8 + rnd(rng) * (WR_W - 16);
      const stackOn = site.items.find((o) => !o.gone && Math.abs(o.x - x) < o.r + r && o.kind !== 'urchin' && kind !== 'urchin' && rnd(rng) < 0.25);
      const y = stackOn ? stackOn.y - stackOn.r - r : floorAt(site, x) - r;
      if (site.items.some((o) => { const dx = o.x - x, dy = o.y - y; return dx * dx + dy * dy < (o.r + r + 0.6) * (o.r + r + 0.6); })) continue;
      site.items.push({ id: id++, kind, x, y, r, gone: false, broken: false });
      break;
    }
  }
  return site;
}

export interface WrEvent { kind: 'drop' | 'grab' | 'miss' | 'bank' | 'shatter' | 'fray' | 'snap' | 'end'; x: number; y: number; item?: ItemKind; value?: number }
export class WreckSim {
  readonly site: Site;
  tick = 0; subX = WR_W / 2; subV = 0; target = WR_W / 2;
  // The claw: a point on a cable of length len hanging from the sub (Verlet: current and previous position).
  cx = WR_W / 2; cy = TOP_Y + L_MIN; px = WR_W / 2; py = TOP_Y + L_MIN; len = L_MIN;
  mode: 'idle' | 'drop' | 'grab' | 'lift' = 'idle'; grabT = 0; held: Item | null = null;
  score = 0; banked: Record<ItemKind, number> = { crate: 0, gear: 0, artifact: 0, relic: 0, amphora: 0, urchin: 0 }; frays = 0; shattered = 0; combo = 0;
  done: 'time' | 'snap' | 'cleared' | null = null;
  events: WrEvent[] = [];
  constructor(seed: number, level: number) { this.site = buildSite(seed, level); }
  get timeLeft() { return Math.max(0, this.site.seconds - this.tick / WR_HZ); }
  step(target: number, drop: boolean): WrEvent[] {
    if (this.done) return [];
    this.events = [];
    this.tick++;
    const dt = 1 / WR_HZ, s = this.site;
    // The sub: eases toward the target along the surface line.
    this.target = clamp(target, 6, WR_W - 6);
    const want = clamp((this.target - this.subX) * 6, -45, 45);
    this.subV += clamp(want - this.subV, -150 * dt, 150 * dt);
    this.subX = clamp(this.subX + this.subV * dt, 6, WR_W - 6);
    if (drop && this.mode === 'idle') { this.mode = 'drop'; this.ev('drop', this.cx, this.cy); }
    // Cable length by mode.
    const heavy = this.held ? 0.6 + ITEM[this.held.kind].weight * 0.4 : 1;
    if (this.mode === 'drop') this.len += DROP_SPEED * dt;
    else if (this.mode === 'lift') this.len = Math.max(L_MIN, this.len - (LIFT_SPEED / heavy) * dt);
    // Verlet: gravity (less while descending under the cable's pull), drag, the current.
    const cur = s.current * tri(this.tick, 210) * (0.3 + 0.7 * ((this.cy - TOP_Y) / (WR_H - TOP_Y)));
    const vx = (this.cx - this.px) * 0.955, vy = (this.cy - this.py) * 0.955; // water drag settles a swing in about a second
    this.px = this.cx; this.py = this.cy;
    this.cx += vx + cur * dt * dt * 14; this.cy += vy + 240 * dt * dt;
    // Keep the claw on its cable.
    const ax = this.subX, ay = TOP_Y, dx = this.cx - ax, dy = this.cy - ay, d = Math.sqrt(dx * dx + dy * dy) || 1;
    if (d > this.len || this.mode !== 'drop') { this.cx = ax + (dx / d) * this.len; this.cy = ay + (dy / d) * this.len; }
    if (this.cy < ay + 2) this.cy = ay + 2;
    this.cx = clamp(this.cx, CLAW_R, WR_W - CLAW_R);
    if (this.held) { this.held.x = this.cx; this.held.y = this.cy + CLAW_R + this.held.r * 0.6; }
    // Contact while descending: the first find or the seabed stops the claw; urchins fray; amphorae it strikes break.
    if (this.mode === 'drop') {
      const speed = Math.sqrt(vx * vx + vy * vy) * WR_HZ;
      let stop = this.cy + CLAW_R >= floorAt(s, this.cx);
      for (const o of s.items) {
        if (o.gone) continue;
        const ox = this.cx - o.x, oy = this.cy - o.y, rr = o.r + CLAW_R;
        if (ox * ox + oy * oy > rr * rr) continue;
        if (o.kind === 'urchin') { o.gone = true; this.frays++; this.combo = 0; this.ev('fray', o.x, o.y, 'urchin'); if (this.frays >= FRAYS) { this.done = 'snap'; this.ev('snap', this.cx, this.cy); return this.events; } continue; }
        // A hard, sideways strike on an amphora breaks it; landing gently on top lets the claw close on it.
        if (o.kind === 'amphora' && (speed > 120 || (Math.abs(ox) > o.r * 0.7 && oy > -o.r * 0.4))) { o.gone = true; o.broken = true; this.shattered++; this.score = Math.max(0, this.score - AMPHORA_PENALTY); this.combo = 0; this.ev('shatter', o.x, o.y, 'amphora', -AMPHORA_PENALTY); continue; }
        stop = true;
      }
      if (stop || this.len > WR_H) { this.mode = 'grab'; this.grabT = GRAB_TICKS; }
    } else if (this.mode === 'grab') {
      if (--this.grabT <= 0) {
        // Close on the nearest find in reach.
        let best: Item | null = null, bd = 1e9;
        for (const o of s.items) { if (o.gone || o.kind === 'urchin') continue; const ox = this.cx - o.x, oy = this.cy - o.y, dd = ox * ox + oy * oy, rr = o.r + CLAW_R + 1.5; if (dd <= rr * rr && dd < bd) { bd = dd; best = o; } }
        if (best) { best.gone = true; this.held = best; this.ev('grab', best.x, best.y, best.kind); } else { this.combo = 0; this.ev('miss', this.cx, this.cy); }
        this.mode = 'lift';
        this.len = Math.sqrt((this.cx - this.subX) * (this.cx - this.subX) + (this.cy - TOP_Y) * (this.cy - TOP_Y));
      }
    } else if (this.mode === 'lift' && this.len <= L_MIN + 0.01) {
      if (this.held) {
        this.combo++;
        const v = Math.round(ITEM[this.held.kind].value * (1 + Math.min(4, this.combo - 1) * 0.15));
        this.score += v; this.banked[this.held.kind]++; this.ev('bank', this.subX, TOP_Y, this.held.kind, v);
        this.held = null;
      }
      this.mode = 'idle';
      if (!s.items.some((o) => !o.gone && o.kind !== 'urchin')) { this.done = 'cleared'; this.ev('end', this.subX, TOP_Y); }
    }
    if (!this.done && this.timeLeft <= 0) { this.done = 'time'; this.ev('end', this.subX, TOP_Y); }
    return this.events;
  }
  private ev(kind: WrEvent['kind'], x: number, y: number, item?: ItemKind, value?: number) { this.events.push({ kind, x, y, item, value }); }
  /** Score with the clean-dive bonus (every find raised, no amphora broken) and the time left on a clear. */
  get final() { return this.score + (this.done === 'cleared' ? Math.round(this.timeLeft) * 20 + (this.shattered ? 0 : 500) : 0); }
}

export interface WreckInputs { move: [number, number][]; drop: number[] }
export function replayWreck(seed: number, level: number, inp: WreckInputs): WreckSim {
  const sim = new WreckSim(seed, level);
  let i = 0, j = 0, target = sim.subX;
  while (!sim.done) {
    const t = sim.tick + 1;
    while (i < inp.move.length && inp.move[i][0] <= t) { target = inp.move[i][1] / 4; i++; }
    let drop = false;
    while (j < inp.drop.length && inp.drop[j] <= t) { drop = true; j++; }
    sim.step(target, drop);
  }
  return sim;
}

// ---------------- saved progress and rewards ----------------
export interface WreckState { live?: { level: number; seed: number; rewarded: boolean } | null; cleared: number; day: number; runs: number; seed: number; best: Record<number, number>; relics: number; firstClears: number[] }
export function wreck(s: GameState): WreckState { const m = (s.mini ??= {}); return (m.wreck ??= { cleared: 0, day: -1, runs: 0, seed: 1, best: {}, relics: 0, firstClears: [] }); }
export function wreckRunsLeft(s: GameState): number { const w = wreck(s); return w.day === dayIndex(s.now) ? Math.max(0, WR_RUNS_PER_DAY - w.runs) : WR_RUNS_PER_DAY; }
/** A site counts as recovered when the dive raised enough of its finds' value (35% at site 1, rising 2.5% a site) without snapping the cable. */
export const passMark = (site: Site) => Math.round(site.items.filter((o) => o.kind !== 'urchin').reduce((a, o) => a + ITEM[o.kind].value, 0) * (0.35 + (site.level - 1) * 0.025));
export function wreckRewards(level: number, score: number, relics: number, firstClear: boolean): Grant[] {
  const g: Grant[] = [{ type: 'resources', bag: { obsidian: Math.round(score * (5 + level)), orichalcum: Math.round(score * (0.2 + level * 0.03)) } }];
  if (relics) g.push({ type: 'relicEssence', amount: relics * (4 + level) });
  if (firstClear) g.push({ type: 'crystals', amount: 35 + level * 12 }, { type: 'blueprints', amount: 3 + level });
  return g;
}
export function startWreck(s: GameState, level: number): { ok: true; seed: number; rewarded: boolean } | { ok: false; reason: string } {
  const w = wreck(s);
  if (!Number.isInteger(level) || level < 1 || level > WR_SITES) return { ok: false, reason: 'Unknown wreck site' };
  if (level > w.cleared + 1) return { ok: false, reason: `Recover site ${level - 1} first` };
  { const el = eraLock('wreck', level, s.now); if (el) return { ok: false, reason: eraLockText(el) }; }
  const day = dayIndex(s.now);
  if (w.day !== day) { w.day = day; w.runs = 0; }
  const seed = (Math.imul(w.seed + 23, 0x9e3779b1) ^ Math.imul(level + 9, 0x27d4eb2d)) | 0, rewarded = w.runs < WR_RUNS_PER_DAY;
  w.runs++; w.seed++;
  w.live = { level, seed, rewarded };
  return { ok: true, seed, rewarded };
}
export interface WreckResult { ok: true; score: number; done: WreckSim['done']; banked: Record<ItemKind, number>; shattered: number; frays: number; passed: boolean; pass: number; rewarded: boolean; firstClear: boolean; record: boolean; grants: Grant[] }
export function runWreck(s: GameState, level: number, raw: unknown): WreckResult | { ok: false; reason: string } {
  const w = wreck(s), live = w.live;
  if (!live || live.level !== level) return { ok: false, reason: 'No dive under way' };
  const r = raw as Partial<WreckInputs> | null;
  if (!r || !Array.isArray(r.move) || !Array.isArray(r.drop) || r.move.length + r.drop.length > WR_MAX_INPUTS) return { ok: false, reason: 'Invalid run' };
  const maxT = 200 * WR_HZ;
  let last = -1;
  for (const p of r.move) { if (!Array.isArray(p) || p.length !== 2 || !Number.isInteger(p[0]) || !Number.isInteger(p[1]) || p[0] < last || p[0] > maxT || p[1] < 0 || p[1] > WR_W * 4) return { ok: false, reason: 'Invalid run' }; last = p[0]; }
  last = -1;
  for (const t of r.drop) { if (!Number.isInteger(t) || t < last || t > maxT) return { ok: false, reason: 'Invalid run' }; last = t; }
  const sim = replayWreck(live.seed, level, { move: r.move.map((p) => [p[0], p[1]]), drop: r.drop.slice() });
  w.live = null;
  const score = sim.final, pass = passMark(sim.site), passed = sim.done !== 'snap' && sim.score >= pass;
  const firstClear = passed && !w.firstClears.includes(level);
  if (firstClear) w.firstClears.push(level);
  if (passed) w.cleared = Math.max(w.cleared, level);
  const record = score > (w.best[level] ?? 0);
  if (record) w.best[level] = score;
  w.relics += sim.banked.relic;
  const grants = live.rewarded || firstClear ? wreckRewards(level, live.rewarded ? score : 0, live.rewarded ? sim.banked.relic : 0, firstClear) : [];
  boostGrants(s.now, 'wreck', grants, live.rewarded);
  applyGrants(s, grants);
  return { ok: true, score, done: sim.done, banked: { ...sim.banked }, shattered: sim.shattered, frays: sim.frays, passed, pass, rewarded: live.rewarded, firstClear, record, grants };
}
