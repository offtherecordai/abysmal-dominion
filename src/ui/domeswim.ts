/**
 * Sea life around the Dominion: a few sharks, and now and then a whale, drifting through the water the panorama
 * shows outside the glass: over the dome's crown, beside it, and behind the inner glass either side of the spire.
 *
 * Built to cost next to nothing:
 *  - three to six creatures at a time, one new one every 6–14 seconds;
 *  - each is a small picture with its light already painted in (tools/dome-swimmers.py), moved only by CSS
 *    transform animations (a glide, and a slow bob on an inner element) that the browser runs on the GPU: no
 *    layout, no repaint, no filters, no script per frame, and nothing checks one creature against another.
 *    The keyframes are the same for every creature (a track as long as its swim slides its own length), so
 *    nothing in them has to be worked out per creature;
 *  - the one timer here adds the next creature. It stops whenever the Dominion is not on screen or the page is
 *    hidden, and with "reduce motion" set nothing is drawn at all.
 *
 * The view is rebuilt from scratch on every render, so a creature is remembered by when it set off: the markup
 * starts its animation that far in (a negative delay) and it carries on from where it was.
 */
import { sprite } from './html';

export type SwimKind = 'shark_a' | 'shark_b' | 'whale';

/** The pictures' sizes (all face right). */
export const SWIM_ART: Record<SwimKind, { w: number; h: number }> = {
  shark_a: { w: 232, h: 106 }, shark_b: { w: 272, h: 114 }, whale: { w: 520, h: 216 },
};

export const SWIM_MIN = 3, SWIM_MAX = 6;
/** The wait before the next creature sets off (ms). */
export const SWIM_GAP: readonly [number, number] = [6000, 14000];
/** After a whale has gone, the water stays whale-free this long (ms). */
const WHALE_REST = 50_000;
const WHALE_ODDS = 0.22;

/**
 * A stretch of open water in the panorama, in fractions of the ground (0 = left / top, 1 = right / bottom).
 * `room` is how many creatures it holds at once; `whale` marks the one stretch wide enough for the whale.
 */
interface Lane { x0: number; x1: number; y0: number; y1: number; size: readonly [number, number]; dim: readonly [number, number]; room: number; whale?: boolean }
export const SWIM_LANES: readonly Lane[] = [
  // Over the dome's crown: the widest water, and the whale's road.
  { x0: 0.02, x1: 0.98, y0: 0.045, y1: 0.15, size: [0.03, 0.042], dim: [0.72, 0.92], room: 3, whale: true },
  // Beside the dome, port and starboard.
  { x0: 0.012, x1: 0.215, y0: 0.3, y1: 0.364, size: [0.026, 0.034], dim: [0.68, 0.88], room: 1 },
  { x0: 0.785, x1: 0.988, y0: 0.3, y1: 0.364, size: [0.026, 0.034], dim: [0.68, 0.88], room: 1 },
  // Behind the inner glass, either side of the spire (the water the Dominion opens on).
  { x0: 0.255, x1: 0.452, y0: 0.326, y1: 0.394, size: [0.026, 0.033], dim: [0.8, 0.96], room: 2 },
  { x0: 0.548, x1: 0.745, y0: 0.326, y1: 0.4, size: [0.026, 0.033], dim: [0.8, 0.96], room: 2 },
];

export interface Swimmer {
  id: number; kind: SwimKind;
  /** Which stretch of water it is in (an index into SWIM_LANES). */
  water: number;
  /** Its swim, in percent of the ground: the left end, the middle height, and how far it goes; `w` is its own width. */
  left: number; mid: number; span: number; w: number;
  /** Swimming right-to-left: it starts from the right end, and its picture (which faces right) is mirrored. */
  flip: boolean;
  /** How strongly it shows (0–1), how long the swim takes, and half a cycle of its bob (ms). */
  dim: number; dur: number; bobMs: number;
  born: number;
}

/** The part of the ground on screen when a creature sets off, in the lanes' fractions (null: not known). */
export type SwimView = { x0: number; x1: number; y0: number; y1: number } | null;

const lerp = (r: readonly [number, number], t: number) => r[0] + (r[1] - r[0]) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export const swimGap = (rand: () => number = Math.random) => Math.round(lerp(SWIM_GAP, rand()));
const alive = (pod: readonly Swimmer[], now: number) => pod.filter((s) => s.born + s.dur > now);

/**
 * The next creature to set off, or null when the water is full. It favours water the player is looking at, never
 * puts a second whale in, and keeps to its stretch of water. `progress` (0–1) starts it part-way along, for the
 * first few that are already out there when the Dominion opens.
 */
