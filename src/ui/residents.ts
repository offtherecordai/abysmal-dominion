import type { BuildingId } from '../data/buildings';
import { sprite } from './html';
import CREW_FILES from './crewfiles.json';
import { DOME_ART } from './domeart';
import { BODY, NavGrid, SLANT, door, ground, inspectSpots, type NavPlot } from './crewnav';

/**
 * The dome's residents: who they are, what they do, how they walk (src/ui/crewnav.ts finds their way).
 *
 * Every resident has a job and goes about it, one task after another:
 *   haul      (workers)    pick up at a farm, crusher, extractor or smeltery, carry it into the Vault, Exchanger or Mess
 *   service   (engineers)  stand in front of a machine looking it over, then often go in to fix it
 *   study     (scientists) the same at the Archive, Hall, Temple, Beacon or the Magma Core
 *   post      (guards)     stand watch at a post facing the hall, then walk to the next post
 *   rounds    (medics, divers) into their own building and out, then on to another
 *   break     (everyone, now and then) stand at the railing looking out through the glass at the sea
 *   chat      two residents who meet stop and face each other for a few seconds
 * Going in: a resident walks up to the building's entrance and fades out only in the doorway; coming out is the same
 * the other way. One resident at a time uses a doorway; the next waits its turn or does something else.
 *
 * Walking: a steady walking pace that eases in and out, the legs moved on by the distance covered on the floor (one
 * frame of the eight every CYCLE/8 floor px, the painted stride), so the feet stay put while the body passes over them:
 * no skating, no legs pedalling on the spot. The heading turns at a natural rate and the picture follows it in eight
 * directions (five painted, three mirrored). Standing, residents breathe (a slow four-frame loop); at a building of
 * their trade they work on it (an eight-frame loop: wrench, scanner, tablet, gauges, a look round, the case set down
 * and lifted). Nothing bounces, leans, squashes or rotates: the pictures are drawn as painted, standing on their feet.
 *
 * Crowds: residents keep BODY floor px apart. They steer round anyone in their way (to the right, so two meeting
 * head-on both step aside), never pass through each other, and someone standing in a narrow way is walked round
 * (the way is found again with that spot closed).
 *
 * Depth: drawn from the feet, at the feet's depth: behind a building when behind its base, in front when in front.
 * Each has a soft shadow on the floor under its feet. All movement is by time, not by frames, so a slow phone shows
 * the same walk at a lower frame rate.
 */

export type CrewRole = 'engineer' | 'medic' | 'diver' | 'guard' | 'scientist' | 'worker';

/** A resident's picture height on the painting (the sheet cell; the figure is 0.9 of it): a third of a building. */
export const CREW_H = 36;
/**
 * The sprite sheets (tools/resident-sheets.py): cells 96 x 128, soles on the cell's bottom, body centred; 8 columns:
 *   rows 0-4 walk S, SE, E, NE, N (8 frames, two steps); rows 5-7 standing, two directions to a row (S | SE, E | NE,
 *   N), 4 frames each; row 8 working, facing NE (8 frames). SW, W and NW are SE, E and NE mirrored.
 */
const SHEET_W = 96, SHEET_H = 128, COLS = 8, ROWS = 9;
const CW = (SHEET_W * CREW_H) / SHEET_H;
/** Walking pace on the floor (painting px a second): an easy walk for a person CREW_H tall. */
export const WALK = 30;
/**
 * Floor covered by one walk cycle (two steps, eight frames): the painted stride. At heel strike the soles are 90 of
 * the art's 256 px apart (all six residents, side view), so each step covers that, at the size the picture is shown.
 */
export const CYCLE = 2 * (90 / 256) * CREW_H;
/** Seconds a frame is shown while standing (a slow breathing loop) and while working. */
export const IDLE_FRAME = 0.5, WORK_FRAME = 0.16;
const ACCEL = 90;
/** Turning rate on the floor (radians a second). */
const TURN = 5;

