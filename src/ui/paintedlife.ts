import type { BuildingId } from '../data/buildings';
import { sprite } from './html';
import { SeaSwimmers } from './paintedswim';

/**
 * Life in the painted Dominion (art pack 02): crew walking about the deck between the buildings, and sea life swimming
 * past behind the dome glass. The sharks, the whale and the manta bend and flap as they swim (see paintedswim.ts); the
 * smaller fish and the jellies play their atlas frames.
 *
 *   public/sprites/dome/painted/life/crew-<role>.webp   9 frames in a row: idle, 4 walking right, 4 walking away (from behind)
 *   public/sprites/dome/painted/life/fish-<kind>.webp   3 swimming frames in a row (all facing right)
 *   public/sprites/dome/painted/glass-mask.webp          where the ocean shows through the glass (fish are clipped to it)
 *
 * Everything here is decoration: no element takes a tap, and nothing reads or changes the game. The layers live in the
 * painted view's stage, outside the markup it rebuilds, so walkers keep walking across re-renders. The loop runs only
 * while the view is on screen and the page is visible, at up to 30 frames a second; with reduced motion the crew stand
 * still at their buildings and no fish swim.
 */

export type CrewRole = 'engineer' | 'medic' | 'diver' | 'guard' | 'scientist' | 'worker';
export type FishKind = 'school' | 'reef' | 'manta' | 'shark' | 'jelly' | 'whale';

/** Frame size in each crew atlas (pixels); all are 128 tall. */
const CREW_CELL: Record<CrewRole, number> = { engineer: 70, medic: 70, diver: 70, guard: 70, scientist: 74, worker: 76 };
/** Each fish atlas's frame [width, height], and how wide it is drawn on the painting. */
const FISH: Record<FishKind, { cell: [number, number]; len: number; speed: number; fps: number; frames: number[] }> = {
  school: { cell: [160, 69], len: 38, speed: 34, fps: 7, frames: [0, 1, 2, 1] },
  reef: { cell: [120, 68], len: 34, speed: 26, fps: 6, frames: [0, 1, 2, 1] },
  manta: { cell: [260, 104], len: 100, speed: 20, fps: 3, frames: [0, 1, 2, 1] },
  shark: { cell: [300, 112], len: 118, speed: 30, fps: 4, frames: [0, 1, 2, 1] },
  jelly: { cell: [150, 75], len: 44, speed: 7, fps: 2.5, frames: [0, 1, 2, 1] },
  whale: { cell: [420, 154], len: 250, speed: 11, fps: 1.5, frames: [0, 1, 2, 1] },
};

/** Which crew a building sends out. */
export const ROLE_OF: Record<BuildingId, CrewRole> = {
  magmacore: 'engineer', exchanger: 'engineer', mirror: 'engineer', quarters: 'engineer', messhall: 'worker',
  sickbay: 'medic', dome: 'medic',
  diverbay: 'diver', subdock: 'diver',
  barracks: 'guard', hullbay: 'guard', spearbay: 'guard', goliathbay: 'guard', bulkhead: 'guard',
  archive: 'scientist', hall: 'scientist', relicbeacon: 'scientist', temple: 'scientist',
  kelpfarm: 'worker', quarry: 'worker', ventrig: 'worker', smeltery: 'worker', vault: 'worker',
};

/** A plot as the walkers see it: where its pad is, how wide, and whether a building stands there. */
export interface LifePlot { id: string; x: number; y: number; w: number; b: BuildingId | null; built: boolean }

const CREW_H = 44;            // a crew member's height on the painting
const WALK = 22;              // walking speed, painting px a second
const STEP = 36;              // walk grid spacing
const DECK = { cx: 600, cy: 720, rx: 560, ry: 432 };   // the open deck, a rounded square (superellipse) on the painting

/**
 * Where crew wait at a building: beside the front corners of its base, left and right, so they never stand on the
 * nameplate (which hangs just in front of the pad's middle).
 */
