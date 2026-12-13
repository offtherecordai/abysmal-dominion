import type { BuildingId } from '../data/buildings';
import { sprite } from './html';
import { SeaSwimmers } from './paintedswim';
import FOOT from './paintedfoot.json';
import type { GameState } from '../core/state';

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
 * while the view is on screen and the page is visible, at up to 60 frames a second; with reduced motion the crew stand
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
/** The walkers the crew sends out: one per three crew at their posts (2–12), in proportion to the roles (sub crews
 *  walk in diver's gear). Without a crew yet, the Dome's buildings decide as before. */
export function crewMix(s: GameState): CrewRole[] | null {
  const c = s.crew; if (!c) return null;
  const counts: [CrewRole, number][] = [['engineer', c.roles.engineer - c.busy.engineer], ['scientist', c.roles.scientist - c.busy.scientist], ['diver', c.roles.diver - c.busy.diver + c.roles.subcrew - c.busy.subcrew], ['medic', c.roles.medic - c.busy.medic], ['guard', c.roles.guard - c.busy.guard], ['worker', c.roles.worker - c.busy.worker]];
  const total = counts.reduce((a, [, n]) => a + Math.max(0, n), 0); if (!total) return [];
  const want = Math.max(2, Math.min(12, Math.round(total / 3)));
  const out: CrewRole[] = [];
  // Largest-remainder split, so a role with any crew at all tends to show.
  const shares = counts.map(([r, n]) => ({ r, q: (Math.max(0, n) / total) * want }));
  for (const sh of shares) for (let i = 0; i < Math.floor(sh.q); i++) out.push(sh.r);
  for (const sh of shares.sort((a, b) => (b.q % 1) - (a.q % 1))) if (out.length < want && sh.q > 0) out.push(sh.r);
  return out.slice(0, want);
}
export const ROLE_OF: Record<BuildingId, CrewRole> = {
  magmacore: 'engineer', exchanger: 'engineer', mirror: 'engineer', quarters: 'engineer', messhall: 'worker',
  sickbay: 'medic', dome: 'medic',
  diverbay: 'diver', subdock: 'diver',
  barracks: 'guard', hullbay: 'guard', spearbay: 'guard', goliathbay: 'guard', bulkhead: 'guard',
  archive: 'scientist', hall: 'scientist', relicbeacon: 'scientist', temple: 'scientist',
  kelpfarm: 'worker', quarry: 'worker', ventrig: 'worker', smeltery: 'worker', vault: 'worker',
};

/**
 * A plot as the walkers see it: where its pad is, how wide, whether a building stands there, and which painting
 * (`art`, e.g. "magmacore-s2") so its real footprint can be kept clear.
 */
export interface LifePlot { id: string; x: number; y: number; w: number; b: BuildingId | null; built: boolean; art?: string }

const CREW_H = 44;            // a crew member's height on the painting
const WALK = 72;              // walking speed over the ground, painting px a second: a brisk pace, about a tile a second
const STEP = 18;              // walk grid spacing
/** The deck is seen at an angle: a step up or down the screen covers this much less of the painting than one across. */
const DEPTH = 0.6;
/**
 * Feet planted: the walk cycle moves on by distance travelled ON SCREEN, one frame of the four every STRIDE px, so a
 * walker never cycles its legs faster than it moves (counted on the ground, a walk down the screen raced the legs).
 */
export const STRIDE = 9;
/** While walking the legs never cycle slower than this (frames a second), so a slow turn or a step up the screen never freezes into a glide. */
export const MIN_WALK_FPS = 7;
const CYCLE = STRIDE * 4;
/** The walk-cycle phase after moving (dx, dy) painting px on screen. */
export const stepPhase = (phase: number, dx: number, dy: number) => (phase + Math.hypot(dx, dy) / CYCLE) % 1;
/**
 * Facing: the crew sheets face right, so moving left (smoothed sideways speed under -0.05 px a frame) mirrors the
 * walker and moving right (over 0.05) un-mirrors it. In between (straight up or down the screen) it keeps its facing.
 */
