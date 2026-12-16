import type { BuildingId } from '../data/buildings';
import FOOT from './paintedfoot.json';
import { DECK_EDGE, DOME_ART, LAMP_POSTS } from './domeart';

/**
 * Where the dome's residents can walk, and how they find their way (src/ui/residents.ts walks them).
 *
 * Everything is in the painting's pixels (domeart.ts), on the floor seen at an angle: a step up or down the screen
 * covers 1/SLANT times more floor than the same step across, so every distance here is measured on the floor
 * ("ground" distance: dy / SLANT).
 *
 *   walkable   inside the railing (DECK_EDGE), clear of the lantern posts, and clear of every building's base: the
 *              base is measured from the building's own painting (paintedfoot.json, tools/painted-footprints.py) for
 *              the stage that stands there, so an upgrade with a bigger base moves the keep-clear line with it
 *   lanes      the glowing lines in the floor run between neighbouring pads; walking along them is cheaper than
 *              crossing open floor, so residents keep to them unless a short cut across saves a lot
 *   NavGrid    a grid of walkable points every STEP px; A* finds the cheapest way; the result is straightened
 *              wherever a straight walk is clear and costs no more than the way it replaces
 *   doors      every building's entrance, the middle of the front of its base, and the two places to approach it from
 *              (a little to either side, so going in and coming out are both diagonal walks)
 */

/** A plot as the residents see it: where its pad is, how wide its picture, what stands there (and which painting). */
export interface NavPlot { id: string; x: number; y: number; w: number; b: BuildingId | null; built: boolean; art?: string }

/** The floor's foreshortening: on-screen depth of a step over its length on the floor. */
export const SLANT = DOME_ART.slant;
/** Grid spacing (painting px). */
export const STEP = 10;
/** Resolution of the quick walkability map (painting px). */
const FINE = 3;
/** How far residents keep from a building's base: across, in front and behind (painting px). */
const BUF_X = 7, BUF_FRONT = 4, BUF_BACK = 4;
/** A resident's own space on the floor (ground px): nobody walks closer to another than this. */
export const BODY = 7;

/** Distance on the floor between two painting points. */
export const ground = (ax: number, ay: number, bx: number, by: number) => Math.hypot(bx - ax, (by - ay) / SLANT);

