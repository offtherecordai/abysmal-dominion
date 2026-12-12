/**
 * The Trench Map's seabed: one painted terrain, anchored to world coordinates, drawn under everything else on the map.
 *
 * It is built offline by tools/trench-terrain.py from the approved reference (assets/art/2135.png): a shelf of fine
 * blue sediment with its rim and the open trench to the south-west of the starting dome, rippled sand over the rest
 * of the 300 × 300 grid, and dark water past the map's edges. The terrain holds only seabed: domes, labels, routes
 * and controls are drawn over it by the map as before.
 *
 * Two levels of detail, both under public/terrain/:
 *   lo<i>_<j>.webp  2 × 2 half-resolution quarters. Always drawn: they are the whole picture on the zoomed-out
 *                   World Map and the placeholder under the sharp cells while those load.
 *   t<i>_<j>.webp   8 × 8 full-resolution cells (the reference's own pixel scale). Only the cells the camera can see,
 *                   plus a margin, are ever requested; the zoomed-out World Map draws none.
 * Neighbouring cells overlap by a few pixels, so no hairline shows between them at any zoom.
 *
 * It is painted into one canvas the size of the view (`.sea-bed`, under the world layer), redrawn whenever the camera
 * moves. As pictures inside the zoomed world layer, the seabed made that layer thousands of pixels across, and a phone
 * ran out of graphics memory re-drawing it mid-zoom (blank patches across the map). The canvas costs one screenful
 * at every zoom.
 */
import { STRAT_Z } from './seamap';
import { CENTER, R_CORE, R_DEAD, R_MID } from '../core/mapgeo';

/**
 * The seabed as it is drawn now (Dec 2026): one seamless tile of rocky seafloor (public/terrain/seabed.webp, stone
 * slabs, crevices, sediment and pebbles in a neutral blue-grey; made by tools/seabed_tile.py) laid across the map,
 * with a second, larger, turned copy faintly over it and broad sediment patches so no repeat shows; then tinted by
 * depth ring from The Sunken Citadel outward: the Abysmal Core deep indigo with a violet glow, the Mid-Trench deep
 * blue, the Outer Shelf lighter teal, each fading into the next. The painted terrain cells below (lo / t) are no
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

/** The seabed canvas. Goes inside `.seamap`, before `.sea-world`. */
export const seabedHtml = () => '<canvas class="sea-bed" aria-hidden="true"></canvas>';