export const FLIP_EPS = 0.05;
export const faceLeft = (flip: boolean, vx: number) => (vx < -FLIP_EPS ? true : vx > FLIP_EPS ? false : flip);
/** How far walkers keep from a building's base: across (half a body width and a little) and in front / behind. */
const BUF_X = 13, BUF_FRONT = 7, BUF_BACK = 5;
/** Walkers steer apart inside this distance. */
const PERSONAL = 20;

/**
 * The paved deck, traced from the floor painting (painting px, clockwise from the back left): inside the planters, the
 * railing and the lamp posts at its rim. Lamp posts that stand on the paving are kept clear separately.
 */
export const DECK_EDGE: readonly [number, number][] = [
  [175, 330], [1020, 330], [1080, 380], [1120, 440], [1150, 490], [1155, 590], [1095, 615], [1085, 690], [1135, 705],
  [1150, 820], [1110, 865], [885, 1055], [770, 1088], [430, 1088], [330, 1055], [90, 865], [55, 825], [55, 705], [110, 690], [105, 615],
  [48, 590], [48, 490], [80, 440], [115, 380],
];
const LAMPS: readonly [number, number][] = [[345, 1003], [880, 1010], [62, 795], [1137, 795], [30, 555], [1172, 555], [93, 345], [1075, 345]];
function onDeck(x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = DECK_EDGE.length - 1; i < DECK_EDGE.length; j = i++) {
    const [xi, yi] = DECK_EDGE[i], [xj, yj] = DECK_EDGE[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  if (!inside) return false;
  for (const [lx, ly] of LAMPS) if ((x - lx) ** 2 + ((y - ly) / 0.7) ** 2 < 20 * 20) return false;
  return true;
}
/**
 * Whether a point is on a building's base (plus the walkers' keep-clear margin). The base is measured from the
 * painting (paintedfoot.json, tools/painted-footprints.py): for 24 slices across the picture, how far in front of the pad
 * middle the base reaches; the back edge mirrors the front. A plot without a painting keeps its pad's oval.
 */
export function onBase(x: number, y: number, p: LifePlot): boolean {
  const prof = p.built && p.art ? (FOOT as Record<string, number[]>)[p.art] : undefined;
  if (!prof) { const ex = (x - p.x) / (p.w * 0.47), ey = (y - p.y) / (p.w * 0.27); return ex * ex + ey * ey < 1; }
  const left = p.x - p.w / 2, n = prof.length;
  if (x < left - BUF_X || x > left + p.w + BUF_X) return false;
  // the deepest slice within a body's width of the point
  const i0 = Math.max(0, Math.floor(((x - BUF_X - left) / p.w) * n)), i1 = Math.min(n - 1, Math.floor(((x + BUF_X - left) / p.w) * n));
  let d = 0;
  for (let i = i0; i <= i1; i++) d = Math.max(d, prof[i]);
  if (d <= 0) return false;
  d *= p.w;
  return y < p.y + d + BUF_FRONT && y > p.y - d - BUF_BACK;
}

/**
 * Where crew wait at a building: beside the front corners of its base, left and right, so they never stand on the
 * nameplate (which hangs just in front of the pad's middle).
 */
export const doorsteps = (p: Pick<LifePlot, 'x' | 'y' | 'w'>): [number, number][] =>
  [[p.x - p.w * 0.4, p.y + p.w * 0.22], [p.x + p.w * 0.4, p.y + p.w * 0.22]];

/** On the paved deck and off every building's base and every open pad. Exported for the layout test. */
export function walkable(x: number, y: number, plots: readonly LifePlot[]): boolean {
  if (!onDeck(x, y)) return false;
  for (const p of plots) if (Math.abs(x - p.x) < p.w * 0.5 + BUF_X + 2 && onBase(x, y, p)) return false;
  return true;
}

/** The deck as a grid of walkable points, each joined to its walkable neighbours (8 ways). */
export class DeckGraph {
  readonly pts: [number, number][] = [];
  readonly nbr: number[][] = [];
  private index = new Map<string, number>();
  constructor(private plots: readonly LifePlot[]) {
    for (let y = 300; y <= 1080; y += STEP)
      for (let x = 30; x <= 1170; x += STEP)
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
  /** The nearest walkable point that can be walked to in a straight line from a painting point (else the nearest). */
  nearestClear(x: number, y: number): number {
    const order = this.pts.map((p, i) => [(p[0] - x) ** 2 + (p[1] - y) ** 2, i] as const).filter(([, i]) => this.nbr[i].length).sort((a, b) => a[0] - b[0]);
    for (const [, i] of order.slice(0, 12)) if (this.clear([x, y], this.pts[i])) return i;
    return order[0]?.[1] ?? -1;
  }
  /** The walkable point nearest a painting point. */
  nearest(x: number, y: number): number {
    let best = -1, bd = Infinity;
    this.pts.forEach(([px, py], i) => { const d = (px - x) ** 2 + (py - y) ** 2; if (d < bd && this.nbr[i].length) { bd = d; best = i; } });
    return best;
  }
  /** Whether a straight walk between two points stays on the deck. */
  clear(a: [number, number], b: [number, number]): boolean {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5);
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

interface Walker {
  el: HTMLElement; sh: HTMLElement; role: CrewRole; home: number; x: number; y: number; path: [number, number][]; wait: number; t: number;
  /** Current speed (painting px a second, over the ground) and heading (radians, on the ground: y foreshortened). */
  v: number; dir: number;
  /** The trip's destination (a walk-grid point), kept so a blocked walker can find the way to it again. */
  dest: number;
  /** Facing: left (mirrored), and seen from behind (walking up the screen). */
  flip: boolean; away: boolean;
  /** Walk-cycle phase, 0–1 per two steps, advanced by distance moved on screen; smoothed sideways speed (px a frame). */
  phase: number; vx: number;
  /** For getting unstuck: where it was a moment ago. */
  stuck: number; lx: number; ly: number; blocked: number;
  z: number;
  /** Into a doorway (fading out at the door), inside for a while, then back out (fading in at the door). */
  door?: { stage: 'in' | 'inside' | 'out'; t: number; dur: number; ax: number; ay: number; bx: number; by: number };
  /** Opacity (only below 1 at a doorway). */
  alpha: number;
}
interface Swimmer { el: HTMLElement; kind: FishKind; x: number; y: number; dir: 1 | -1; scale: number; wait: number; t: number; bob: number }
/** The idle frame: the neutral standing pose (front three-quarter, facing right); walkers always settle on it. */
const IDLE = 0;
/** Walking right: four frames, one full cycle (mirrored for walking left). */
const WALK_RIGHT = [1, 2, 3, 4];
/**
 * Walking away up the screen: frames 6, 7, 8, 7 as one cycle. The sheets do not draw them all turned the same way, so
 * each role mirrors the ones turned to the left: after this every frame faces up and to the right (and the whole set
 * is mirrored for walking up and to the left). Measured from the pictures (tools: walk frame check).
 */
const WALK_AWAY = [6, 7, 8, 7];
const AWAY_MIRROR: Record<CrewRole, [boolean, boolean, boolean]> = {
  engineer: [false, true, false], medic: [false, true, false], diver: [false, true, false], guard: [false, true, false],
  scientist: [true, true, false], worker: [false, true, true],
};
const awayMirror = (role: CrewRole, f: number) => AWAY_MIRROR[role][f - 6];
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Where a walker on its way is drawn and how: which frame, mirrored or not, and the body's step bounce, lean and
 * squash. Pure, for the tests: `phase` is the walk cycle (0–1 per two steps), `k` how much of full speed it is at.
 */
export function walkPose(role: CrewRole, o: { phase: number; k: number; flip: boolean; away: boolean; walking: boolean; t: number }) {
  if (!o.walking) {
    // standing: snap straight to the neutral pose (frame 0), level and upright
    return { frame: IDLE, mirror: o.flip, bob: 0, lean: 0, sx: 1, sy: 1 };
  }
  const i = Math.floor(o.phase * 4) % 4;
  const frame = (o.away ? WALK_AWAY : WALK_RIGHT)[i];
  const mirror = o.away ? awayMirror(role, frame) !== o.flip : o.flip;
  // Each step: the body rises over the planted foot and comes down on the next: |sin| peaks once a step (two a cycle),
  // up to 1.8 px. A tiny side-to-side stride lean (±0.03 rad) rides with it. The shadow stays on the deck.
  const walkPhase = 2 * Math.PI * o.phase, k = Math.max(0.6, Math.min(1, o.k));
  const bob = 1.8 * Math.abs(Math.sin(walkPhase)) * k;
  const c = Math.cos(2 * walkPhase);
  const sy = 1 - 0.02 * c * k, sx = 1 + 0.015 * c * k;
  const lean = (0.03 * 180 / Math.PI) * Math.sin(walkPhase) * k * (o.flip ? -1 : 1);
  return { frame, mirror, bob, lean, sx, sy };
}

export class DomeLife {
  /** Crew layer (no stacking context of its own, so each walker sorts with the buildings by depth). */
  readonly crewLayer: HTMLDivElement;
  /** Sea layer, clipped to the dome glass and drawn under the light rays. */
  readonly seaLayer: HTMLDivElement;
  private graph: DeckGraph | null = null;
  private plots: LifePlot[] = [];
  private key = '';
  private stops: number[] = [];
  /** Each doorstep's building and its door, for walking inside. */
  private doorOf = new Map<number, { x: number; y: number }>();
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
  update(plots: LifePlot[], mix: CrewRole[] | null = null) {
    const key = `${plots.map((p) => `${p.id}:${p.built ? p.b : ''}`).join('|')}#${mix?.join(',') ?? ''}`;
    if (key === this.key) return;
    this.key = key;
    this.graph = new DeckGraph(plots); this.plots = plots;
    const built = plots.filter((p) => p.built && p.b);
    // each building's two doorsteps, beside the front corners of its base
    this.stops = built.flatMap((p) => doorsteps(p).map(([x, y]) => this.graph!.nearest(x, y))).filter((i) => i >= 0);
    // The door: the middle of the base's front edge, a step in from the doorsteps.
    this.doorOf = new Map();
    for (const p of built) for (const [x, y] of doorsteps(p)) { const i = this.graph.nearest(x, y); if (i >= 0) this.doorOf.set(i, { x: p.x + (x - p.x) * 0.35, y: p.y + p.w * 0.1 }); }
    const want = mix ? mix.length : Math.min(10, 2 + Math.floor(built.length / 3));
    const homes = built.filter((p) => p.id !== 'p_magmacore').sort(() => Math.random() - 0.5);
    // A changed crew mix: walkers whose role is no longer wanted go inside (are replaced).
    if (mix) { const left = [...mix]; this.walkers = this.walkers.filter((w) => { const i = left.indexOf(w.role); if (i >= 0) { left.splice(i, 1); return true; } w.el.remove(); w.sh.remove(); return false; }); }
    while (this.walkers.length > want) { const w = this.walkers.pop()!; w.el.remove(); w.sh.remove(); }
    this.walkers.forEach((w) => { w.path = []; w.door = undefined; w.alpha = 1; w.wait = rnd(0, 1.5); const s = this.graph!.pts[this.graph!.nearest(w.x, w.y)]; if (s) { w.x = s[0]; w.y = s[1]; } });
    for (let i = this.walkers.length; i < want && homes.length; i++) {
      // With a crew, the role comes first and the walker lives at a building of that role.
      const need = mix ? (() => { const left = [...mix]; for (const w of this.walkers) { const k = left.indexOf(w.role); if (k >= 0) left.splice(k, 1); } return left[0]; })() : undefined;
      const home = (need && homes.find((p) => ROLE_OF[p.b!] === need)) || homes[i % homes.length];
      const role = need ?? ROLE_OF[home.b!] ?? 'worker';
      const d = doorsteps(home)[i % 2];
      const at = this.graph.nearest(d[0], d[1]);
      if (at < 0) continue;
      const el = document.createElement('i');
      el.className = 'pd-crew';
      const cw = CREW_CELL[role] * CREW_H / 128;
      el.style.cssText = `width:${cw.toFixed(1)}px;height:${CREW_H}px;background-image:url("${sprite(`dome/painted/life/crew-${role}.webp`)}")`;
      const sh = document.createElement('i'); sh.className = 'pd-crew-sh';
      this.crewLayer.append(sh, el);
      const [x, y] = this.graph.pts[at];
      this.walkers.push({ el, sh, role, home: at, x, y, path: [], wait: rnd(0.3, 3), t: Math.random() * 2, v: 0, dir: 0, dest: at, flip: Math.random() < 0.5, away: false, phase: Math.random(), vx: 0, alpha: 1, stuck: 0, lx: x, ly: y, blocked: 0, z: 0 });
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
      if (dt >= 1 / 61) { this.last = now; this.step(dt); this.draw(false); }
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
    if (g) for (const w of this.walkers) this.walk(w, g, dt);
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

  /**
   * One walker's frame: pick a trip, steer along it (turning smoothly, speeding up and slowing down), keep a little
   * apart from the others, and never step off the walkable deck.
   */
  private walk(w: Walker, g: DeckGraph, dt: number) {
    w.t += dt;
    if (w.door) { this.doorway(w, dt); return; }
    if (w.wait > 0) { w.wait -= dt; w.v = 0; w.vx = 0; return; }
    if (!w.path.length) {
      // next trip: mostly to another building's doorstep, sometimes back home
      // the nearest of three doorsteps picked at random: short errands, so there are pauses rather than endless pacing
      const pick = () => this.stops[Math.floor(Math.random() * this.stops.length)] ?? w.home;
      const near = [pick(), pick(), pick()].sort((p, q) => { const [px, py] = g.pts[p], [qx, qy] = g.pts[q]; return Math.hypot(px - w.x, py - w.y) - Math.hypot(qx - w.x, qy - w.y); });
      w.dest = Math.random() < 0.25 ? w.home : near[g.pts[near[0]] && Math.hypot(g.pts[near[0]][0] - w.x, g.pts[near[0]][1] - w.y) < 40 ? 1 : 0];
      if (!this.plan(w, g)) { w.wait = rnd(2, 4); return; }
    }
    const [tx, ty] = w.path[0];
    // ground space: a step up the screen is foreshortened
    const gx = tx - w.x, gy = (ty - w.y) / DEPTH, dist = Math.hypot(gx, gy);
    const last = w.path.length === 1;
    if (dist < (last ? 1.5 : 5)) {
      w.path.shift();
      if (!w.path.length) {
        // arrived at a building: usually walk on in through its door (fading only at the doorway), else stand a while
        const door = this.doorOf.get(w.dest);
        if (door && Math.random() < 0.7) { const d = Math.hypot(door.x - w.x, (door.y - w.y) / DEPTH); w.door = { stage: 'in', t: 0, dur: Math.max(0.35, d / (WALK * 0.8)), ax: w.x, ay: w.y, bx: door.x, by: door.y }; return; }
        w.wait = rnd(2, 4); w.v = 0; return;
      }
      if (Math.random() < 0.15) { w.wait = rnd(2, 4); w.v = 0; return; } // and now and then on the way
      return;
    }
    // Wanted heading: toward the next point, nudged away from anyone too close (and to the right, to pass head-on).
    let hx = gx / dist, hy = gy / dist;
    for (const o of this.walkers) {
      if (o === w) continue;
      const ox = w.x - o.x, oy = (w.y - o.y) / DEPTH, od = Math.hypot(ox, oy);
      if (od > PERSONAL || od < 0.01) continue;
      const push = (1 - od / PERSONAL) * 1.4;
      const rx = -hy, ry = hx; // to the walker's right
      hx += (ox / od) * push + rx * push * 0.5; hy += (oy / od) * push + ry * push * 0.5;
    }
    const want = Math.atan2(hy, hx);
    // turn toward it at most ~4 radians a second (a quick but visible turn)
    let turn = want - w.dir; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    const maxTurn = 4 * dt;
    w.dir += Math.max(-maxTurn, Math.min(maxTurn, turn));
    if (w.v < 1) w.dir = want; // from standing, set off the way it is going
    // ease in from standing, ease out at the end of the trip, slow on sharp turns
    const target = Math.min(WALK, last ? dist * 1.8 + 4 : WALK) * (Math.abs(turn) > 1.2 ? 0.55 : 1);
    w.v += Math.max(-180 * dt, Math.min(150 * dt, target - w.v));
    const go = Math.min(w.v * dt, dist);
    let nx = w.x + Math.cos(w.dir) * go, ny = w.y + Math.sin(w.dir) * go * DEPTH;
    // A step off the walkable deck is not taken: try headings either side of the way to the next point (a sidestep),
    // and if every one is blocked, stop and find the way again. A walker boxed in for several frames running slips
    // back toward the next point (only ever across the keep-clear margin, never onto a base).
    if (!walkable(nx, ny, this.plots)) {
      const base = Math.atan2(gy, gx);
      let ok = false;
      for (const off of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
        const a = base + off, cx = w.x + Math.cos(a) * go, cy = w.y + Math.sin(a) * go * DEPTH;
        if (walkable(cx, cy, this.plots)) { nx = cx; ny = cy; w.dir = a; ok = true; break; }
      }
      if (!ok) {
        w.blocked++;
        if (w.blocked < 4) { w.v = 0; if (!this.plan(w, g)) { w.path = []; w.wait = rnd(0.5, 1.5); } return; }
        nx = w.x + (gx / dist) * go; ny = w.y + (gy / dist) * go * DEPTH; w.dir = base;
      }
    }
    w.blocked = 0;
    const dx = nx - w.x, dy = ny - w.y, my = dy / DEPTH;
    w.x = nx; w.y = ny;
    // legs follow the ground covered, but never cycle slower than MIN_WALK_FPS while moving: no frozen glide
    w.phase = (w.phase + Math.max(Math.hypot(dx, dy) / CYCLE, dt * MIN_WALK_FPS / 4)) % 1;
    // Facing follows where it actually moves on screen: left mirrors the sheet (it faces right), right does not;
    // up the screen shows its back. The sideways speed is smoothed over a few frames so a sidestep never flickers it.
    w.vx = w.vx * 0.55 + (dx / Math.max(dt * 30, 0.01)) * 0.45;
    w.flip = faceLeft(w.flip, w.vx);
    const sp = Math.hypot(dx, my);
    if (sp > 0.05) {
      const uy = my / sp;
      if (uy < -0.25) w.away = true; else if (uy > -0.1) w.away = false;
    }
    // Not getting anywhere (squeezed by others): find the way again.
    w.stuck += dt;
    if (w.stuck > 2.5) {
      if (Math.hypot(w.x - w.lx, w.y - w.ly) < 6) this.plan(w, g);
      w.stuck = 0; w.lx = w.x; w.ly = w.y;
    }
  }
  /** The doorway trip: walk the last step into the door (fading out right at it), stay inside, then walk back out. */
  private doorway(w: Walker, dt: number) {
    const d = w.door!;
    d.t += dt;
    if (d.stage === 'inside') {
      if (d.t < d.dur) return;
      w.door = { stage: 'out', t: 0, dur: d.dur === 0 ? 0.4 : Math.max(0.35, Math.hypot(d.ax - d.bx, (d.ay - d.by) / DEPTH) / (WALK * 0.8)), ax: d.bx, ay: d.by, bx: d.ax, by: d.ay };
      return;
    }
    const k = Math.min(1, d.t / d.dur);
    const px = w.x, py = w.y;
    w.x = d.ax + (d.bx - d.ax) * k; w.y = d.ay + (d.by - d.ay) * k;
    const dx = w.x - px, dy = w.y - py;
    w.v = WALK * 0.8;
    w.phase = (w.phase + Math.max(Math.hypot(dx, dy) / CYCLE, dt * MIN_WALK_FPS / 4)) % 1;
    if (Math.abs(dx) > 0.01) w.flip = dx < 0;
    w.away = dy < -0.02;
    // fade only over the last stretch into the door (and the first stretch back out of it)
    w.alpha = d.stage === 'in' ? Math.max(0, Math.min(1, (1 - k) / 0.4)) : Math.max(0, Math.min(1, k / 0.4));
    if (k < 1) return;
    if (d.stage === 'in') { w.alpha = 0; w.door = { ...d, stage: 'inside', t: 0, dur: rnd(2, 5) }; return; }
    w.door = undefined; w.alpha = 1; w.path = []; w.v = 0; w.wait = rnd(0.2, 0.8);
  }
  /**
   * The way from where the walker stands to its destination. It starts at the nearest walk-grid point, unless the
   * walker can head straight for the one after it.
   */
  private plan(w: Walker, g: DeckGraph): boolean {
    const path = g.path(g.nearestClear(w.x, w.y), w.dest);
    if (!path.length) { w.path = []; return false; }
    if (path.length > 1 && g.clear([w.x, w.y], path[1])) path.shift();
    w.path = path; w.stuck = 0; w.lx = w.x; w.ly = w.y;
    return true;
  }

  private draw(all: boolean) {
    for (const w of this.walkers) {
      const walking = (w.door ? w.door.stage !== 'inside' : w.wait <= 0 && w.path.length > 0 && w.v > 0.5);
      const pose = walkPose(w.role, { phase: w.phase, k: w.v / WALK, flip: w.flip, away: w.away, walking, t: w.t });
      const cw = CREW_CELL[w.role] * CREW_H / 128;
      // drawn from the feet: the body bobs, leans and squashes about them; its shadow stays on the deck
      w.el.style.transform = `translate3d(${(w.x - cw / 2).toFixed(1)}px,${(w.y - CREW_H - pose.bob).toFixed(1)}px,0) rotate(${pose.lean.toFixed(2)}deg) scale(${((pose.mirror ? -1 : 1) * pose.sx).toFixed(3)},${pose.sy.toFixed(3)})`;
      w.sh.style.transform = `translate3d(${(w.x - 9).toFixed(1)}px,${(w.y - 3).toFixed(1)}px,0)`;
      const op = w.alpha.toFixed(2);
      if (all || w.el.style.opacity !== op) { w.el.style.opacity = op; w.sh.style.opacity = op; }
      if (all || pose.frame !== +(w.el.dataset.f ?? -1)) { w.el.dataset.f = String(pose.frame); w.el.style.backgroundPositionX = `${pose.frame * 12.5}%`; }
      // sorted with the buildings by the feet: behind a building when above its base, in front when below
      const z = Math.round(w.y);
      if (all || z !== w.z) { w.z = z; w.el.style.zIndex = String(z); w.sh.style.zIndex = String(z); }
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
