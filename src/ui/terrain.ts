/**
 * The Trench Map's seabed: one painted terrain, anchored to world coordinates, drawn under everything else on the map.
 *
 * It is built offline by tools/trench-terrain.py from the approved reference (assets/art/2135.png): a shelf of fine
 * blue sediment with its rim and the open trench to the south-west of the starting dome, rippled sand over the rest
 * of the 600 × 600 grid, and dark water past the map's edges. The terrain holds only seabed: domes, labels, routes
 * and controls are drawn over it by the map as before.
 *
 * Two levels of detail, both under public/terrain/:
 *   lo<i>_<j>.webp  2 × 2 half-resolution quarters. Always drawn: they are the whole picture on the zoomed-out
 *                   World Map and the placeholder under the sharp cells while those load.
 *   t<i>_<j>.webp   8 × 8 full-resolution cells (the reference's own pixel scale). Only the cells the camera can see,
 *                   plus a margin, are ever requested; the zoomed-out World Map draws none.
 * Neighbouring cells overlap by a few pixels, so no hairline shows between them at any zoom.
 *
 * It is painted into one canvas the size of the view (`.sea-bg`, under the world layer), composed whenever the camera
 * moves. As pictures inside the zoomed world layer, the seabed made that layer thousands of pixels across, and a phone
 * ran out of graphics memory re-drawing it mid-zoom (blank patches across the map). The canvas costs one screenful
 * at every zoom.
 */
import { STRAT_Z } from './seamap';
import { CENTER, MAP_SCALE, R_CORE, R_DEAD, R_MID } from '../core/mapgeo';
import { BIOME_BY_ID, BIOME_FIELDS, type BiomeField, type BiomeId } from '../core/biomes';

/**
 * The seabed as it is drawn now (Dec 2026): three painted, seamless floors from the art team, one per depth
 * zone (public/terrain/seabed_shelf.webp sandy teal with slabs, seabed_mid.webp blue slabs with cyan-lit cracks,
 * seabed_core.webp dark basalt with violet cracks), each blending into the next round The Sunken Citadel (see
 * seafloor()), with a larger, turned copy faintly over each and broad sediment patches so no repeat shows. The
 * older code-made tile (seabed.webp) only stands in while they load. The painted terrain cells below (lo / t) are no
 * longer drawn; their geometry stays for the tests and tools that read it.
 */
export const SEABED = { tile: 1024, units: 720 } as const;

/** Geometry written by tools/trench-terrain.py (public/terrain/terrain.json holds the same numbers; a test compares them). */
export const TERRAIN = {
  /** World units per terrain pixel: the reference showed 412 CSS px (824 world units) across 841 px. */
  unitsPerPixel: 824 / 841,
  /** World coordinate of the terrain's top-left corner (it reaches about 400 units past every edge of the map). */
  x0: -396.40798810939356,
  y0: -397.2936718192627,
  size: 3872,
  tile: 512, stride: 480, count: 8,
  loTile: 976, loStride: 960, loCount: 2,
  /** The open water the shelf sinks into; the map's own background is this colour, so the terrain has no visible end. */
  deep: '#012046',
} as const;

/**
 * The rim (tools/trench-rim.py): one image over the painted seabed that steps the plateau's edge down through two
 * darker shelves into deep water. It is clear over the grid and reaches `reach` world units past it on every side,
 * farther than the camera can see, so neither the painting's border nor the rim's own edge is ever on screen.
 */
export const RIM = { reach: 1400, grid: 3000 };
const url = (name: string) => `${import.meta.env.BASE_URL}terrain/${name}.webp`;

/** Which full-resolution cells a camera needs: those touching the view, grown by `margin` world units. */
export function cellsInView(cam: { x: number; y: number; z: number }, vw: number, vh: number, margin = 260): string[] {
  if (cam.z < STRAT_Z) return [];
  const u = TERRAIN.unitsPerPixel, w = TERRAIN.tile * u, s = TERRAIN.stride * u;
  const x0 = -cam.x / cam.z - margin - TERRAIN.x0, y0 = -cam.y / cam.z - margin - TERRAIN.y0;
  const x1 = (vw - cam.x) / cam.z + margin - TERRAIN.x0, y1 = (vh - cam.y) / cam.z + margin - TERRAIN.y0;
  const lo = (v: number) => Math.max(0, Math.ceil((v - w) / s)), hi = (v: number) => Math.min(TERRAIN.count - 1, Math.floor(v / s));
  const out: string[] = [];
  for (let j = lo(y0); j <= hi(y1); j++) for (let i = lo(x0); i <= hi(x1); i++) out.push(`t${i}_${j}`);
  return out;
}

/**
 * The seabed, under the world layer, in two canvases:
 *  - `.sea-bg`, the floors: painted a margin larger than the view and slid and scaled with the camera by the graphics
 *    chip, so a drag or a pinch costs no painting at all. Repainted only when the view runs past its margin, or once a
 *    zoom comes to rest (mid-zoom it is simply shown stretched).
 *  - `.sea-fx`, over it at half resolution, fixed to the view: the caustic light, the depth darkness with the Scan's
 *    light, and the mist, low haze and edge vignette. Composed from pictures prepared off screen (the darkness when it
 *    changes, the haze once per screen size, the caustics as one cached pattern) when the camera moves, and 12 times a
 *    second for the caustics' drift.
 * As separate page layers (floor, darkness, haze, drifting caustics) they were five screen-sized graphics layers, and
 * every element over them became one more: on a phone that ran past its graphics memory and the map and parts of the
 * HUD blinked out while zooming. Composing everything into one canvas every frame was tried and measured: repainting
 * the full-resolution floor on every frame of a drag cost more than the layers it saved (half the frame rate).
 */
export const seabedHtml = () => '<canvas class="sea-bg" aria-hidden="true"></canvas><canvas class="sea-fx" aria-hidden="true"></canvas><canvas class="sea-pk" aria-hidden="true"></canvas>';
/** The floor canvas reaches this share of the view past each edge, so ordinary panning never repaints it. */
export const BED_MARGIN = 0.3;
/** Mid-zoom, the floor is shown stretched until the zoom has moved this far from the one it was painted at. */
export const BED_STRETCH: readonly [number, number] = [0.72, 1.4];
/**
 * Mid-pinch the floor stretches further before it is painted again (a little soft for a moment, never uncovered: the
 * view must still lie inside the painted margin). Each repaint is a long frame, and a pinch used to cross the normal
 * range two or three times; the sharp repaint comes once the fingers rest or lift (BED_SETTLE_MS).
 */
export const GESTURE_STRETCH: readonly [number, number] = [0.6, 2.2];
let gesture = false;
export function setSeabedGesture(on: boolean) { gesture = on; if (!on && owed) { owed = false; requestRedraw(); } }
/** A stretched floor is repainted sharp this long after the zoom stops. */
const BED_SETTLE_MS = 140;
/** Canvas pixels per CSS pixel: the light canvas, and the soft pictures composed into it (darkness and haze). */
const FX_RES = 0.5, DARK_RES = 0.5;
/** The caustic light: tile size on screen (CSS px), drift (CSS px a second), opacity. */
const CAUS = { tile: 280, drift: 5.4, alpha: 0.1 } as const;