/** Canvas pixels per CSS pixel: the painting's own detail is about one pixel per world unit, so 1.5 loses nothing. */
const RES_CAP = 1.5;
/** Most sharp cells kept decoded; past it, those far from the view are let go. */
const KEEP_CELLS = 36;
/** Pictures by file name. A load that finishes redraws the canvas. */
const pics = new Map<string, HTMLImageElement>();
function pic(name: string, src = url(name)): HTMLImageElement | null {
  let im = pics.get(name);
  if (!im) {
    im = new Image(); im.decoding = 'async';
    im.onload = () => requestRedraw();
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
let darkPainter: Painter | null = null;
export function setSeabedDark(p: Painter | null) { darkPainter = p; }
/** Repaint now with the last camera (the darkness or the glow changed). */
export function redrawSeabed() { if (last?.vp.isConnected) drawSeabed(last.vp, last.cam, last.size); }

let last: { vp: HTMLElement; cam: { x: number; y: number; z: number }; size: number } | null = null;
let queued = 0;
function requestRedraw() {
  if (queued || typeof requestAnimationFrame === 'undefined') return;
  queued = requestAnimationFrame(() => { queued = 0; if (last?.vp.isConnected) drawSeabed(last.vp, last.cam, last.size); });
}

/** Paint the seabed for this camera: the quarters, the sharp cells in view, the rim, the overlay and the dark past the grid's edge. */
export function drawSeabed(vp: HTMLElement, cam: { x: number; y: number; z: number }, size: number) {
  const cv = vp.querySelector<HTMLCanvasElement>('.sea-bed'); if (!cv) return;
  last = { vp, cam: { ...cam }, size };
  const k = Math.min(RES_CAP, globalThis.devicePixelRatio || 1), vw = vp.clientWidth, vh = vp.clientHeight;
  const W = Math.round(vw * k), H = Math.round(vh * k);
  if (!W || !H) return;
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const ctx = cv.getContext('2d', { alpha: false }); if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = TERRAIN.deep; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(k * cam.z, 0, 0, k * cam.z, k * cam.x, k * cam.y);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium';
  // The part of the world in view (world units), a little grown.
  const vx0 = -cam.x / cam.z - 40, vy0 = -cam.y / cam.z - 40, vx1 = (vw - cam.x) / cam.z + 40, vy1 = (vh - cam.y) / cam.z + 40;
  seafloor(ctx, vx0, vy0, vx1, vy1);
  if (overlay) { const im = pic(overlay.name, overlay.src); if (im) ctx.drawImage(im, overlay.x, overlay.y, overlay.w, overlay.h); }
  // Past the charted grid the water goes dark, edged by a thin cyan line.
  const far = 6000;
  ctx.fillStyle = '#0a2238e6';
  ctx.beginPath(); ctx.rect(-far, -far, size + 2 * far, size + 2 * far); ctx.rect(0, 0, size, size); ctx.fill('evenodd');
  ctx.strokeStyle = '#38bdf877'; ctx.lineWidth = 3; ctx.strokeRect(-1.5, -1.5, size + 3, size + 3);
  if (darkPainter) { ctx.save(); darkPainter(ctx); ctx.restore(); }
  drawHaze(ctx, W, H);
  // Let go of sharp cells left far behind, so a long trip across the map never holds more than a screenful or two.
  const cells = [...pics.keys()].filter((n) => n.startsWith('t'));
  if (cells.length > KEEP_CELLS) {
    const keep = new Set(cellsInView(cam, vw, vh, 1100));
    for (const n of cells) if (!keep.has(n)) { const im = pics.get(n)!; im.onload = null; im.src = ''; pics.delete(n); }
  }
}

/** Rocky seafloor over the view's world rectangle, then the depth-ring tint (see SEABED). */
function seafloor(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const im = pic('seabed');
  if (im && typeof DOMMatrix === 'function') {
    const k = SEABED.units / SEABED.tile;
    const pat = ctx.createPattern(im, 'repeat');
    if (pat) {
      pat.setTransform(new DOMMatrix().scale(k));
      ctx.fillStyle = pat; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      // a larger, turned copy, faintly, so the tile's repeat does not show
      const pat2 = ctx.createPattern(im, 'repeat');
      if (pat2) {
        pat2.setTransform(new DOMMatrix().translate(311, 157).rotate(90).scale(k * 1.53));
        ctx.globalAlpha = 0.28; ctx.fillStyle = pat2; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.globalAlpha = 1;
      }
    }
  } else { ctx.fillStyle = '#2e4e66'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); }
  // broad sediment patches, lighter and darker, placed by a hash of their cell so they never repeat
  const C = 520;
  for (let gy = Math.floor(y0 / C) - 1; gy <= Math.floor(y1 / C) + 1; gy++) for (let gx = Math.floor(x0 / C) - 1; gx <= Math.floor(x1 / C) + 1; gx++) {
    const h = hash2(gx, gy), h2 = hash2(gx + 71, gy - 13), h3 = hash2(gx - 5, gy + 29);
    const cx = (gx + h) * C, cy = (gy + h2) * C, r = C * (0.45 + 0.5 * h3);
    const dark = h3 < 0.55;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, dark ? 'rgba(6,18,32,.32)' : 'rgba(120,160,180,.12)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  }
  // depth rings, blended into each other: Outer Shelf (teal) → Mid-Trench (deep blue) → Abysmal Core (indigo)
  const R = R_MID * 1.75;
  const ring = ctx.createRadialGradient(CENTER, CENTER, 0, CENTER, CENTER, R);
  ring.addColorStop(0, 'rgba(26,10,58,.58)');
  ring.addColorStop(R_DEAD / R, 'rgba(24,12,62,.5)');
  ring.addColorStop((R_CORE * 0.92) / R, 'rgba(14,22,70,.42)');
  ring.addColorStop(((R_CORE + R_MID) / 2) / R, 'rgba(4,34,84,.34)');
  ring.addColorStop((R_MID * 1.08) / R, 'rgba(10,64,96,.2)');
  ring.addColorStop(1, 'rgba(26,104,124,.14)');
  ctx.fillStyle = ring; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  // the Abysmal Core's faint violet glow, from the Citadel's plasma
  const glow = ctx.createRadialGradient(CENTER, CENTER, 0, CENTER, CENTER, R_CORE);
  glow.addColorStop(0, 'rgba(168,85,247,.16)'); glow.addColorStop(0.6, 'rgba(99,102,241,.06)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow; ctx.fillRect(CENTER - R_CORE, CENTER - R_CORE, 2 * R_CORE, 2 * R_CORE);
}
const hash2 = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };

/** A soft elliptical patch, like CSS `radial-gradient(rx ry at cx cy, colour, transparent 70%)` on a w × h box at (x, y). */
function patch(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cx: number, cy: number, rx: number, ry: number, colour: string, edge = 0.7) {
  ctx.save(); ctx.translate(x + cx * w, y + cy * h); ctx.scale(rx * w, ry * h);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, colour); g.addColorStop(edge, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
}
/**
 * The water's mood over the seabed, in screen space: faint drifting-mist patches, a low haze and the edge vignette.
 * They were a screen-sized layer of their own over the map; painted here they cost nothing.
 */
function drawHaze(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // The mist patches sat on a box 18% larger than the view on every side.
  const bx = -0.18 * W, by = -0.18 * H, bw = 1.36 * W, bh = 1.36 * H;
  for (const [cx, cy, rx, ry, c] of [[0.3, 0.4, 0.38, 0.26, 'rgba(56,189,248,.08)'], [0.72, 0.64, 0.3, 0.22, 'rgba(34,211,238,.063)'], [0.62, 0.3, 0.34, 0.24, 'rgba(103,232,249,.063)'],
    [0.22, 0.72, 0.42, 0.28, 'rgba(59,130,246,.07)'], [0.5, 0.55, 0.5, 0.3, 'rgba(96,165,250,.047)']] as const) patch(ctx, bx, by, bw, bh, cx, cy, rx, ry, c);
  const low = ctx.createLinearGradient(0, 0, 0, H); low.addColorStop(0.72, 'rgba(5,23,48,0)'); low.addColorStop(1, 'rgba(5,23,48,.22)');
  ctx.fillStyle = low; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(0.5 * W, 0.45 * H); ctx.scale(0.9 * W, 0.8 * H);
  const v = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); v.addColorStop(0.55, 'rgba(2,10,24,0)'); v.addColorStop(1, 'rgba(2,10,24,.62)');
  ctx.fillStyle = v; ctx.fillRect(-2, -2, 4, 4); ctx.restore();
}