/**
 * Directions, as eighths of a turn on the floor (+y toward the camera): 0 E, 1 SE, 2 S, 3 SW, 4 W, 5 NW, 6 N, 7 NE.
 * Each is a painted view (rows S 0, SE 1, E 2, NE 3, N 4), the left-hand ones mirrored.
 */
const VIEW = [2, 1, 0, 1, 2, 3, 4, 3];
const FLIP = [false, false, false, true, true, true, false, false];
export const E = 0, SE = 1, S = 2, SW = 3, W = 4, NW = 5, N = 6, NE = 7;
/** What the picture shows: walking, standing, or at work (working faces a building: NE, or NW mirrored). */
export type Act = 'walk' | 'idle' | 'work';

/**
 * The picture for a pose: the sheet cell and whether it is mirrored. `phase` is the walk cycle (0-1, from the floor
 * covered), `clock` seconds standing or working, `oct` the direction faced.
 */
export function pose(o: { act: Act; phase: number; clock: number; oct: number }): { col: number; row: number; mirror: boolean } {
  const v = VIEW[o.oct], mirror = FLIP[o.oct];
  if (o.act === 'walk') return { col: Math.floor(((o.phase % 1) + 1) % 1 * 8) % 8, row: v, mirror };
  if (o.act === 'work') return { col: Math.floor(o.clock / WORK_FRAME) % 8, row: 8, mirror: o.oct >= SW && o.oct <= NW };
  return { col: (v % 2) * 4 + Math.floor(o.clock / IDLE_FRAME) % 4, row: 5 + (v >> 1), mirror };
}
/** The walk cycle after covering `d` floor px: one frame every CYCLE/8. */
export const advance = (phase: number, d: number) => (phase + d / CYCLE) % 1;
/** The nearest of the eight directions to a heading (radians on the floor; 0 = right, +y = toward the camera). */
export const octOf = (dir: number) => ((Math.round(dir / (Math.PI / 4)) % 8) + 8) % 8;
/** The direction from one floor point to another. */
export const toward = (x: number, y: number, tx: number, ty: number) => octOf(Math.atan2((ty - y) / SLANT, tx - x));
/**
 * The direction shown for a heading, with a little hysteresis so a heading near the line between two directions does
 * not flicker between them: the picture changes only once the heading is clearly nearer the next one.
 */