export function pickSwimmer(pod: readonly Swimmer[], now: number, rand: () => number, v: SwimView = null, whaleFrom = 0, progress = 0): Omit<Swimmer, 'id'> | null {
  const live = alive(pod, now);
  if (live.length >= SWIM_MAX) return null;
  const seen = (x0: number, x1: number, y0: number, y1: number) => !!v && x0 < v.x1 && x1 > v.x0 && y0 < v.y1 && y1 > v.y0;
  const count = (water: number) => live.filter((s) => s.water === water).length;
  const born = (dur: number) => Math.round(now - clamp(progress, 0, 0.9) * dur);

  // The whale: rare, alone, and only where there is room for it.
  const road = SWIM_LANES.findIndex((l) => l.whale);
  if (road >= 0 && now >= whaleFrom && !live.some((s) => s.kind === 'whale') && count(road) < SWIM_LANES[road].room && rand() < WHALE_ODDS) {
    const l = SWIM_LANES[road];
    const w = lerp([0.086, 0.104], rand()), span = Math.min(l.x1 - l.x0 - w, lerp([0.42, 0.56], rand()));
    const rtl = rand() < 0.5, x0 = l.x0 + rand() * (l.x1 - l.x0 - w - span);
    const dur = Math.round(clamp(span / lerp([0.0058, 0.0072], rand()), 60, 90) * 1000);
    return { kind: 'whale', water: road, left: r3(x0 * 100), mid: r3(lerp([l.y0 + 0.02, l.y1 - 0.03], rand()) * 100), span: r3(span * 100), w: r3(w * 100),
      flip: rtl, dim: r3(lerp([0.66, 0.8], rand())), dur, bobMs: Math.round(lerp([5200, 7200], rand())), born: born(dur) };
  }

  // Otherwise a shark. Weigh each stretch of water with room left: the ones in view count for more.
  const picks: { water: number; weight: number }[] = [];
  SWIM_LANES.forEach((l, i) => { if (count(i) < l.room) picks.push({ water: i, weight: ((l.x1 - l.x0) > 0.5 ? 3 : 1.4) * (seen(l.x0, l.x1, l.y0, l.y1) ? 4 : 1) }); });
  if (!picks.length) return null;
  let roll = rand() * picks.reduce((n, p) => n + p.weight, 0);
  const water = (picks.find((p) => (roll -= p.weight) < 0) ?? picks[picks.length - 1]).water;

  const l = SWIM_LANES[water];
  const kind: SwimKind = rand() < 0.62 ? 'shark_a' : 'shark_b';
  const w = lerp(l.size, rand()) * (kind === 'shark_b' ? 1.12 : 1), room = l.x1 - l.x0 - w;
  const span = Math.min(room, lerp([0.26, 0.4], rand()));
  const rtl = rand() < 0.5;
  // In a wide stretch, swim the part of it the player is looking at.
  let x0 = l.x0 + rand() * (room - span);
  if (v && room > span && seen(l.x0, l.x1, l.y0, l.y1)) x0 = clamp((v.x0 + v.x1) / 2 - (span + w) / 2 + (rand() - 0.5) * 0.08, l.x0, l.x0 + room - span);
  // Keep clear of others in the same water: of three tries, take the height farthest from them.
  const near = live.filter((s) => s.water === water).map((s) => s.mid / 100);
  let mid = lerp([l.y0, l.y1], rand());
  for (let i = 0; i < 2 && near.length; i++) {
    const alt = lerp([l.y0, l.y1], rand()), gap = (y: number) => Math.min(...near.map((n) => Math.abs(n - y)));
    if (gap(alt) > gap(mid)) mid = alt;
  }
  const dur = Math.round(clamp(span / lerp([0.0072, 0.0105], rand()), 30, 56) * 1000);
  return { kind, water, left: r3(x0 * 100), mid: r3(mid * 100), span: r3(span * 100), w: r3(w * 100),
    flip: rtl, dim: r3(lerp(l.dim, rand())), dur, bobMs: Math.round(lerp([2600, 3800], rand())), born: born(dur) };
}

/**
 * One creature's markup, its animations already `now - born` in: a track as long as its swim (which slides its own
 * length, one way or the other), the picture at the track's starting end (mirrored when it swims right-to-left),
 * and inside that the bobbing picture itself.
 */