export const doorsteps = (p: Pick<LifePlot, 'x' | 'y' | 'w'>): [number, number][] =>
  [[p.x - p.w * 0.4, p.y + p.w * 0.2], [p.x + p.w * 0.4, p.y + p.w * 0.2]];

/** On the open deck: inside the dome's floor and off every pad. Exported for the layout test. */
export function walkable(x: number, y: number, plots: readonly LifePlot[]): boolean {
  const dx = Math.abs(x - DECK.cx) / DECK.rx, dy = Math.abs(y - DECK.cy) / DECK.ry;
  if (dx ** 3 + dy ** 3 > 1) return false;
  for (const p of plots) {
    const ex = (x - p.x) / (p.w * 0.47), ey = (y - p.y) / (p.w * 0.27);
    if (ex * ex + ey * ey < 1) return false;
  }
  return true;
}

/** The deck as a grid of walkable points, each joined to its walkable neighbours (8 ways). */
export class DeckGraph {
  readonly pts: [number, number][] = [];
  readonly nbr: number[][] = [];
  private index = new Map<string, number>();
  constructor(private plots: readonly LifePlot[]) {
    for (let y = DECK.cy - DECK.ry; y <= DECK.cy + DECK.ry; y += STEP)
      for (let x = DECK.cx - DECK.rx; x <= DECK.cx + DECK.rx; x += STEP)
        if (walkable(x, y, plots)) { this.index.set(`${x},${y}`, this.pts.length); this.pts.push([x, y]); }
    for (const [x, y] of this.pts) {
      const n: number[] = [];
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const j = this.index.get(`${x + ox * STEP},${y + oy * STEP}`);
        if (j !== undefined && this.clear([x, y], this.pts[j])) n.push(j);
      }
      this.nbr.push(n);
    }
  }
  /** The walkable point nearest a painting point. */
  nearest(x: number, y: number): number {
    let best = -1, bd = Infinity;
    this.pts.forEach(([px, py], i) => { const d = (px - x) ** 2 + (py - y) ** 2; if (d < bd && this.nbr[i].length) { bd = d; best = i; } });
    return best;
  }
  /** Whether a straight walk between two points stays on the deck. */
  clear(a: [number, number], b: [number, number]): boolean {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8);
    for (let i = 1; i < n; i++) { const t = i / n; if (!walkable(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, this.plots)) return false; }
    return true;
  }
  /** A walk from one grid point to another (breadth first), straightened where the way is clear. */
  path(from: number, to: number): [number, number][] {
    if (from < 0 || to < 0) return [];
    const prev = new Int32Array(this.pts.length).fill(-1); prev[from] = from;
    const q = [from];
    for (let k = 0; k < q.length && prev[to] < 0; k++) for (const j of this.nbr[q[k]]) if (prev[j] < 0) { prev[j] = q[k]; q.push(j); }
    if (prev[to] < 0) return [];
    const raw: [number, number][] = [];
    for (let i = to; ; i = prev[i]) { raw.push(this.pts[i]); if (i === from) break; }
    raw.reverse();
    const out: [number, number][] = [raw[0]];
    for (let i = 0; i < raw.length - 1;) {
      let j = raw.length - 1;
      while (j > i + 1 && !this.clear(raw[i], raw[j])) j--;
      out.push(raw[j]); i = j;
    }
    return out;
  }
}

interface Walker { el: HTMLElement; role: CrewRole; home: number; x: number; y: number; path: [number, number][]; wait: number; t: number; flip: boolean; away: boolean; z: number }
interface Swimmer { el: HTMLElement; kind: FishKind; x: number; y: number; dir: 1 | -1; scale: number; wait: number; t: number; bob: number }