export function facing(dir: number, was: number): number {
  const d = (((dir / (Math.PI / 4) - was) % 8) + 12) % 8 - 4;
  return Math.abs(d) < 0.7 ? was : octOf(dir);
}
/** Facing a building to work on it: up and to the right (NE) or left (NW); not possible from beside or behind. */
function workFace(x: number, y: number, tx: number, ty: number): number | undefined {
  const o = toward(x, y, tx, ty);
  if (o === N) return tx >= x ? NE : NW;
  return o === NE || o === NW ? o : undefined;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(a: readonly T[]): T | undefined => a[Math.floor(Math.random() * a.length)];
/** A random choice favouring the near ones: a job across the dome is picked now and then, the next one over usually. */
function near<T extends { x: number; y: number }>(a: readonly T[], x: number, y: number): T | undefined {
  if (!a.length) return undefined;
  const w = a.map((p) => 1 / (1 + ground(x, y, p.x, p.y) / 160) ** 2), sum = w.reduce((s, v) => s + v, 0);
  let r = Math.random() * sum;
  for (let i = 0; i < a.length; i++) { r -= w[i]; if (r <= 0) return a[i]; }
  return a[a.length - 1];
}

/** One thing a resident does next. */
type Step =
  | { k: 'go'; to: [number, number] }
  | { k: 'stand'; t: number; face?: number; work?: boolean; watch?: boolean }
  | { k: 'enter'; plot: string; stay: number };

interface Resident {
  el: HTMLElement; sh: HTMLElement; role: CrewRole;
  x: number; y: number; dir: number; v: number; phase: number;
  /** the direction faced (see VIEW), what the picture shows when not walking, and seconds into it */
  oct: number; act: 'idle' | 'work'; clock: number;
  /** a guard on watch turns to look along the way now and then */
  watch: boolean; watchT: number;
  steps: Step[];
  path: [number, number][]; seg: number;
  /** what it is doing now: walking a path, standing, in a doorway (fading), inside */
  mode: 'walk' | 'stand' | 'door' | 'inside';
  t: number;
  door?: { plot: string; ax: number; ay: number; bx: number; by: number; out: boolean; stay: number };
  alpha: number;
  /** a planned stop (for spacing out the standing spots) */
  spot?: [number, number];
  chatCool: number; stuckT: number; lx: number; ly: number; replans: number;
  z: number; frame: number; drawn: string;
}

const JOBS: Record<CrewRole, { work: BuildingId[]; into: BuildingId[] }> = {
  worker: { work: ['kelpfarm', 'quarry', 'ventrig', 'smeltery'], into: ['vault', 'exchanger', 'messhall'] },
  engineer: { work: ['magmacore', 'exchanger', 'mirror', 'quarters', 'smeltery', 'ventrig', 'bulkhead'], into: ['exchanger', 'quarters', 'mirror'] },
  scientist: { work: ['archive', 'hall', 'temple', 'relicbeacon', 'magmacore'], into: ['archive', 'hall', 'temple'] },
  guard: { work: ['barracks', 'bulkhead', 'spearbay', 'hullbay', 'goliathbay', 'magmacore', 'vault'], into: ['barracks', 'hullbay'] },
  medic: { work: ['sickbay', 'dome', 'quarters', 'messhall'], into: ['sickbay', 'dome'] },
  diver: { work: ['subdock', 'diverbay', 'hullbay'], into: ['subdock', 'diverbay'] },
};

export class Crew {
  readonly layer: HTMLDivElement;
  private nav: NavGrid | null = null;
  private plots: NavPlot[] = [];
  private byId = new Map<string, NavPlot>();
  private people: Resident[] = [];
  /** who is in each doorway right now */
  private doorBusy = new Map<string, Resident>();
  private rail: [number, number][] = [];

  constructor(layer: HTMLDivElement) { this.layer = layer; }

  /** A new layout (built, upgraded, demolished): new floor map, and everyone finds their way again. */
  layout(plots: NavPlot[]) {
    this.plots = plots; this.byId = new Map(plots.map((p) => [p.id, p]));
    this.nav = new NavGrid(plots);
    // places by the railing at the back to stand and look out at the sea (on the floor, clear of the lanterns)
    const d = DOME_ART.deck, nav = this.nav;
    this.rail = [];
    for (let a = Math.PI * 1.08; a < Math.PI * 1.92; a += 0.07) {
      const x = d.cx + Math.cos(a) * (d.rx - 34), y = d.cy + Math.sin(a) * (d.ry - 26);
      if (nav.ok(x, y)) this.rail.push([x, y]);
    }
    for (const r of this.people) {
      r.path = []; r.steps = []; r.spot = undefined;
      if (r.mode === 'door' || r.mode === 'inside') { this.release(r); r.mode = 'stand'; r.alpha = 1; }
      if (!nav.ok(r.x, r.y)) { const i = nav.nearest(r.x, r.y); if (i >= 0) [r.x, r.y] = nav.pt(i); }
      r.mode = 'stand'; r.act = 'idle'; r.watch = false; r.t = rnd(0.2, 1);
    }
  }

  /** As many residents as asked, of these roles: keeps those already walking where it can. */
  staff(roles: CrewRole[]) {
    const nav = this.nav; if (!nav) return;
    const left = [...roles];
    this.people = this.people.filter((r) => { const i = left.indexOf(r.role); if (i >= 0) { left.splice(i, 1); return true; } this.release(r); r.el.remove(); r.sh.remove(); return false; });
    for (const role of left) {
      // each starts at a building of its own trade, or anywhere on the floor
      const home = this.plots.filter((p) => p.built && p.b && JOBS[role].work.includes(p.b));
      const p = pick(home) ?? pick(this.plots.filter((q) => q.built));
      const at = p ? pick(door(p).from)! : [DOME_ART.deck.cx, DOME_ART.deck.cy + 60];
      let i = nav.nearest(at[0], at[1]); if (i < 0) continue;
      // not on top of someone already there
      for (let tries = 0; tries < 20 && this.people.some((o) => ground(o.x, o.y, ...nav.pt(i)) < BODY * 2); tries++) {
        const c = nav.nearest(at[0] + rnd(-40, 40), at[1] + rnd(-20, 20)); if (c >= 0) i = c;
      }
      const [x, y] = nav.pt(i);
      const el = document.createElement('i'); el.className = 'pd-crew';
      el.style.cssText = `width:${CW.toFixed(2)}px;height:${CREW_H}px;background-image:url("${sprite((CREW_FILES as Record<CrewRole, string>)[role])}")`;
      const sh = document.createElement('i'); sh.className = 'pd-crew-sh';
      this.layer.append(sh, el);
      this.people.push({ el, sh, role, x, y, dir: Math.PI / 2, v: 0, phase: 0, oct: pick([S, SE, SW])!, act: 'idle', clock: rnd(0, 2), watch: false, watchT: 0, steps: [], path: [], seg: 0, mode: 'stand', t: rnd(0.3, 4), alpha: 1, chatCool: rnd(5, 20), stuckT: 0, lx: x, ly: y, replans: 0, z: -1, frame: -1, drawn: '' });
    }
  }

  get count() { return this.people.length; }

  /** Everyone's next moment (dt seconds). */
  step(dt: number) {
    const nav = this.nav; if (!nav) return;
    for (const r of this.people) {
      r.chatCool -= dt; r.clock += dt;
      switch (r.mode) {
        case 'stand': r.v = 0; r.t -= dt; if (r.watch) this.look(r, dt); if (r.t <= 0) this.next(r); break;
        case 'inside': r.t -= dt; if (r.t <= 0) this.comeOut(r); break;
        case 'door': this.doorway(r, dt); break;
        case 'walk': this.walk(r, dt, nav); break;
      }
    }
    this.meet();
    this.spread(nav);
  }

  /** Nobody ever stands on anyone: two closer than BODY are eased apart (only onto walkable floor). */
  private spread(nav: NavGrid) {
    const vis = this.people.filter((r) => r.mode === 'walk' || r.mode === 'stand');
    for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
      const a = vis[i], b = vis[j], d = ground(a.x, a.y, b.x, b.y);
      if (d >= BODY) continue;
      const ux = d > 0.01 ? (b.x - a.x) / d : 1, uy = d > 0.01 ? (b.y - a.y) / SLANT / d : 0, push = (BODY - d) / 2 + 0.05;
      const na: [number, number] = [a.x - ux * push, a.y - uy * push * SLANT], nb: [number, number] = [b.x + ux * push, b.y + uy * push * SLANT];
      if (nav.ok(...na)) [a.x, a.y] = na;
      if (nav.ok(...nb)) [b.x, b.y] = nb;
    }
  }

  // ---- what to do next ----

  private next(r: Resident): void {
    const s = r.steps.shift();
    if (!s) { r.steps = this.plan(r); if (!r.steps.length) { this.stand(r, rnd(1, 3)); return; } return this.next(r); }
    if (s.k === 'stand') { this.stand(r, s.t, s.face, s.work, s.watch); return; }
    if (s.k === 'go') { if (!this.route(r, s.to)) { r.steps = []; r.spot = undefined; this.stand(r, rnd(0.8, 2)); } return; }
    // enter: wait for the doorway to be free (a little), else give up and do something else
    const p = this.byId.get(s.plot);
    if (!p) return this.next(r);
    const busy = this.doorBusy.get(p.id);
    if (busy && busy !== r) { r.steps.unshift(s); this.stand(r, rnd(1, 2), toward(r.x, r.y, ...door(p).at)); if (Math.random() < 0.4) r.steps = []; return; }
    this.doorBusy.set(p.id, r);
    const d = door(p);
    r.door = { plot: p.id, ax: r.x, ay: r.y, bx: d.at[0], by: d.at[1], out: false, stay: s.stay };
    r.mode = 'door'; r.t = 0;
  }

  /** A task for a resident's trade, as a list of steps. */
  private plan(r: Resident): Step[] {
    const built = (ids: readonly BuildingId[]) => this.plots.filter((p) => p.built && p.b && ids.includes(p.b));
    const job = JOBS[r.role];
    const roll = Math.random();
    // a break at the railing now and then, looking out through the glass
    if (roll < 0.14 && this.rail.length) {
      const d = DOME_ART.deck;
      const at = this.freeSpot(this.rail.filter(([x, y]) => ground(x, y, r.x, r.y) < 420), r);
      if (at) return [{ k: 'go', to: at }, { k: 'stand', t: rnd(8, 15), face: toward(d.cx, d.cy, at[0], at[1]) }];
    }
    const work = built(job.work), into = built(job.into);
    switch (r.role) {
      case 'worker': {
        // pick up a load at the nearest-ish producer (setting the case down and lifting it at the door), carry it in
        // to a store near that
        const a = near(work, r.x, r.y), b = a && near(into, a.x, a.y);
        if (a && b) return [...this.goIn(a, rnd(3, 6), 2 * 8 * WORK_FRAME, r), ...this.goIn(b, rnd(4, 8))];
        break;
      }
      case 'guard': {
        const p = near(work, r.x, r.y); if (!p) break;
        // now and then a closer look at the building; otherwise a post in front of it, watching the hall
        if (Math.random() < 0.3) { const w = this.workAt(r, p, rnd(5, 9)); if (w.length) return w; }
        const spot = this.freeSpot(inspectSpots(p).map(([x, y]) => [x, y + 8] as [number, number]), r);
        if (spot) return [{ k: 'go', to: spot }, { k: 'stand', t: rnd(14, 26), face: S, watch: true }];
        break;
      }
      case 'engineer': case 'scientist': {
        const p = near(work, r.x, r.y); if (!p) break;
        const steps = this.workAt(r, p, rnd(7, 14));
        if (p.b && job.into.includes(p.b) && Math.random() < 0.5) steps.push(...this.goIn(p, rnd(5, 10)));
        if (steps.length) return steps;
        break;
      }
      default: {
        const p = Math.random() < 0.6 ? near(into, r.x, r.y) : near(work, r.x, r.y);
        if (p) {
          if (Math.random() < 0.6) return this.goIn(p, rnd(5, 10));
          const w = this.workAt(r, p, rnd(5, 9)); if (w.length) return w;
        }
      }
    }
    // nothing of its own trade built yet: look in on any building
    const any = near(this.plots.filter((p) => p.built && p.b), r.x, r.y);
    if (any) {
      const at = this.freeSpot(inspectSpots(any), r);
      if (at) return [{ k: 'go', to: at }, { k: 'stand', t: rnd(5, 9), face: toward(at[0], at[1], any.x, any.y) }];
    }
    return [];
  }

  /** Walk up to a building's front and work on it for `t` seconds (the trade's working loop, facing it). */
  private workAt(r: Resident, p: NavPlot, t: number): Step[] {
    const at = this.freeSpot(inspectSpots(p), r);
    if (!at) return [];
    const face = workFace(at[0], at[1], p.x, p.y);
    return [{ k: 'go', to: at }, { k: 'stand', t, face: face ?? toward(at[0], at[1], p.x, p.y), work: face !== undefined }];
  }

  /** Walk up to a building and go in, for a stay of `stay` seconds (after `work` seconds' work at its front first). */
  private goIn(p: NavPlot, stay: number, work = 0, r?: Resident): Step[] {
    const steps: Step[] = [];
    if (work > 0 && r) {
      const at = this.freeSpot(inspectSpots(p), r), face = at && workFace(at[0], at[1], p.x, p.y);
      if (at && face !== undefined) steps.push({ k: 'go', to: at }, { k: 'stand', t: work, face, work: true });
    }
    return [...steps, { k: 'go', to: pick(door(p).from)! }, { k: 'enter', plot: p.id, stay }];
  }

  /** Stand still for `t` seconds: facing `face` (else as it was), working (when facing a building) or not. */
  private stand(r: Resident, t: number, face?: number, work = false, watch = false) {
    r.mode = 'stand'; r.t = t; r.v = 0; r.path = [];
    if (face !== undefined) r.oct = face;
    r.act = work ? 'work' : 'idle'; r.clock = work ? 0 : rnd(0, 4 * IDLE_FRAME);
    r.watch = watch; r.watchT = rnd(3, 6);
  }

  /** A guard on watch turns now and then to look along the way, left or right, and back. */
  private look(r: Resident, dt: number) {
    r.watchT -= dt;
    if (r.watchT > 0) return;
    r.oct = r.oct === S ? pick([SE, SW])! : S;
    r.watchT = r.oct === S ? rnd(4, 8) : rnd(2, 4);
  }

  /** A standing spot nobody else has taken (or is heading for). */
  private freeSpot(spots: [number, number][], me: Resident): [number, number] | undefined {
    const nav = this.nav!;
    const ok = spots.filter(([x, y]) => nav.ok(x, y) && this.people.every((o) => o === me || (!o.spot || ground(x, y, o.spot[0], o.spot[1]) > BODY * 3) && ground(x, y, o.x, o.y) > BODY * 2));
    const at = pick(ok);
    if (at) me.spot = at;
    return at;
  }

  private release(r: Resident) { if (r.door && this.doorBusy.get(r.door.plot) === r) this.doorBusy.delete(r.door.plot); }

  // ---- walking ----

  private route(r: Resident, to: [number, number], avoid: [number, number][] = []): boolean {
    const path = this.nav!.path([r.x, r.y], to, avoid);
    if (path.length < 2) return false;
    r.path = path; r.seg = 1; r.mode = 'walk'; r.stuckT = 0; r.lx = r.x; r.ly = r.y;
    return true;
  }

  private walk(r: Resident, dt: number, nav: NavGrid) {
    // aim a little ahead along the path (so corners are taken as smooth curves)
    const end = r.path[r.path.length - 1];
    let [tx, ty] = r.path[r.seg];
    while (r.seg < r.path.length - 1 && ground(r.x, r.y, tx, ty) < 9) { r.seg++; [tx, ty] = r.path[r.seg]; }
    const left = ground(r.x, r.y, end[0], end[1]);
    if (left < 1.2) { r.x = end[0]; r.y = end[1]; this.stand(r, 0); return; }
    let hx = tx - r.x, hy = (ty - r.y) / SLANT;
    const hd = Math.hypot(hx, hy) || 1; hx /= hd; hy /= hd;
    // others: step aside (to the right) for anyone ahead and close, more for someone standing
    let blocker: Resident | null = null;
    for (const o of this.people) {
      if (o === r || o.mode === 'inside') continue;
      const ox = o.x - r.x, oy = (o.y - r.y) / SLANT, od = Math.hypot(ox, oy);
      if (od > BODY * 4 || od < 0.01) continue;
      const ahead = (ox * hx + oy * hy) / od;
      if (ahead < 0.2) continue;
      const k = (1 - od / (BODY * 4)) * ahead * (o.mode === 'walk' ? 1 : 1.6);
      // to the right of the way it is heading, or past the other's far side if that is closer
      const side = (-hy * ox + hx * oy) > 0 ? -1 : 1;
      const px = -hy * side, py = hx * side;
      hx += px * k * 1.2 - (ox / od) * k * 0.4; hy += py * k * 1.2 - (oy / od) * k * 0.4;
      if (od < BODY * 2.2 && ahead > 0.7 && o.mode !== 'walk') blocker = o;
    }
    const want = Math.atan2(hy, hx);
    let turn = want - r.dir; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (r.v < 1) r.dir = want; else r.dir += Math.max(-TURN * dt, Math.min(TURN * dt, turn));
    // steady pace, easing in from standing and out to a stop; slower round a sharp turn
    const target = Math.min(WALK, Math.sqrt(2 * ACCEL * left)) * (Math.abs(turn) > 1.1 ? 0.6 : 1);
    r.v += Math.max(-ACCEL * 1.4 * dt, Math.min(ACCEL * dt, target - r.v));
    const go = r.v * dt;
    let nx = r.x + Math.cos(r.dir) * go, ny = r.y + Math.sin(r.dir) * go * SLANT;
    // never off the floor: try a little either side of the heading, else stop this frame
    if (!nav.ok(nx, ny)) {
      let ok = false;
      for (const off of [0.35, -0.35, 0.7, -0.7, 1.1, -1.1]) {
        const a = r.dir + off, cx = r.x + Math.cos(a) * go, cy = r.y + Math.sin(a) * go * SLANT;
        if (nav.ok(cx, cy)) { nx = cx; ny = cy; r.dir = a; ok = true; break; }
      }
      if (!ok) { nx = r.x; ny = r.y; r.v = 0; }
    }
    // never through anyone: a step that would come closer than BODY to someone is not taken
    for (const o of this.people) {
      if (o === r || o.mode === 'inside' || o.alpha < 0.5) continue;
      const before = ground(r.x, r.y, o.x, o.y), after = ground(nx, ny, o.x, o.y);
      if (after < BODY && after < before) { nx = r.x; ny = r.y; r.v *= 0.5; break; }
    }
    const moved = ground(r.x, r.y, nx, ny);
    r.x = nx; r.y = ny;
    r.phase = advance(r.phase, moved);
    if (moved > 0.01) r.oct = facing(r.dir, r.oct);
    // someone standing right in the way: find a way round them
    if (blocker && r.replans < 3) { r.replans++; if (!this.route(r, end, [[blocker.x, blocker.y]])) this.stand(r, rnd(0.5, 1.2)); return; }
    // not getting anywhere: find the way again; then give this task up
    r.stuckT += dt;
    if (r.stuckT > 2) {
      if (ground(r.x, r.y, r.lx, r.ly) < 6) {
        r.replans++;
        if (r.replans > 4 || !this.route(r, end)) { r.steps = []; r.spot = undefined; this.stand(r, rnd(1, 2)); r.replans = 0; return; }
      } else r.replans = 0;
      r.stuckT = 0; r.lx = r.x; r.ly = r.y;
    }
  }

  // ---- doorways ----

  private doorway(r: Resident, dt: number) {
    const d = r.door!;
    const len = Math.max(4, ground(d.ax, d.ay, d.bx, d.by));
    // walk the last stretch at an easy pace
    const k = Math.min(1, r.t + (WALK * 0.75 * dt) / len);
    r.t = k;
    const px = r.x, py = r.y;
    r.x = d.ax + (d.bx - d.ax) * k; r.y = d.ay + (d.by - d.ay) * k;
    r.v = WALK * 0.75;
    r.phase = advance(r.phase, ground(px, py, r.x, r.y));
    r.dir = Math.atan2((d.by - d.ay) / SLANT, d.bx - d.ax);
    r.oct = facing(r.dir, r.oct);
    // fade only in the doorway itself: the last (or first) 7 floor px
    r.alpha = Math.max(0, Math.min(1, ((d.out ? k : 1 - k) * len) / 7));
    if (k < 1) return;
    if (!d.out) { r.mode = 'inside'; r.alpha = 0; r.t = d.stay; return; }
    // out: the doorway is free for the next one
    if (this.doorBusy.get(d.plot) === r) this.doorBusy.delete(d.plot);
    r.door = undefined; r.alpha = 1; this.stand(r, rnd(0.2, 0.6));
  }

  private comeOut(r: Resident) {
    const d = r.door!;
    const p = this.byId.get(d.plot);
    // out by the side of the entrance with nobody standing there
    const sides = p ? door(p).from : [[d.ax, d.ay] as [number, number]];
    const out = sides.map((q) => ({ q, room: Math.min(99, ...this.people.filter((o) => o !== r && o.mode !== 'inside').map((o) => ground(q[0], q[1], o.x, o.y))) })).sort((a, b) => b.room - a.room)[0].q;
    r.door = { plot: d.plot, ax: d.bx, ay: d.by, bx: out[0], by: out[1], out: true, stay: 0 };
    r.x = d.bx; r.y = d.by; r.t = 0; r.mode = 'door';
  }

  // ---- meeting ----

  /** Two residents walking past each other now and then stop for a word, facing each other. */
  private meet() {
    for (let i = 0; i < this.people.length; i++) for (let j = i + 1; j < this.people.length; j++) {
      const a = this.people[i], b = this.people[j];
      if (a.mode !== 'walk' || b.mode !== 'walk' || a.chatCool > 0 || b.chatCool > 0) continue;
      const d = ground(a.x, a.y, b.x, b.y);
      if (d > BODY * 3.2 || d < BODY * 1.6) continue;
      a.chatCool = b.chatCool = rnd(25, 50);
      if (Math.random() < 0.55) continue;
      const t = rnd(3, 6);
      // each turns to face the other
      for (const [p, o] of [[a, b], [b, a]] as const) {
        const face: Step = { k: 'stand', t, face: toward(p.x, p.y, o.x, o.y) };
        const end = p.path[p.path.length - 1];
        p.steps.unshift(face, ...(end ? [{ k: 'go', to: end } as Step] : []));
        this.stand(p, 0);
      }
    }
  }

  // ---- drawing ----

  /** Draw everyone where they are (only what changed is written to the page). */
  draw() {
    for (const r of this.people) {
      const walking = r.mode === 'walk' && r.v > 0.5 || r.mode === 'door';
      const ps = pose({ act: walking ? 'walk' : r.act, phase: r.phase, clock: r.clock, oct: r.oct });
      const key = `${r.x.toFixed(1)},${r.y.toFixed(1)},${ps.mirror ? 1 : 0}`;
      if (key !== r.drawn) {
        r.drawn = key;
        r.el.style.transform = `translate3d(${(r.x - CW / 2).toFixed(1)}px,${(r.y - CREW_H).toFixed(1)}px,0)${ps.mirror ? ' scaleX(-1)' : ''}`;
        r.sh.style.transform = `translate3d(${(r.x - 7).toFixed(1)}px,${(r.y - 2).toFixed(1)}px,0)`;
      }
      const f = ps.row * COLS + ps.col;
      if (f !== r.frame) { r.frame = f; r.el.style.backgroundPosition = `${((ps.col * 100) / (COLS - 1)).toFixed(3)}% ${((ps.row * 100) / (ROWS - 1)).toFixed(3)}%`; }
      const op = (r.mode === 'inside' ? 0 : r.alpha).toFixed(2);
      if (r.el.style.opacity !== op) { r.el.style.opacity = op; r.sh.style.opacity = op; }
      const z = Math.round(r.y);
      if (z !== r.z) { r.z = z; r.el.style.zIndex = String(z); r.sh.style.zIndex = String(z); }
    }
  }

  /** For tests and the demonstration: where everyone is and what they are doing. */
  snapshot() { return this.people.map((r) => ({ role: r.role, x: r.x, y: r.y, mode: r.mode, act: r.mode === 'walk' || r.mode === 'door' ? 'walk' : r.act, oct: r.oct, frame: r.frame, alpha: r.alpha, next: r.steps.map((s) => (s.k === 'stand' && s.work ? 'work' : s.k)) })); }
}