/** Canvas pixels per CSS pixel: the painting's own detail is about one pixel per world unit, so 1.5 loses nothing. */
const RES_CAP = 1.5;
/** Pictures by file name. A load that finishes redraws the canvas. */
const pics = new Map<string, HTMLImageElement>();
function pic(name: string, src = url(name)): HTMLImageElement | null {
  let im = pics.get(name);
  if (!im) {
    im = new Image(); im.decoding = 'async';
    im.onload = () => { if (!name.startsWith('bp:')) dropChunks(); requestRedraw(); };
    im.src = src; pics.set(name, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}
/** A picture laid over the seabed in world units (the Dead Zone's markings, from seamap.ts). */
let overlay: { name: string; src: string; x: number; y: number; w: number; h: number } | null = null;
export function setSeabedOverlay(src: string, x: number, y: number, w: number, h: number) {
  if (overlay?.src === src) return;
  if (overlay) pics.delete(overlay.name);
  overlay = { name: `overlay:${src.length}:${x}`, src, x, y, w, h };
  requestRedraw();
}

/**
 * The depth darkness and the Scan's glow, painted by seamap.ts in world units straight after the seabed. As canvases
 * inside the world layer they sat between the map's pins in paint order, and the browser had to give every pin
 * drawn over them a graphics layer of its own: on a phone that used up the graphics memory and the map blinked.
 */
type Painter = (ctx: CanvasRenderingContext2D) => void;
type ZoomPainter = (ctx: CanvasRenderingContext2D, z: number) => void;
let darkPainter: Painter | null = null, labelPainter: ZoomPainter | null = null, marksPainter: ZoomPainter | null = null;
export function setSeabedDark(p: Painter | null) { darkPainter = p; }
/**
 * Markings fixed to the seabed (the depth rings and their names, Covenant territory, fleet routes and tethers):
 * painted onto the floor canvas in world units, over the kept floor painting, so panning costs nothing. As dashed SVG circles thousands of units across inside the world layer,
 * the phone redrew them for every tile of the map it showed, and froze for seconds while dragging.
 */
export function setSeabedMarks(p: ZoomPainter | null) { marksPainter = p; }
/**
 * The Strata Pockets: hundreds on the map, so they are drawn, not built as page elements. On `.sea-pk`, over the light
 * canvas and under the world layer's pins, painted for the same world rectangle as the floor and slid with it (a drag
 * costs nothing); painted again when a pocket changes (lit, picked, drained) or the view outruns the floor.
 * The painter gets the zoom and the world rectangle to paint.
 */
export type PinPainter = (ctx: CanvasRenderingContext2D, z: number, r: { x0: number; y0: number; x1: number; y1: number }) => void;
let pinPainter: PinPainter | null = null, pinFrame = 0;
export function setSeabedPins(p: PinPainter | null) { pinPainter = p; }
/** A pocket changed: paint the pocket canvas again in the coming frame. */
export function redrawSeabedPins() {
  if (pinFrame || typeof requestAnimationFrame === 'undefined') return;
  pinFrame = requestAnimationFrame(() => { pinFrame = 0; if (last?.vp.isConnected) paintPins(last.vp); });
}
function paintPins(vp: HTMLElement) {
  const cv = vp.querySelector<HTMLCanvasElement>('canvas.sea-pk'), b = bed; if (!cv || !b) return;
  const W = Math.round(b.vw * (1 + 2 * BED_MARGIN) * b.k), H = Math.round(b.vh * (1 + 2 * BED_MARGIN) * b.k);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv.style.width = `${b.vw * (1 + 2 * BED_MARGIN)}px`; cv.style.height = `${b.vh * (1 + 2 * BED_MARGIN)}px`; }
  const ctx = cv.getContext('2d'); if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
  if (!pinPainter) return;
  ctx.setTransform(b.k * b.z, 0, 0, b.k * b.z, -b.k * b.z * b.wx0, -b.k * b.z * b.wy0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium';
  ctx.save(); pinPainter(ctx, b.z, { x0: b.wx0, y0: b.wy0, x1: b.wx0 + b.ww, y1: b.wy0 + b.wh }); ctx.restore();
}

/** Text painted on the floor at a steady screen size (the "Edge of the charted trench" labels). */
export function setSeabedLabels(p: ((ctx: CanvasRenderingContext2D, z: number) => void) | null) { labelPainter = p; }
/** Repaint the darkness and the light with the last camera (they changed; the floors did not). */
export function redrawSeabed() { if (!last?.vp.isConnected) return; darkStale = true; composeSoon(last.vp); }
/** The seabed markings changed (territory, routes): paint the floor canvas again where it is (the floor is quick). */
export function refreshSeabedMarks() {
  if (!bedEl?.isConnected || !bed || !last) return;
  const b = bed;
  paintBed(bedEl, { x: -b.wx0 * b.z - (BED_MARGIN * b.vw), y: -b.wy0 * b.z - (BED_MARGIN * b.vh), z: b.z }, b.size, b.vw, b.vh, b.k);
}
/** Repaint everything with the last camera (a picture loaded, or the floors themselves changed). */
export function refreshSeabed() { bed = null; if (last?.vp.isConnected) drawSeabed(last.vp, last.cam, last.size); }

let last: { vp: HTMLElement; cam: { x: number; y: number; z: number }; size: number } | null = null;
let queued = 0;
function requestRedraw() {
  if (queued || typeof requestAnimationFrame === 'undefined') return;
  queued = requestAnimationFrame(() => { queued = 0; refreshSeabed(); });
}

/**
 * The map view's size in CSS pixels, read from the layout once and then kept by a ResizeObserver. Reading
 * clientWidth every frame, after the frame's own style changes, made the browser lay the whole map out again.
 */
const sizes = new WeakMap<HTMLElement, { w: number; h: number }>();
let watcher: ResizeObserver | null = null;
function viewSize(vp: HTMLElement) {
  let v = sizes.get(vp);
  if (!v) {
    v = { w: vp.clientWidth, h: vp.clientHeight }; sizes.set(vp, v);
    if (typeof ResizeObserver !== 'undefined') {
      watcher ??= new ResizeObserver((es) => { for (const e of es) { const t = sizes.get(e.target as HTMLElement); if (t) { t.w = (e.target as HTMLElement).clientWidth; t.h = (e.target as HTMLElement).clientHeight; } } });
      watcher.observe(vp);
    }
  }
  if (!v.w || !v.h) { v.w = vp.clientWidth; v.h = vp.clientHeight; } // not laid out yet when first asked
  return v;
}
export const viewW = (vp: HTMLElement) => viewSize(vp).w;
export const viewH = (vp: HTMLElement) => viewSize(vp).h;

/** What the floor canvas holds: the world rectangle it was painted for, at which zoom and pixel density. */
interface Bed { z: number; wx0: number; wy0: number; ww: number; wh: number; vw: number; vh: number; size: number; k: number }
let bed: Bed | null = null, bedEl: HTMLCanvasElement | null = null, settle: ReturnType<typeof setTimeout> | undefined;
const offCanvas = () => (typeof document === 'undefined' ? null : document.createElement('canvas'));
const darkCv = offCanvas(), hazeCv = offCanvas();
/**
 * The seafloor (zone floors, biome regions and their tints, sediment, the depth tint and the Core's glow) is cached in
 * world-anchored chunks, each painted once per detail level and then only copied: a repaint of the floor canvas is
 * a few dozen plain image copies instead of pattern fills and masked composites over the whole view. A chunk is
 * CHUNK_PX pixels square (plus a bleed border so neighbours meet without a seam) at one of a few detail levels, so it
 * covers more of the world the further out the view is. The least recently used are dropped past CHUNK_CAP pixels.
 * Mid-gesture, a chunk not yet painted at the new level is borrowed from another level while one is cached, so a
 * pinch never stops to paint; the sharp copy is painted once the fingers lift.
 */
export const CHUNK_PX = 384;
const BLEED = 2, CHUNK_CAP = 9_000_000;
/** Detail levels (floor pixels per world unit): each halves the one above, so a chunk covers 256 … 4096 world units. */
export const LEVELS = [1.5, 0.75, 0.375, 0.1875, 0.09375];
const chunks = new Map<string, HTMLCanvasElement>();
let chunkPx = 0;
function dropChunks() { chunks.clear(); chunkPx = 0; bed = null; }
/** The level for a floor drawn at `ppw` pixels per world unit: the coarsest that is no more than 1.25× enlarged. */
export const levelFor = (ppw: number) => { let l = LEVELS[0]; for (const v of LEVELS) if (v * 1.25 >= ppw) l = v; return l; };
function chunk(lv: number, i: number, j: number, make: boolean): HTMLCanvasElement | null {
  const key = `${lv}:${i}:${j}`, have = chunks.get(key);
  if (have) { chunks.delete(key); chunks.set(key, have); return have; }
  if (!make) return null;
  const cv = offCanvas(), ctx = cv?.getContext('2d', { alpha: false }); if (!cv || !ctx) return null;
  const n = CHUNK_PX + 2 * BLEED, w = CHUNK_PX / lv, wx = i * w - BLEED / lv, wy = j * w - BLEED / lv;
  cv.width = cv.height = n;
  ctx.fillStyle = TERRAIN.deep; ctx.fillRect(0, 0, n, n);
  ctx.setTransform(lv, 0, 0, lv, -lv * wx, -lv * wy);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium';
  seafloor(ctx, wx, wy, wx + n / lv, wy + n / lv);
  chunks.set(key, cv); chunkPx += n * n;
  for (const [k2, c] of chunks) { if (chunkPx <= CHUNK_CAP) break; chunks.delete(k2); chunkPx -= c.width * c.height; }
  return cv;
}
/** Copy the floor for a world rectangle out of the chunk cache onto a floor canvas (world transform set). False: draw it directly. */
function floorChunks(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, ppw: number): boolean {
  if (typeof DOMMatrix !== 'function' || !offCanvas()) return false;
  const lv = levelFor(ppw), w = CHUNK_PX / lv, m = ctx.getTransform();
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium';
  for (let j = Math.floor(y0 / w); j * w < y1; j++) for (let i = Math.floor(x0 / w); i * w < x1; i++) {
    // Edges in whole device pixels, worked out the same way for both neighbours, so no hairline opens between them.
    const dx0 = Math.round(m.a * i * w + m.e), dx1 = Math.round(m.a * (i + 1) * w + m.e), dy0 = Math.round(m.d * j * w + m.f), dy1 = Math.round(m.d * (j + 1) * w + m.f);
    let cv = chunk(lv, i, j, !gesture);
    if (!cv) {
      // Mid-gesture: borrow the area from a level already painted (finer first), else paint it after all.
      for (const alt of LEVELS) {
        if (alt === lv || cv) continue;
        const aw = CHUNK_PX / alt, r = w / aw;
        if (r >= 1) {
          // a finer level: several chunks tile this one
          let all = true; const parts: [HTMLCanvasElement, number, number][] = [];
          for (let b = 0; b < r && all; b++) for (let a = 0; a < r && all; a++) { const c = chunk(alt, i * r + a, j * r + b, false); if (c) parts.push([c, a, b]); else all = false; }
          if (all) {
            for (const [c, a, b] of parts) {
              const ex0 = Math.round(m.a * (i * w + a * aw) + m.e), ex1 = Math.round(m.a * (i * w + (a + 1) * aw) + m.e), ey0 = Math.round(m.d * (j * w + b * aw) + m.f), ey1 = Math.round(m.d * (j * w + (b + 1) * aw) + m.f);
              ctx.drawImage(c, BLEED, BLEED, CHUNK_PX, CHUNK_PX, ex0, ey0, ex1 - ex0, ey1 - ey0);
            }
            cv = parts[0][0]; owed = true;
          }
        } else {
          // a coarser level: this chunk is a part of one of its chunks
          const q = Math.round(1 / r), c = chunk(alt, Math.floor(i / q), Math.floor(j / q), false);
          if (c) {
            const sx = BLEED + (i - Math.floor(i / q) * q) * (CHUNK_PX / q), sy = BLEED + (j - Math.floor(j / q) * q) * (CHUNK_PX / q);
            ctx.drawImage(c, sx, sy, CHUNK_PX / q, CHUNK_PX / q, dx0, dy0, dx1 - dx0, dy1 - dy0);
            cv = c; owed = true;
          }
        }
      }
      if (cv) continue;
      cv = chunk(lv, i, j, true); if (!cv) { ctx.restore(); return false; }
    }
    ctx.drawImage(cv, BLEED, BLEED, CHUNK_PX, CHUNK_PX, dx0, dy0, dx1 - dx0, dy1 - dy0);
  }
  ctx.restore();
  return true;
}
/** A floor painted mid-gesture from borrowed chunks: paint it again, sharp, once the gesture ends. */
let owed = false;
/** Where the camera wants the floor canvas: inside its painted margin, and near the zoom it was painted at. */
export function bedFits(b: Pick<Bed, 'z' | 'wx0' | 'wy0' | 'ww' | 'wh'> | null, cam: { x: number; y: number; z: number }, vw: number, vh: number, stretch: readonly [number, number] = BED_STRETCH) {
  if (!b) return false;
  const r = cam.z / b.z; if (r < stretch[0] || r > stretch[1]) return false;
  const vx0 = -cam.x / cam.z, vy0 = -cam.y / cam.z;
  return vx0 >= b.wx0 && vy0 >= b.wy0 && vx0 + vw / cam.z <= b.wx0 + b.ww && vy0 + vh / cam.z <= b.wy0 + b.wh;
}

/** The camera moved: slide the floor (repainting it if the view outran it), and light the view again this frame. */
export function drawSeabed(vp: HTMLElement, cam: { x: number; y: number; z: number }, size: number) {
  last = { vp, cam: { ...cam }, size };
  const cv = vp.querySelector<HTMLCanvasElement>('canvas.sea-bg'); if (!cv) return;
  const vw = viewW(vp), vh = viewH(vp); if (!vw || !vh) return;
  const k = Math.min(RES_CAP, globalThis.devicePixelRatio || 1);
  // A new canvas (the map was built afresh) or a view the painting no longer covers: paint the floor again.
  const pk = vp.querySelector<HTMLCanvasElement>('canvas.sea-pk');
  if (cv !== bedEl || !bed || bed.vw !== vw || bed.vh !== vh || bed.size !== size || bed.k !== k || !bedFits(bed, cam, vw, vh, gesture ? GESTURE_STRETCH : BED_STRETCH)) { paintBed(cv, cam, size, vw, vh, k); paintPins(vp); }
  placeBed(cv, cam);
  if (pk) placeBed(pk, cam);
  clearTimeout(settle);
  // Shown stretched mid-zoom: once the zoom rests, paint it sharp at the new zoom.
  if (bed && Math.abs(cam.z / bed.z - 1) > 1e-4) settle = setTimeout(() => { if (last?.vp.isConnected && last.cam.z === cam.z) refreshSeabed(); }, BED_SETTLE_MS);
  darkStale = true; composeSoon(vp);
}
/** Slide and scale the floor canvas to where the camera has its world rectangle: a transform, no painting. */
function placeBed(cv: HTMLCanvasElement, cam: { x: number; y: number; z: number }) {
  if (!bed) return;
  const r = cam.z / bed.z, x = bed.wx0 * cam.z + cam.x, y = bed.wy0 * cam.z + cam.y;
  cv.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) scale(${r.toFixed(5)})`;
}
/** Light the view again in the coming frame, however many touch events move the camera before it (they all land first). */
let composeFrame = 0, darkStale = true;
function composeSoon(vp: HTMLElement) {
  if (composeFrame) return;
  if (typeof requestAnimationFrame === 'undefined') { composeSeabed(vp); return; }
  composeFrame = requestAnimationFrame(() => { composeFrame = 0; if (vp.isConnected) composeSeabed(vp); });
}
/**
 * Paint the floor canvas for a world rectangle the view plus BED_MARGIN on every side, at this zoom: the floors, then
 * the seabed markings over them. (Keeping a copy of the floors to repaint only the markings was tried: copying the
 * copy back cost more than painting the floors again.)
 */
function paintBed(cv: HTMLCanvasElement, cam: { x: number; y: number; z: number }, size: number, vw: number, vh: number, k: number) {
  const z = cam.z, cw = vw * (1 + 2 * BED_MARGIN), ch = vh * (1 + 2 * BED_MARGIN);
  const W = Math.round(cw * k), H = Math.round(ch * k);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv.style.width = `${cw}px`; cv.style.height = `${ch}px`; }
  bedEl = cv;
  bed = { z, wx0: -cam.x / z - (BED_MARGIN * vw) / z, wy0: -cam.y / z - (BED_MARGIN * vh) / z, ww: cw / z, wh: ch / z, vw, vh, size, k };
  const ctx = cv.getContext('2d', { alpha: false }); if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = TERRAIN.deep; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(k * z, 0, 0, k * z, -k * z * bed.wx0, -k * z * bed.wy0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium';
  const x0 = bed.wx0 - 40, y0 = bed.wy0 - 40, x1 = bed.wx0 + bed.ww + 40, y1 = bed.wy0 + bed.wh + 40;
  if (!floorChunks(ctx, x0, y0, x1, y1, z * k)) seafloor(ctx, x0, y0, x1, y1);
  if (overlay) { const im = pic(overlay.name, overlay.src); if (im) ctx.drawImage(im, overlay.x, overlay.y, overlay.w, overlay.h); }
  if (z >= STRAT_Z) biomeProps(ctx, x0, y0, x1, y1, z);
  // Past the charted grid the water goes dark, edged by a thin cyan line.
  const far = 12000;
  ctx.fillStyle = '#0a2238e6';
  ctx.beginPath(); ctx.rect(-far, -far, size + 2 * far, size + 2 * far); ctx.rect(0, 0, size, size); ctx.fill('evenodd');
  ctx.strokeStyle = '#38bdf877'; ctx.lineWidth = 3; ctx.strokeRect(-1.5, -1.5, size + 3, size + 3);
  if (labelPainter) { ctx.save(); labelPainter(ctx, z); ctx.restore(); }
  if (marksPainter) { ctx.save(); marksPainter(ctx, z); ctx.restore(); }
}
/** The darkness and the Scan's light for the view, off screen at the light canvas's resolution. */
function paintDark(vw: number, vh: number, cam: { x: number; y: number; z: number }) {
  if (!darkCv) return;
  const W = Math.max(1, Math.round(vw * DARK_RES)), H = Math.max(1, Math.round(vh * DARK_RES));
  if (darkCv.width !== W || darkCv.height !== H) { darkCv.width = W; darkCv.height = H; }
  const ctx = darkCv.getContext('2d'); if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
  if (!darkPainter) return;
  ctx.setTransform(DARK_RES * cam.z, 0, 0, DARK_RES * cam.z, DARK_RES * cam.x, DARK_RES * cam.y);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';
  ctx.save(); darkPainter(ctx); ctx.restore();
}
/** The mist patches, the low haze and the edge vignette for a screen of this size, painted once. */
function paintHaze(W: number, H: number) {
  if (!hazeCv || (hazeCv.width === W && hazeCv.height === H)) return;
  hazeCv.width = W; hazeCv.height = H;
  const ctx = hazeCv.getContext('2d'); if (!ctx) return;
  const bx = -0.18 * W, by = -0.18 * H, bw = 1.36 * W, bh = 1.36 * H;
  for (const [cx, cy, rx, ry, c] of [[0.3, 0.4, 0.38, 0.26, 'rgba(56,189,248,.08)'], [0.72, 0.64, 0.3, 0.22, 'rgba(34,211,238,.063)'], [0.62, 0.3, 0.34, 0.24, 'rgba(103,232,249,.063)'],
    [0.22, 0.72, 0.42, 0.28, 'rgba(59,130,246,.07)'], [0.5, 0.55, 0.5, 0.3, 'rgba(96,165,250,.047)']] as const) {
    ctx.save(); ctx.translate(bx + cx * bw, by + cy * bh); ctx.scale(rx * bw, ry * bh);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, c); g.addColorStop(0.7, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
  }
  const low = ctx.createLinearGradient(0, 0, 0, H); low.addColorStop(0.72, 'rgba(5,23,48,0)'); low.addColorStop(1, 'rgba(5,23,48,.22)');
  ctx.fillStyle = low; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(0.5 * W, 0.45 * H); ctx.scale(0.9 * W, 0.8 * H);
  const v = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); v.addColorStop(0.55, 'rgba(2,10,24,0)'); v.addColorStop(1, 'rgba(2,10,24,.62)');
  ctx.fillStyle = v; ctx.fillRect(-2, -2, 4, 4); ctx.restore();
}
/** The caustic pattern, made once per picture. */
let caus: { im: HTMLImageElement; pat: CanvasPattern } | null = null;
let causSrc = '';
/** The caustic picture to drift over the floor (seamap.ts passes the sprite's address). */
export function setCaustics(src: string) { causSrc = src; }
let strategicView = false;
/** The zoomed-out view keeps the caustics fainter. */
export function setSeabedStrategic(on: boolean) { strategicView = on; }
/**
 * Compose the light canvas: the caustics, the darkness and the haze, in screen space at half resolution, from what is
 * already painted (the darkness is painted again first if the camera or the lights changed).
 */
let fxTime = 0;
export function composeSeabed(vp: HTMLElement, tSec = fxTime) {
  fxTime = tSec; // a camera move composes with the last time: the light only drifts while the map is still
  const cv = vp.querySelector<HTMLCanvasElement>('canvas.sea-fx'); if (!cv || !last) return;
  const vw = viewW(vp), vh = viewH(vp); if (!vw || !vh) return;
  const W = Math.max(1, Math.round(vw * FX_RES)), H = Math.max(1, Math.round(vh * FX_RES));
  if (darkStale) { darkStale = false; paintDark(vw, vh, last.cam); }
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const ctx = cv.getContext('2d'); if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';
  // Caustic light drifting across the view, one tile a cycle.
  const im = causSrc ? pic(`caus:${causSrc}`, causSrc) : null;
  if (im) {
    if (!caus || caus.im !== im) { const pat = ctx.createPattern(im, 'repeat'); caus = pat ? { im, pat } : null; }
    if (caus) {
      const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const t = CAUS.tile * FX_RES, off = still ? 0 : ((tSec * CAUS.drift * FX_RES) % t);
      caus.pat.setTransform(new DOMMatrix().translate(-off, -off).scale(t / im.naturalWidth));
      ctx.globalAlpha = CAUS.alpha * (strategicView ? 0.5 : 1); ctx.fillStyle = caus.pat; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    }
  }
  if (darkCv?.width) ctx.drawImage(darkCv, 0, 0, W, H);
  const hw = Math.max(1, Math.round(vw * DARK_RES)), hh = Math.max(1, Math.round(vh * DARK_RES));
  paintHaze(hw, hh);
  if (hazeCv?.width) ctx.drawImage(hazeCv, 0, 0, W, H);
}

/** Where each zone's floor shows fully, and where it has faded into the next one out (world units from the Citadel). */
export const FLOOR_BLEND = { core: [800 * MAP_SCALE, 1010 * MAP_SCALE], mid: [1140 * MAP_SCALE, 1340 * MAP_SCALE] } as const;

/** One floor tile laid over a world rectangle, with a larger, turned copy faintly over it so the repeat does not show. */
function floorFill(ctx: CanvasRenderingContext2D, im: HTMLImageElement, x0: number, y0: number, x1: number, y1: number) {
  const k = SEABED.units / SEABED.tile;
  const p = floorPats(ctx, im); if (!p) return;
  p[0].setTransform(new DOMMatrix().scale(k));
  ctx.fillStyle = p[0]; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  p[1].setTransform(new DOMMatrix().translate(311, 157).rotate(90).scale(k * 1.53));
  const a = ctx.globalAlpha; ctx.globalAlpha = a * 0.2; ctx.fillStyle = p[1]; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.globalAlpha = a;
}
/** Each floor's two patterns (the tile and its turned copy), made once per picture. */
const pats = new Map<HTMLImageElement, [CanvasPattern, CanvasPattern]>();
function floorPats(ctx: CanvasRenderingContext2D, im: HTMLImageElement) {
  let p = pats.get(im);
  if (!p) { const a = ctx.createPattern(im, 'repeat'), b = ctx.createPattern(im, 'repeat'); if (!a || !b) return null; p = [a, b]; pats.set(im, p); }
  return p;
}
/** Steps a zone's floor takes to fade out across its blend ring: fine enough that no step shows through the texture. */
const BLEND_STEPS = 14;
/**
 * A zone's floor over the one further out: drawn straight on when the view is wholly inside the zone, skipped when
 * the view is wholly outside it, and otherwise laid inside the zone's circle and faded out across its blend ring in
 * thin clipped bands (no off-screen copy of the view to composite).
 */
function floorZone(ctx: CanvasRenderingContext2D, im: HTMLImageElement, [r0, r1]: readonly [number, number], x0: number, y0: number, x1: number, y1: number) {
  const near = Math.hypot(Math.max(x0 - CENTER, 0, CENTER - x1), Math.max(y0 - CENTER, 0, CENTER - y1));
  const far = Math.hypot(Math.max(Math.abs(x0 - CENTER), Math.abs(x1 - CENTER)), Math.max(Math.abs(y0 - CENTER), Math.abs(y1 - CENTER)));
  if (near >= r1) return;
  if (far <= r0) { floorFill(ctx, im, x0, y0, x1, y1); return; }
  // The solid disc, then each band at the share of the floor the old soft mask gave its middle radius.
  const band = (ra: number, rb: number, a: number) => {
    if (rb <= near || ra >= far || a <= 0.004) return;
    ctx.save(); ctx.beginPath(); ctx.arc(CENTER, CENTER, rb, 0, Math.PI * 2);
    if (ra > 0) { ctx.arc(CENTER, CENTER, ra, 0, Math.PI * 2, true); }
    ctx.clip(); ctx.globalAlpha = a;
    floorFill(ctx, im, Math.max(x0, CENTER - rb), Math.max(y0, CENTER - rb), Math.min(x1, CENTER + rb), Math.min(y1, CENTER + rb));
    ctx.restore();
  };
  band(0, r0, 1);
  // Mask alpha across the ring, as the gradient had it: 1 at r0, .55 halfway, 0 at r1.
  const mask = (t: number) => (t < 0.5 ? 1 - 0.9 * t : 1.1 * (1 - t));
  // About one band per 10 screen pixels of ring: zoomed out, a handful of bands look the same as fourteen.
  const steps = Math.max(3, Math.min(BLEND_STEPS, Math.round(((r1 - r0) * Math.abs(ctx.getTransform().a)) / 10)));
  for (let i = 0; i < steps; i++) {
    const ta = i / steps, tb = (i + 1) / steps;
    band(r0 + (r1 - r0) * ta, r0 + (r1 - r0) * tb, mask((ta + tb) / 2));
  }
}

/**
 * The seafloor over the view's world rectangle. Three painted floors, one per depth zone (public/terrain/
 * seabed_shelf, seabed_mid, seabed_core): the Outer Shelf everywhere, the Mid-Trench over it inside the Outer Shelf's
 * edge, the Abysmal Core over that round the Citadel, each fading softly into the next (FLOOR_BLEND). Then broad
 * sediment patches, a light depth tint and the Core's violet glow. Until the floors load, the old single tile stands in.
 */
function seafloor(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const shelf = pic('seabed_shelf'), mid = pic('seabed_mid'), core = pic('seabed_core');
  if (typeof DOMMatrix !== 'function') { ctx.fillStyle = '#2e4e66'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); }
  else if (shelf && mid && core) {
    floorFill(ctx, shelf, x0, y0, x1, y1);
    floorZone(ctx, mid, FLOOR_BLEND.mid, x0, y0, x1, y1);
    floorZone(ctx, core, FLOOR_BLEND.core, x0, y0, x1, y1);
    biomeFloors(ctx, x0, y0, x1, y1);
  } else {
    const im = pic('seabed');
    if (im) floorFill(ctx, im, x0, y0, x1, y1); else { ctx.fillStyle = '#2e4e66'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); }
  }
  // broad sediment patches, lighter and darker, placed by a hash of their cell so they never repeat
  const C = 520;
  for (let gy = Math.floor(y0 / C) - 1; gy <= Math.floor(y1 / C) + 1; gy++) for (let gx = Math.floor(x0 / C) - 1; gx <= Math.floor(x1 / C) + 1; gx++) {
    const h = hash2(gx, gy), h2 = hash2(gx + 71, gy - 13), h3 = hash2(gx - 5, gy + 29);
    const cx = (gx + h) * C, cy = (gy + h2) * C, r = C * (0.45 + 0.5 * h3);
    const dark = h3 < 0.55;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, dark ? 'rgba(6,18,32,.24)' : 'rgba(120,160,180,.08)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  }
  // a light depth tint, the floors already carry each zone's colour: darker toward the Citadel
  const R = R_MID * 1.75;
  const ring = ctx.createRadialGradient(CENTER, CENTER, 0, CENTER, CENTER, R);
  ring.addColorStop(0, 'rgba(18,8,48,.34)');
  ring.addColorStop(R_DEAD / R, 'rgba(16,10,50,.26)');
  ring.addColorStop((R_CORE * 0.92) / R, 'rgba(8,16,52,.16)');
  ring.addColorStop((R_MID * 1.08) / R, 'rgba(4,30,60,.06)');
  ring.addColorStop(1, 'rgba(4,30,60,0)');
  ctx.fillStyle = ring; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  // the Abysmal Core's faint violet glow, from the Citadel's plasma
  const glow = ctx.createRadialGradient(CENTER, CENTER, 0, CENTER, CENTER, R_CORE);
  glow.addColorStop(0, 'rgba(168,85,247,.16)'); glow.addColorStop(0.6, 'rgba(99,102,241,.06)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow; ctx.fillRect(CENTER - R_CORE, CENTER - R_CORE, 2 * R_CORE, 2 * R_CORE);
}

// ---------------- Biomes (Art Batch 24, integrated Dec 2026) ----------------
/**
 * Each biome is a region of the floor, not a disc: its painted tile spreads well past the field's rim (`REACH` × r,
 * two to three times the old area) along an irregular, domain-warped outline drawn out along its ring, fading into
 * the depth zone's floor over a wide, uneven margin with patches of plain floor showing through. Its palette tints
 * the seabed a little further still, so the ground grades into the biome instead of stopping at an edge.
 *
 * Everything that depends only on the geometry is worked out once per field, the first time it comes into view: a
 * grid of "how far inside the region" values (`shape`), and from it two small canvases, the floor's alpha mask and
 * the colour tint. A repaint of the floor canvas (only when the camera leaves the painted area or changes zoom, never
 * per frame) lays the tile into an off-screen canvas, cuts it with the mask in one composite, and draws that and the
 * tint once per field in view. Props are pre-lit sprites (see bakedProp) placed once per field.
 */
/** The charted grid's side (world units). */
const SIZE = CENTER * 2;
export const REACH: Record<BiomeId, number> = { depths: 1.55, volcanic: 1.6, rift: 1.7, empire: 1.7, graveyard: 1.8, forest: 1.8 };
/** The tint each biome gives the seabed: colour in its middle, colour toward its edge, strength. */
const TINT: Record<BiomeId, { core: [number, number, number]; edge: [number, number, number]; a: number }> = {
  forest: { core: [32, 190, 165], edge: [104, 64, 196], a: 0.2 },
  rift: { core: [2, 8, 34], edge: [12, 70, 120], a: 0.34 },
  depths: { core: [70, 10, 22], edge: [150, 32, 48], a: 0.26 },
  empire: { core: [196, 156, 64], edge: [44, 120, 108], a: 0.16 },
  graveyard: { core: [118, 66, 32], edge: [36, 74, 76], a: 0.2 },
  volcanic: { core: [18, 10, 10], edge: [214, 86, 22], a: 0.26 },
};
/** Light given off by a biome's props (added under them), or none. */
const GLOW: Partial<Record<BiomeId, [string, number]>> = {
  forest: ['94,234,212', 0.34], rift: ['56,189,248', 0.3], volcanic: ['251,146,60', 0.32], depths: ['248,72,92', 0.26], empire: ['250,204,21', 0.16],
};
/** Shape grids span ±EXT of the reach in each direction, at GRID × GRID samples. */
const GRID = 144, EXT = 1.3;
interface Region { R: number; d: Float32Array; floor?: HTMLCanvasElement | null; tint?: HTMLCanvasElement | null }
const regions = new Map<string, Region>();
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const vnoise = (x: number, y: number) => {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
/** Fractal noise, 0-1. */
const fbm = (x: number, y: number) => vnoise(x, y) * 0.5 + vnoise(x * 2.03 + 17.3, y * 2.03 - 9.1) * 0.3 + vnoise(x * 4.11 - 31.7, y * 4.11 + 5.3) * 0.2;
/** How far inside its region a field-relative point lies (0 middle, 1 the floor's outer edge), on the region's warped outline. */
export function regionDepth(f: BiomeField, u: number, v: number) {
  const ang = Math.atan2(f.y - CENTER, f.x - CENTER), c = Math.cos(ang), sn = Math.sin(ang), seed = (hash2(f.x * 0.013, f.y * 0.017) * 40) | 0;
  // Drawn out along the ring (tangent) and narrower across it, so a region follows its depth band.
  const rr = (u * c + v * sn) / 0.84, tt = (-u * sn + v * c) / 1.16;
  const wx = rr + 0.62 * (fbm(rr * 1.5 + seed, tt * 1.5) - 0.5), wy = tt + 0.62 * (fbm(rr * 1.5 - seed, tt * 1.5 + 7.7) - 0.5);
  return Math.hypot(wx, wy) * (1 + 0.42 * (fbm(wx * 2.7 + seed * 2, wy * 2.7) - 0.5));
}
function region(f: BiomeField): Region {
  let g = regions.get(f.id);
  if (g) return g;
  const d = new Float32Array(GRID * GRID);
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) d[j * GRID + i] = regionDepth(f, ((i + 0.5) / GRID * 2 - 1) * EXT, ((j + 0.5) / GRID * 2 - 1) * EXT);
  g = { R: f.r * REACH[f.biome], d };
  regions.set(f.id, g);
  return g;
}
/** The region depth at a world point (nearest grid sample), or 9 outside the grid. */
function depthAt(f: BiomeField, g: Region, x: number, y: number) {
  const i = Math.floor((((x - f.x) / g.R / EXT + 1) / 2) * GRID), j = Math.floor((((y - f.y) / g.R / EXT + 1) / 2) * GRID);
  return i < 0 || j < 0 || i >= GRID || j >= GRID ? 9 : g.d[j * GRID + i];
}
/** Floor opacity at a region depth: full in the middle (a little mottled), fading over the outer half. */
const floorAlpha = (d: number, mottle: number) => (1 - smooth(0.46, 1, d)) * (0.8 + 0.2 * mottle);
function regionCanvases(f: BiomeField, g: Region) {
  if (g.floor !== undefined) return;
  const fl = offCanvas(), ti = offCanvas(), fc = fl?.getContext('2d'), tc = ti?.getContext('2d');
  if (!fl || !ti || !fc || !tc) { g.floor = g.tint = null; return; }
  fl.width = fl.height = ti.width = ti.height = GRID;
  const fi = fc.createImageData(GRID, GRID), tim = tc.createImageData(GRID, GRID), T = TINT[f.biome];
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const n = j * GRID + i, dd = g.d[n], u = i / GRID * 6, v = j / GRID * 6;
    fi.data[n * 4 + 3] = Math.round(floorAlpha(dd, fbm(u + f.x * 0.001, v)) * 255);
    const m = smooth(0.15, 0.95, dd), o = n * 4;
    tim.data[o] = T.core[0] + (T.edge[0] - T.core[0]) * m; tim.data[o + 1] = T.core[1] + (T.edge[1] - T.core[1]) * m; tim.data[o + 2] = T.core[2] + (T.edge[2] - T.core[2]) * m;
    tim.data[o + 3] = Math.round(T.a * (1 - smooth(0.55, 1.25, dd)) * 255);
  }
  fc.putImageData(fi, 0, 0); tc.putImageData(tim, 0, 0);
  g.floor = fl; g.tint = ti;
}
let fieldCv: HTMLCanvasElement | null = null;
/** Opacity of a biome's floor in its middle, to match its biome (the edge fades to nothing). */
const fieldCore = (top: number) => 1 - (1 - 0.8 * top) * (1 - 0.055 * top) ** 7;
/** Outer fields first, so the deeper biomes lie over their neighbours where two regions meet. */
const FIELDS_BY_RING = [...BIOME_FIELDS].sort((a, b) => Math.hypot(b.x - CENTER, b.y - CENTER) - Math.hypot(a.x - CENTER, a.y - CENTER));
const inView = (f: BiomeField, e: number, x0: number, y0: number, x1: number, y1: number) => !(f.x + e < x0 || f.x - e > x1 || f.y + e < y0 || f.y - e > y1);
function biomeFloors(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const m = ctx.getTransform(), W = ctx.canvas.width, H = ctx.canvas.height;
  for (const f of FIELDS_BY_RING) {
    const R = f.r * REACH[f.biome], e = R * EXT;
    if (!inView(f, e, x0, y0, x1, y1)) continue;
    const im = pic(`biome_${f.biome}`); if (!im) continue;
    const g = region(f); regionCanvases(f, g); if (!g.floor || !g.tint) continue;
    // The region's square in the floor canvas's pixels, cut to the canvas.
    const fx0 = m.a * (f.x - e) + m.e, fy0 = m.d * (f.y - e) + m.f, fs = m.a * 2 * e;
    const dx0 = Math.max(0, Math.floor(fx0)), dy0 = Math.max(0, Math.floor(fy0));
    const dx1 = Math.min(W, Math.ceil(fx0 + fs)), dy1 = Math.min(H, Math.ceil(fy0 + fs));
    if (dx1 <= dx0 || dy1 <= dy0) continue;
    const cv = fieldCv ?? (fieldCv = offCanvas()), fc = cv?.getContext('2d'); if (!cv || !fc) return;
    if (cv.width < dx1 - dx0 || cv.height < dy1 - dy0) { cv.width = Math.max(cv.width, dx1 - dx0); cv.height = Math.max(cv.height, dy1 - dy0); }
    fc.setTransform(1, 0, 0, 1, 0, 0); fc.globalCompositeOperation = 'source-over'; fc.globalAlpha = 1;
    fc.clearRect(0, 0, dx1 - dx0, dy1 - dy0);
    fc.setTransform(m.a, 0, 0, m.d, m.e - dx0, m.f - dy0);
    fc.imageSmoothingEnabled = true; fc.imageSmoothingQuality = 'medium';
    floorFill(fc, im, Math.max(x0, f.x - e), Math.max(y0, f.y - e), Math.min(x1, f.x + e), Math.min(y1, f.y + e));
    fc.setTransform(1, 0, 0, 1, 0, 0); fc.globalCompositeOperation = 'destination-in';
    fc.drawImage(g.floor, fx0 - dx0, fy0 - dy0, fs, fs);
    fc.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = fieldCore(BIOME_BY_ID[f.biome].floor);
    ctx.drawImage(cv, 0, 0, dx1 - dx0, dy1 - dy0, dx0, dy0, dx1 - dx0, dy1 - dy0);
    ctx.globalAlpha = 1; ctx.drawImage(g.tint, fx0, fy0, fs, fs);
    ctx.restore();
    groundMarks(ctx, f, g);
  }
}
/**
 * Each biome's own ground detail, painted into the floor with it: glowing fissures in the Midnight Rift (cyan), the
 * Volcanic Fields (molten orange) and the Forbidden Depths (faint red); old paved roads edged with golden engraving
 * in the Lost Empire; drifting spores in the Forests; scattered rusted debris in the Graveyard. The lines are random
 * walks from the region's heart, worked out once per field and fading toward its edge.
 */
type Mark = { pts: number[]; fade: number[] };
const marksOf = new Map<string, Mark[]>();
const MARK_STYLE: Partial<Record<BiomeId, { n: number; glow: string; core: string; w: number; turn: number }>> = {
  rift: { n: 10, glow: '34,211,238', core: '165,243,252', w: 2.2, turn: 0.55 },
  volcanic: { n: 10, glow: '249,115,22', core: '253,224,71', w: 2.6, turn: 0.6 },
  depths: { n: 6, glow: '244,63,94', core: '254,205,211', w: 1.6, turn: 0.7 },
  empire: { n: 3, glow: '', core: '', w: 26, turn: 0.12 },
};
function marks(f: BiomeField, g: Region): Mark[] {
  let out = marksOf.get(f.id);
  if (out) return out;
  out = [];
  const st = MARK_STYLE[f.biome];
  if (st) for (let n = 0; n < st.n; n++) {
    const h = (a: number) => hash2(f.x * 0.37 + n * 17.3 + a, f.y * 0.61 - n * 5.1 + a * 3.7);
    const road = f.biome === 'empire', r0 = Math.sqrt(h(1)) * g.R * (road ? 0.3 : 0.6), a0 = h(2) * Math.PI * 2;
    let x = f.x + Math.cos(a0) * r0, y = f.y + Math.sin(a0) * r0, a = a0 + (h(3) - 0.5) * 1.6;
    // Cracks run jagged but outward (each step turns at random, then is pulled back toward the outward heading);
    // roads run long and nearly straight.
    const step = g.R * (road ? 0.06 : 0.028), pts = [x, y], fade = [1 - depthAt(f, g, x, y)];
    for (let i = 0; i < (road ? 60 : 26); i++) {
      const out = Math.atan2(y - f.y, x - f.x), turn = (h(10 + i) - 0.5) * st.turn * 2;
      a += turn + Math.atan2(Math.sin(out - a), Math.cos(out - a)) * (road ? 0.02 : 0.18);
      x += Math.cos(a) * step; y += Math.sin(a) * step;
      const d = depthAt(f, g, x, y); if (d > 0.92) break;
      pts.push(x, y); fade.push(1 - d);
    }
    if (pts.length >= 8) out.push({ pts, fade });
  }
  marksOf.set(f.id, out);
  return out;
}
function strokeMark(ctx: CanvasRenderingContext2D, m: Mark, rgb: string, a: number, w: number) {
  // in short runs, each as bright as the ground under its start
  for (let i = 0; i + 2 < m.pts.length; i += 6) {
    ctx.strokeStyle = `rgba(${rgb},${(a * Math.min(1, m.fade[i / 2] * 1.6)).toFixed(3)})`; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(m.pts[i], m.pts[i + 1]);
    for (let j = i + 2; j < Math.min(m.pts.length, i + 8); j += 2) ctx.lineTo(m.pts[j], m.pts[j + 1]);
    ctx.stroke();
  }
}
function groundMarks(ctx: CanvasRenderingContext2D, f: BiomeField, g: Region) {
  const st = MARK_STYLE[f.biome];
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (st && f.biome === 'empire') {
    for (const m of marks(f, g)) {
      strokeMark(ctx, m, '178,160,112', 0.2, st.w);
      ctx.setLineDash([7, 9]);
      for (const side of [-1, 1]) {
        const off: Mark = { pts: m.pts.map((v, i) => { const k = i - (i % 2), nx = m.pts[Math.min(k + 2, m.pts.length - 2)] - m.pts[Math.max(k - 2, 0)], ny = m.pts[Math.min(k + 3, m.pts.length - 1)] - m.pts[Math.max(k - 1, 1)], l = Math.hypot(nx, ny) || 1; return v + (i % 2 ? nx : -ny) / l * side * st.w * 0.5; }), fade: m.fade };
        strokeMark(ctx, off, '250,204,21', 0.36, 1.6);
      }
      ctx.setLineDash([]);
    }
  } else if (st) {
    ctx.globalCompositeOperation = 'lighter';
    for (const m of marks(f, g)) { strokeMark(ctx, m, st.glow, 0.05, st.w * 6); strokeMark(ctx, m, st.glow, 0.13, st.w * 2.2); strokeMark(ctx, m, st.core, 0.32, st.w * 0.6); }
  } else {
    // Spores (Forests) or debris (Graveyard): small dots placed by hash, denser in the region's heart.
    const spores = f.biome === 'forest';
    if (spores) ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 140; i++) {
      const a = hash2(f.x + i * 3.1, f.y - i * 1.9) * Math.PI * 2, r = Math.sqrt(hash2(i * 2.3, f.x)) * g.R, x = f.x + Math.cos(a) * r, y = f.y + Math.sin(a) * r;
      const d = depthAt(f, g, x, y); if (d > 0.95) continue;
      const q = hash2(x, y), k = (1 - d) * (0.5 + 0.5 * q);
      if (spores) { ctx.fillStyle = q < 0.5 ? `rgba(94,234,212,${(0.5 * k).toFixed(3)})` : `rgba(192,132,252,${(0.45 * k).toFixed(3)})`; ctx.beginPath(); ctx.arc(x, y, 1.6 + q * 2.4, 0, Math.PI * 2); ctx.fill(); }
      else { ctx.fillStyle = `rgba(${q < 0.5 ? '92,52,28' : '24,30,34'},${(0.55 * k).toFixed(3)})`; ctx.save(); ctx.translate(x, y); ctx.rotate(q * 6.3); ctx.fillRect(-3 - q * 6, -1.5, 6 + q * 12, 3 + q * 2); ctx.restore(); }
    }
  }
  ctx.restore();
}
/** Where the props of each field stand (world units), which of its three props each is, and which way it faces: worked out once. */
interface Prop { x: number; y: number; w: number; k: number; flip: boolean }
const propSpots = new Map<string, Prop[]>();
/** Points to keep clear of props (domes, vents, ruins and the Citadel), from the map. */
let propClear: { x: number; y: number; r: number }[] = [];
export function setBiomeClear(pts: { x: number; y: number; r: number }[]) {
  const key = pts.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(';');
  if (key === clearKey) return;
  clearKey = key; propClear = pts; propSpots.clear(); bed = null;
}
let clearKey = '';
/**
 * A field's props: a few set pieces in its heart (smaller than before, so the map's own objects stay the largest
 * things on the floor) and a scatter of small ones thinning out toward the region's ragged edge, where the floor fades.
 */
function spotsOf(f: BiomeField) {
  let out = propSpots.get(f.id);
  if (out) return out;
  out = [];
  // About one set piece per 0.22 km² of region and one small prop per 0.08 km² (the regions differ in size).
  const g = region(f), area = Math.PI * g.R * g.R, big = Math.max(6, Math.round(area / 220_000)), small = Math.round(area / 80_000);
  let nb = 0, ns = 0;
  for (let i = 0; i < 400 && (nb < big || ns < small); i++) {
    const a = hash2(f.x + i * 13.1, f.y - i * 7.7) * Math.PI * 2, r = Math.sqrt(hash2(f.x - i * 3.3, f.y + i * 5.9)) * g.R * 0.98;
    const x = f.x + Math.cos(a) * r, y = f.y + Math.sin(a) * r, d = depthAt(f, g, x, y), h = hash2(i * 1.7, f.y + i);
    const heart = d < 0.6;
    if (x < 30 || y < 30 || x > SIZE - 30 || y > SIZE - 30) continue; // on the charted grid only
    if (heart ? nb >= big : ns >= small) continue;
    if (h > floorAlpha(d, 0.5) + 0.12) continue; // fewer where the floor thins
    const w = heart ? (nb < 2 ? 160 + h * 50 : 100 + h * 64) : (34 + hash2(f.x + i, i * 2.9) * 46) * (1.1 - 0.4 * Math.min(1, d));
    if (propClear.some((c) => Math.hypot(c.x - x, c.y - y) < c.r + w * 0.5)) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.y - y) < (o.w + w) * 0.5)) continue;
    out.push({ x, y, w, k: 1 + Math.floor(hash2(i * 5.3, f.x) * 3), flip: hash2(f.y, i * 9.1) < 0.5 });
    if (heart) nb++; else ns++;
  }
  propSpots.set(f.id, out);
  return out;
}
const propSrc = (b: string, k: number) => `${import.meta.env.BASE_URL}sprites/biomes/${b}_prop${k}.webp`;
/** The largest a baked prop sprite is kept (px): props never draw larger than this on a phone. */
const PROP_PX = 288;
/** The props whose art stands on a square plinth of seabed. */
const PLINTH = new Set(['depths1', 'volcanic1', 'rift2', 'graveyard1', 'empire3']);
const baked = new Map<string, HTMLCanvasElement | null>();
/**
 * A prop sprite made ready for the floor, once: scaled down, its base feathered away (the art's ground plinths melt
 * into the seabed instead of standing on it like a tile), and lit like scenery: a touch darker and graded toward its
 * biome's colour, so pockets, monsters and domes, drawn at full brightness, stand out as the things to tap.
 */
function bakedProp(b: BiomeId, k: number): HTMLCanvasElement | null {
  const key = `${b}${k}`;
  if (baked.has(key)) return baked.get(key)!;
  const im = pic(`bp:${key}`, propSrc(b, k)); if (!im) return null;
  const cv = offCanvas(), c = cv?.getContext('2d');
  if (!cv || !c) { baked.set(key, null); return null; }
  const sc = Math.min(1, PROP_PX / Math.max(im.naturalWidth, im.naturalHeight));
  const W = (cv.width = Math.round(im.naturalWidth * sc)), H = (cv.height = Math.round(im.naturalHeight * sc));
  c.imageSmoothingQuality = 'high'; c.drawImage(im, 0, 0, W, H);
  c.globalCompositeOperation = 'destination-out';
  const fade = c.createLinearGradient(0, H * 0.7, 0, H);
  fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(0.55, 'rgba(0,0,0,.35)'); fade.addColorStop(1, 'rgba(0,0,0,.92)');
  c.fillStyle = fade; c.fillRect(0, H * 0.7, W, H * 0.3);
  // An oval cut-out: the corners of the art fade away. Props painted on a square plinth get a tighter one, so the
  // plinth's corners go and the piece sits on the seabed itself.
  const plinth = PLINTH.has(key), inner = plinth ? 0.5 : 0.72;
  c.globalCompositeOperation = 'destination-in';
  c.save(); c.translate(W / 2, H * 0.56); c.scale(W * (plinth ? 0.5 : 0.56), H * 0.6);
  const oval = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  oval.addColorStop(0, 'rgba(0,0,0,1)'); oval.addColorStop(inner, 'rgba(0,0,0,1)'); oval.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = oval; c.fillRect(-1, -1, 2, 2); c.restore();
  c.globalCompositeOperation = 'source-atop';
  const T = TINT[b].core;
  c.fillStyle = 'rgba(3,12,26,.1)'; c.fillRect(0, 0, W, H);
  c.fillStyle = `rgba(${T[0]},${T[1]},${T[2]},.07)`; c.fillRect(0, 0, W, H);
  c.globalCompositeOperation = 'source-over';
  baked.set(key, cv);
  return cv;
}
/** A soft contact shadow and each glowing biome's light pool: radial gradients drawn once into small sprites. */
const blobs = new Map<string, HTMLCanvasElement | null>();
function blob(key: string, rgb: string, a: number): HTMLCanvasElement | null {
  if (blobs.has(key)) return blobs.get(key)!;
  const cv = offCanvas(), c = cv?.getContext('2d');
  if (!cv || !c) { blobs.set(key, null); return null; }
  cv.width = cv.height = 96;
  const g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.45, `rgba(${rgb},${a * 0.55})`); g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g; c.fillRect(0, 0, 96, 96);
  blobs.set(key, cv);
  return cv;
}
/** The fields' props, painted onto the floor (under every map object): shadows, then light pools, then the props back to front. */
function biomeProps(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, z: number) {
  const shadow = blob('shadow', '1,6,14', 0.62);
  for (const f of BIOME_FIELDS) {
    if (!inView(f, f.r * REACH[f.biome], x0, y0, x1, y1)) continue;
    // Zoomed out, the small scatter would be specks: only the set pieces are drawn.
    const spots = spotsOf(f).filter((p) => (z >= 0.5 || p.w >= 80) && p.x + p.w > x0 && p.x - p.w < x1 && p.y + p.w > y0 && p.y - p.w * 1.2 < y1).sort((a, b) => a.y - b.y);
    if (!spots.length) continue;
    const gl = GLOW[f.biome], glow = gl ? blob(`g:${f.biome}`, gl[0], 1) : null;
    if (shadow) for (const p of spots) ctx.drawImage(shadow, p.x - p.w * 0.52, p.y - p.w * 0.16, p.w * 1.04, p.w * 0.32);
    if (glow && gl) {
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = gl[1];
      for (const p of spots) ctx.drawImage(glow, p.x - p.w * 0.85, p.y - p.w * 0.95, p.w * 1.7, p.w * 1.4);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }
    for (const p of spots) {
      const im = bakedProp(f.biome, p.k); if (!im) continue;
      const h = (p.w * im.height) / im.width;
      if (p.flip) { ctx.save(); ctx.translate(p.x, 0); ctx.scale(-1, 1); ctx.drawImage(im, -p.w / 2, p.y - h * 0.9, p.w, h); ctx.restore(); }
      else ctx.drawImage(im, p.x - p.w / 2, p.y - h * 0.9, p.w, h);
    }
  }
}
const hash2 = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