export function swimmerHtml(s: Swimmer, now: number): string {
  const age = Math.max(0, Math.round(now - s.born)), art = SWIM_ART[s.kind];
  return `<span class="sw${s.flip ? ' rtl' : ''}" data-sw="${s.id}" style="left:${s.left}%;top:${s.mid}%;width:${s.span}%;animation-duration:${s.dur}ms;animation-delay:${-age}ms">`
    + `<span class="sw-f" style="width:${r3((s.w / s.span) * 100)}%;aspect-ratio:${art.w}/${art.h};opacity:${s.dim}">`
    + `<i class="sw-b${s.kind === 'whale' ? ' slow' : ''}" style="background-image:url('${sprite(`ambient/${s.kind}`)}');animation-duration:${s.bobMs}ms;animation-delay:${-(age % (s.bobMs * 2))}ms"></i></span></span>`;
}

// ---- The live pod (never saved: it is scenery) ----
let pod: Swimmer[] = [];
let seq = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let wanted = false, wired = false, whaleFrom = 0;

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const layerEl = () => document.querySelector<HTMLElement>('.city .city-swim');

/** The layer the creatures live in, for the city's scene: whatever is out there now, each where it has got to. */
export function swimLayerHtml(now = Date.now()): string {
  return `<div class="city-swim" aria-hidden="true">${still() ? '' : alive(pod, now).map((s) => swimmerHtml(s, now)).join('')}</div>`;
}

/** The layer is as large as the ground, so the city's scroll position over it is the part in view. */
function viewOf(layer: HTMLElement): SwimView {
  const w = layer.offsetWidth, h = layer.offsetHeight, city = layer.closest<HTMLElement>('.city');
  if (!city || !(w > 0 && h > 0)) return null;
  return { x0: city.scrollLeft / w, x1: (city.scrollLeft + city.clientWidth) / w, y0: city.scrollTop / h, y1: (city.scrollTop + city.clientHeight) / h };
}

function add(layer: HTMLElement, now: number, progress = 0): boolean {
  const next = pickSwimmer(pod, now, Math.random, viewOf(layer), whaleFrom, progress);
  if (!next) return false;
  const s: Swimmer = { ...next, id: ++seq };
  pod.push(s);
  if (s.kind === 'whale') whaleFrom = s.born + s.dur + WHALE_REST;
  layer.insertAdjacentHTML('beforeend', swimmerHtml(s, now));
  return true;
}

/** Drop the ones that have swum off, and keep at least the fewest out there. */
function tidy(layer: HTMLElement, now: number, seed = false) {
  pod = alive(pod, now);
  const ids = new Set(pod.map((s) => String(s.id)));
  layer.querySelectorAll<HTMLElement>('.sw').forEach((el) => { if (!ids.has(el.dataset.sw ?? '')) el.remove(); });
  while (pod.length < SWIM_MIN && add(layer, now, seed ? 0.12 + Math.random() * 0.6 : 0)) { /* top up */ }
}

function stop() { if (timer != null) clearTimeout(timer); timer = null; }
function arm() { stop(); timer = setTimeout(tick, swimGap()); }
function tick() {
  timer = null;
  if (!wanted || document.hidden || still()) return;
  const layer = layerEl();
  if (!layer) return;
  const now = Date.now();
  tidy(layer, now);
  if (pod.length < SWIM_MAX) add(layer, now);
  arm();
}

function wire() {
  if (wired) return;
  wired = true;
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else if (wanted) setSwimActive(true); });
  // A creature that has finished its glide leaves the page at once (and the pod is topped up if it runs low).
  document.addEventListener('animationend', (ev) => {
    const el = ev.target as HTMLElement | null;
    if (!(ev as AnimationEvent).animationName?.startsWith('sw-glide') || !el?.classList?.contains('sw')) return;
    const layer = el.parentElement;
    el.remove();
    pod = pod.filter((s) => String(s.id) !== el.dataset.sw);
    if (timer != null && layer?.isConnected) tidy(layer, Date.now());
  });
  if (typeof matchMedia === 'function') {
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    mq.addEventListener?.('change', () => { if (mq.matches) { stop(); pod = []; layerEl()?.replaceChildren(); } else if (wanted) setSwimActive(true); });
  }
}

/**
 * Called after every render: `on` says the Dominion is the screen showing. Away from it (or with the page hidden,
 * or motion reduced) the timer is cleared; back on it, the pod is topped up and the timer set going again.
 */
export function setSwimActive(on: boolean): void {
  wanted = on;
  if (typeof document === 'undefined') return;
  wire();
  const layer = on && !document.hidden && !still() ? layerEl() : null;
  if (!layer) { stop(); return; }
  if (timer != null) return;                 // already going: the render has just drawn the pod as it stands
  tidy(layer, Date.now(), true);
  arm();
}

/** For tests: what is out there, and a clean slate. */
export const swimPod = (): readonly Swimmer[] => pod;
export function resetSwim(): void { stop(); pod = []; seq = 0; wanted = false; wired = false; whaleFrom = 0; }
export const swimRunning = () => timer != null;