const WALK_RIGHT = [1, 2, 3, 4];    // mirrored for walking left; the idle frame is 0
const WALK_AWAY = [5, 6, 7, 8];     // from behind, for walking up the screen
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class DomeLife {
  /** Crew layer (no stacking context of its own, so each walker sorts with the buildings by depth). */
  readonly crewLayer: HTMLDivElement;
  /** Sea layer, clipped to the dome glass and drawn under the light rays. */
  readonly seaLayer: HTMLDivElement;
  private graph: DeckGraph | null = null;
  private key = '';
  private stops: number[] = [];
  private walkers: Walker[] = [];
  private fish: Swimmer[] = [];
  private swim: SeaSwimmers | null = null;
  private raf = 0;
  private last = 0;
  private host: HTMLElement | null = null;

  constructor() {
    this.crewLayer = document.createElement('div'); this.crewLayer.className = 'pd-life'; this.crewLayer.setAttribute('aria-hidden', 'true');
    this.seaLayer = document.createElement('div'); this.seaLayer.className = 'pd-sea'; this.seaLayer.setAttribute('aria-hidden', 'true');
    this.seaLayer.style.setProperty('--mask', `url("${sprite('dome/painted/glass-mask.webp')}")`);
    document.addEventListener('visibilitychange', () => this.kick());
  }

  /** Bring the crew in line with the dome: more buildings, more crew; a new layout, a new walk graph. */
  update(plots: LifePlot[]) {
    const key = plots.map((p) => `${p.id}:${p.built ? p.b : ''}`).join('|');
    if (key === this.key) return;
    this.key = key;
    this.graph = new DeckGraph(plots);
    const built = plots.filter((p) => p.built && p.b);
    // each building's two doorsteps, beside the front corners of its base
    this.stops = built.flatMap((p) => doorsteps(p).map(([x, y]) => this.graph!.nearest(x, y))).filter((i) => i >= 0);
    const want = Math.min(10, 2 + Math.floor(built.length / 3));
    const homes = built.filter((p) => p.id !== 'p_magmacore').sort(() => Math.random() - 0.5);
    while (this.walkers.length > want) this.walkers.pop()!.el.remove();
    this.walkers.forEach((w) => { w.path = []; w.wait = rnd(0, 1.5); const s = this.graph!.pts[this.graph!.nearest(w.x, w.y)]; if (s) { w.x = s[0]; w.y = s[1]; } });
    for (let i = this.walkers.length; i < want && homes.length; i++) {
      const home = homes[i % homes.length];
      const role = ROLE_OF[home.b!] ?? 'worker';
      const d = doorsteps(home)[i % 2];
      const at = this.graph.nearest(d[0], d[1]);
      if (at < 0) continue;
      const el = document.createElement('i');
      el.className = 'pd-crew';
      const cw = CREW_CELL[role] * CREW_H / 128;
      el.style.cssText = `width:${cw.toFixed(1)}px;height:${CREW_H}px;background-image:url("${sprite(`dome/painted/life/crew-${role}.webp`)}")`;
      this.crewLayer.appendChild(el);
      const [x, y] = this.graph.pts[at];
      this.walkers.push({ el, role, home: at, x, y, path: [], wait: rnd(0.3, 3), t: Math.random() * 2, flip: Math.random() < 0.5, away: false, z: 0 });
    }
    if (!this.fish.length) {
      const kinds: FishKind[] = ['school', 'school', 'reef', 'jelly', 'jelly'];
      this.swim = new SeaSwimmers(this.seaLayer);
      for (const kind of kinds) {
        const el = document.createElement('i'); el.className = 'pd-fish';
        const f = FISH[kind];
        el.style.cssText = `width:${f.len}px;height:${(f.len * f.cell[1] / f.cell[0]).toFixed(1)}px;background-image:url("${sprite(`dome/painted/life/fish-${kind}.webp`)}")`;
        this.seaLayer.appendChild(el);
        const s: Swimmer = { el, kind, x: 0, y: 0, dir: 1, scale: 1, wait: 0, t: 0, bob: Math.random() * 6 };
        this.spawn(s, true);
        this.fish.push(s);
      }
    }
    this.draw(true);
  }

  /** Start (or keep) the loop while the view is in the page. */
  attach(host: HTMLElement) { this.host = host; this.kick(); }

  private kick() {
    if (this.raf || reduced() || document.hidden || !this.host?.isConnected) return;
    this.last = performance.now();
    const tick = (now: number) => {
      this.raf = 0;
      if (document.hidden || !this.host?.isConnected) return;
      const dt = Math.min(0.1, (now - this.last) / 1000);
      if (dt >= 1 / 31) { this.last = now; this.step(dt); this.draw(false); }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private spawn(s: Swimmer, first: boolean) {
    const f = FISH[s.kind];
    s.dir = Math.random() < 0.5 ? 1 : -1;
    // a far fish is smaller and swims higher up the glass
    s.scale = s.kind === 'whale' ? rnd(0.7, 1) : rnd(0.6, 1.1);
    s.y = s.kind === 'whale' ? rnd(60, 150) : rnd(30, 230 - f.len * 0.2);
    const off = f.len * s.scale + 20;
    s.x = first ? rnd(60, 1140) : s.dir > 0 ? -off : 1199 + off;
    s.wait = first ? 0 : rnd(2, s.kind === 'whale' ? 40 : 14);
    s.t = Math.random() * 4;
  }

  private step(dt: number) {
    const g = this.graph;
    if (g) for (const w of this.walkers) {
      w.t += dt;
      if (w.wait > 0) { w.wait -= dt; continue; }
      if (!w.path.length) {
        // next trip: mostly to another building's doorstep, sometimes back home
        const to = Math.random() < 0.3 ? w.home : this.stops[Math.floor(Math.random() * this.stops.length)] ?? w.home;
        w.path = g.path(g.nearest(w.x, w.y), to).slice(1);
        if (!w.path.length) { w.wait = rnd(1, 3); continue; }
      }
      const [tx, ty] = w.path[0];
      const dx = tx - w.x, dy = ty - w.y, d = Math.hypot(dx, dy), go = WALK * dt;
      if (Math.abs(dx) > 1) w.flip = dx < 0;
      // heading up the screen more than sideways: seen from behind
      if (d > 0.5) w.away = dy < 0 && -dy > Math.abs(dx) * 0.6;
      if (d <= go) { w.x = tx; w.y = ty; w.path.shift(); if (!w.path.length) w.wait = rnd(1.5, 5); }
      else { w.x += (dx / d) * go; w.y += (dy / d) * go; }
    }
    for (const s of this.fish) {
      s.t += dt;
      if (s.wait > 0) { s.wait -= dt; continue; }
      const f = FISH[s.kind];
      s.x += s.dir * f.speed * s.scale * dt;
      const off = f.len * s.scale + 30;
      if (s.x < -off || s.x > 1199 + off) this.spawn(s, false);
    }
    this.swim?.step(dt);
  }

  private draw(all: boolean) {
    for (const w of this.walkers) {
      const walking = w.wait <= 0 && w.path.length > 0;
      const frame = walking ? (w.away ? WALK_AWAY : WALK_RIGHT)[Math.floor(w.t * 7) % 4] : 0;
      const flip = w.flip && !(walking && w.away);
      const cw = CREW_CELL[w.role] * CREW_H / 128;
      w.el.style.transform = `translate3d(${(w.x - cw / 2).toFixed(1)}px,${(w.y - CREW_H).toFixed(1)}px,0)${flip ? ' scaleX(-1)' : ''}`;
      w.el.style.backgroundPositionX = `${frame * 12.5}%`;
      const z = Math.round(w.y);
      if (all || z !== w.z) { w.z = z; w.el.style.zIndex = String(z); }
    }
    for (const s of this.fish) {
      const f = FISH[s.kind];
      const frame = f.frames[Math.floor(s.t * f.fps) % f.frames.length];
      const bob = Math.sin(s.t * (s.kind === 'jelly' ? 1.2 : 0.8) + s.bob) * (s.kind === 'jelly' ? 6 : 3);
      s.el.style.transform = `translate3d(${(s.x - f.len / 2).toFixed(1)}px,${(s.y + bob).toFixed(1)}px,0) scale(${(s.dir * s.scale).toFixed(3)},${s.scale.toFixed(3)})`;
      s.el.style.backgroundPositionX = `${frame * 50}%`;
      s.el.style.visibility = s.wait > 0 ? 'hidden' : '';
    }
    this.swim?.draw();
  }
}