function insideDeck(x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = DECK_EDGE.length - 1; i < DECK_EDGE.length; j = i++) {
    const [xi, yi] = DECK_EDGE[i], [xj, yj] = DECK_EDGE[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** How far a building's base reaches in front of (and behind) its pad's middle, for the slices under x. */
function baseDepth(p: NavPlot, x0: number, x1: number): number {
  const prof = p.built && p.art ? (FOOT as Record<string, number[]>)[p.art] : undefined;
  if (!prof) {
    // an empty pad (or a picture without a measured base): its oval
    const dx = Math.max(0, Math.min(Math.abs(x0 - p.x), Math.abs(x1 - p.x)) * (x0 <= p.x && x1 >= p.x ? 0 : 1));
    const k = 1 - (dx / (p.w * 0.47)) ** 2;
    return k > 0 ? p.w * 0.27 * Math.sqrt(k) : 0;
  }
  const left = p.x - p.w / 2, n = prof.length;
  const i0 = Math.max(0, Math.floor(((x0 - left) / p.w) * n)), i1 = Math.min(n - 1, Math.floor(((x1 - left) / p.w) * n));
  let d = 0;
  for (let i = i0; i <= i1; i++) d = Math.max(d, prof[i]);
  return d * p.w;
}

/** Whether a point is on a building's base or within the keep-clear margin round it. */
export function onBase(x: number, y: number, p: NavPlot): boolean {
  if (x < p.x - p.w / 2 - BUF_X || x > p.x + p.w / 2 + BUF_X) return false;
  const d = baseDepth(p, x - BUF_X, x + BUF_X);
  if (d <= 0) return false;
  return y < p.y + d + BUF_FRONT && y > p.y - d - BUF_BACK;
}

/** On the floor, off every base and lantern post. */
export function walkable(x: number, y: number, plots: readonly NavPlot[]): boolean {
  if (!insideDeck(x, y)) return false;
  for (const [lx, ly] of LAMP_POSTS) if (ground(x, y, lx, ly) < 12) return false;
  for (const p of plots) if (onBase(x, y, p)) return false;
  return true;
}

/** A building's entrance (the middle of the front of its base) and where to approach it from, left and right. */
export function door(p: NavPlot): { at: [number, number]; from: [number, number][] } {
  const d = baseDepth(p, p.x - 4, p.x + 4);
  const at: [number, number] = [p.x, p.y + d];
  return { at, from: [[p.x - 12, at[1] + BUF_FRONT + 9], [p.x + 12, at[1] + BUF_FRONT + 9]] };
}

/**
 * Where to stand to look a building over or work on it: in front of its base, out toward the corners (the middle of
 * the front is the entrance, with the building's nameplate hanging over it, which would hide anyone standing there).
 */
export function inspectSpots(p: NavPlot): [number, number][] {
  const out: [number, number][] = [];
  for (const f of [-0.4, -0.32, 0.32, 0.4]) {
    const x = p.x + f * p.w, d = baseDepth(p, x - BUF_X, x + BUF_X);
    out.push([x, p.y + d + BUF_FRONT + 6]);
  }
  return out;
}

/** The floor lines between neighbouring pads (the painting's glowing paths run between them). */
export function lanes(plots: readonly NavPlot[]): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (let i = 0; i < plots.length; i++) for (let j = i + 1; j < plots.length; j++) {
    const a = plots[i], b = plots[j];
    const reach = (a.w + b.w) * 1.05;
    if (ground(a.x, a.y, b.x, b.y) > reach) continue;
    // not through a third pad
    let through = false;
    for (const c of plots) {
      if (c === a || c === b) continue;
      const t = Math.max(0, Math.min(1, ((c.x - a.x) * (b.x - a.x) + (c.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2)));
      if (ground(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, c.x, c.y) < c.w * 0.45) { through = true; break; }
    }
    if (!through) out.push([a.x, a.y, b.x, b.y]);
  }
  return out;
}

const segDist = (x: number, y: number, [ax, ay, bx, by]: [number, number, number, number]) => {
  const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(x - (ax + vx * t), y - (ay + vy * t));
};

/** Walking cost of open floor relative to a lane; and the extra for passing right beside a base. */
const OFF_LANE = 1.7, HUG = 0.5;

export class NavGrid {
  readonly cols: number; readonly rows: number;
  /** cost of standing on each grid point (0 = not walkable) */
  readonly cost: Float32Array;
  readonly x0: number; readonly y0: number;
  /** walkable floor at FINE px resolution, for quick checks along a line and of each step taken */
  private free: Uint8Array; private fc: number; private fr: number;
  constructor(readonly plots: readonly NavPlot[]) {
    const xs = DECK_EDGE.map((p) => p[0]), ys = DECK_EDGE.map((p) => p[1]);
    this.x0 = Math.floor(Math.min(...xs) / STEP) * STEP; this.y0 = Math.floor(Math.min(...ys) / STEP) * STEP;
    this.cols = Math.ceil((Math.max(...xs) - this.x0) / STEP) + 1; this.rows = Math.ceil((Math.max(...ys) - this.y0) / STEP) + 1;
    this.cost = new Float32Array(this.cols * this.rows);
    this.fc = Math.ceil((this.cols * STEP) / FINE) + 1; this.fr = Math.ceil((this.rows * STEP) / FINE) + 1;
    this.free = new Uint8Array(this.fc * this.fr);
    for (let r = 0; r < this.fr; r++) for (let c = 0; c < this.fc; c++) if (walkable(this.x0 + c * FINE, this.y0 + r * FINE, plots)) this.free[r * this.fc + c] = 1;
    const ln = lanes(plots);
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const x = this.x0 + c * STEP, y = this.y0 + r * STEP;
      if (!this.ok(x, y)) continue;
      const onLane = ln.some((s) => segDist(x, y, s) < 8);
      this.cost[r * this.cols + c] = onLane ? 1 : OFF_LANE;
    }
    // a little dearer right beside a base or the railing, so residents do not brush every wall
    const base = this.cost.slice();
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const i = r * this.cols + c; if (!base[i]) continue;
      let edge = false;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const cc = c + dc, rr = r + dr; if (cc < 0 || rr < 0 || cc >= this.cols || rr >= this.rows || !base[rr * this.cols + cc]) edge = true; }
      if (edge) this.cost[i] += HUG;
    }
  }
  /** Whether a painting point is walkable floor (all four surrounding fine points are). */
  ok(x: number, y: number): boolean {
    const fx = (x - this.x0) / FINE, fy = (y - this.y0) / FINE, c = Math.floor(fx), r = Math.floor(fy);
    if (c < 0 || r < 0 || c + 1 >= this.fc || r + 1 >= this.fr) return false;
    const f = this.free, w = this.fc;
    return !!(f[r * w + c] && f[r * w + c + 1] && f[(r + 1) * w + c] && f[(r + 1) * w + c + 1]);
  }
  pt(i: number): [number, number] { return [this.x0 + (i % this.cols) * STEP, this.y0 + Math.floor(i / this.cols) * STEP]; }
  /** The walkable grid point nearest a painting point (-1 when the floor has none). */
  nearest(x: number, y: number): number {
    const c0 = Math.round((x - this.x0) / STEP), r0 = Math.round((y - this.y0) / STEP);
    let best = -1, bd = Infinity;
    for (let rad = 0; rad < 40 && best < 0; rad++) {
      for (let r = r0 - rad; r <= r0 + rad; r++) for (let c = c0 - rad; c <= c0 + rad; c++) {
        if (Math.max(Math.abs(r - r0), Math.abs(c - c0)) !== rad || r < 0 || c < 0 || r >= this.rows || c >= this.cols) continue;
        const i = r * this.cols + c; if (!this.cost[i]) continue;
        const [px, py] = this.pt(i), d = ground(x, y, px, py);
        if (d < bd) { bd = d; best = i; }
      }
    }
    return best;
  }
  /** Whether a straight walk between two points stays on walkable floor. */
  clear(a: readonly [number, number], b: readonly [number, number]): boolean {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3);
    for (let i = 1; i < n; i++) { const t = i / n; if (!this.ok(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) return false; }
    return true;
  }
  private lineCost(a: readonly [number, number], b: readonly [number, number]): number {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP));
    let s = 0;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; const j = this.nearest(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); s += j >= 0 ? this.cost[j] : 9; }
    return (s / n) * ground(a[0], a[1], b[0], b[1]);
  }
  /**
   * The cheapest walk between two painting points (A*), as a list of points from the first to the second, the
   * corners straightened where a straight walk is clear and no dearer. `avoid`: points to keep away from (someone
   * standing in the way). Empty when there is no way.
   */
  path(from: readonly [number, number], to: readonly [number, number], avoid: readonly [number, number][] = []): [number, number][] {
    const s = this.nearest(from[0], from[1]), g = this.nearest(to[0], to[1]);
    if (s < 0 || g < 0) return [];
    const N = this.cols * this.rows, cols = this.cols;
    const gs = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    const [gx, gy] = this.pt(g);
    const h = (i: number) => { const [x, y] = this.pt(i); return ground(x, y, gx, gy); };
    const blocked = (i: number) => { if (!avoid.length) return false; const [x, y] = this.pt(i); return avoid.some(([ax, ay]) => ground(x, y, ax, ay) < BODY * 2.2); };
    // binary heap of [f, i]
    const heap: number[][] = [];
    const push = (f: number, i: number) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    gs[s] = 0; push(h(s), s);
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    while (heap.length) {
      const [, i] = pop();
      if (done[i]) continue; done[i] = 1;
      if (i === g) break;
      const c = i % cols, r = (i - c) / cols, [x, y] = this.pt(i);
      for (const [dc, dr] of nb) {
        const cc = c + dc, rr = r + dr; if (cc < 0 || rr < 0 || cc >= cols || rr >= this.rows) continue;
        const j = rr * cols + cc; if (!this.cost[j] || done[j]) continue;
        // no cutting a corner past a blocked point
        if (dc && dr && (!this.cost[r * cols + cc] || !this.cost[rr * cols + c])) continue;
        if (j !== g && blocked(j)) continue;
        const [jx, jy] = this.pt(j);
        const ng = gs[i] + ground(x, y, jx, jy) * (this.cost[i] + this.cost[j]) / 2;
        if (ng < gs[j]) { gs[j] = ng; prev[j] = i; push(ng + h(j), j); }
      }
    }
    if (prev[g] < 0 && g !== s) return [];
    const raw: [number, number][] = [];
    for (let i = g; i >= 0; i = prev[i]) { raw.push(this.pt(i)); if (i === s) break; }
    raw.reverse();
    raw[0] = [from[0], from[1]]; raw.push([to[0], to[1]]);
    // straighten: from each kept point, the farthest point ahead it can walk to straight, no dearer than the grid way
    const acc = [0];
    for (let k = 0; k < raw.length - 1; k++) { const a = this.nearest(raw[k][0], raw[k][1]), b = this.nearest(raw[k + 1][0], raw[k + 1][1]); acc.push(acc[k] + ground(raw[k][0], raw[k][1], raw[k + 1][0], raw[k + 1][1]) * ((a >= 0 ? this.cost[a] : 2) + (b >= 0 ? this.cost[b] : 2)) / 2); }
    const out: [number, number][] = [raw[0]];
    for (let i = 0; i < raw.length - 1;) {
      let j = raw.length - 1;
      for (; j > i + 1; j--) if (this.clear(raw[i], raw[j]) && this.lineCost(raw[i], raw[j]) <= (acc[j] - acc[i]) * 1.02) break;
      out.push(raw[j]); i = j;
    }
    return out;
  }
}
