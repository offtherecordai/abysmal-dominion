/**
 * The Trench Map's seabed: one painted terrain, anchored to world coordinates, drawn under everything else on the map.
 *
 * It is built offline by tools/trench-terrain.py from the approved reference (assets/art/2135.png): a shelf of fine
 * blue sediment with its rim and the open trench to the south-west of the starting dome, rippled sand over the rest
 * of the 300 × 300 grid, and dark water past the map's edges. The terrain holds only seabed: domes, labels, routes
 * and controls are drawn over it by the map as before.
 *
 * Two levels of detail, both under public/terrain/:
 *   lo<i>_<j>.webp  2 × 2 half-resolution quarters. Always in the page: they are the whole picture on the zoomed-out
 *                   World Map and the placeholder under the sharp tiles while those load.
 *   t<i>_<j>.webp   8 × 8 full-resolution tiles (the reference's own pixel scale). Only the tiles the camera can see,
 *                   plus a margin, are ever requested; the zoomed-out World Map hides them all.
 * Neighbouring tiles overlap by a few pixels, so no hairline shows between them at any zoom.
 */
import { STRAT_Z } from './seamap';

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
const f1 = (v: number) => v.toFixed(1);

/** Tiles asked for so far this session: a re-render puts them straight back instead of waiting for the camera. */
const wanted = new Set<string>();

/** The terrain layer, sized and placed in world units. Goes first inside `.sea-world`. */
export function terrainHtml(): string {
  const u = TERRAIN.unitsPerPixel, span = TERRAIN.size * u;
  const lo: string[] = [], hi: string[] = [];
  for (let j = 0; j < TERRAIN.loCount; j++) for (let i = 0; i < TERRAIN.loCount; i++) {
    const w = TERRAIN.loTile * 2 * u;
    lo.push(`<img src="${url(`lo${i}_${j}`)}" alt="" draggable="false" decoding="async" style="left:${f1(i * TERRAIN.loStride * 2 * u)}px;top:${f1(j * TERRAIN.loStride * 2 * u)}px;width:${f1(w)}px;height:${f1(w)}px">`);
  }
  for (let j = 0; j < TERRAIN.count; j++) for (let i = 0; i < TERRAIN.count; i++) {
    const key = `t${i}_${j}`, w = TERRAIN.tile * u, x = i * TERRAIN.stride * u, y = j * TERRAIN.stride * u;
    hi.push(`<img ${wanted.has(key) ? `src="${url(key)}"` : `data-tile="${key}"`} data-x="${f1(x)}" data-y="${f1(y)}" alt="" draggable="false" decoding="async" style="left:${f1(x)}px;top:${f1(y)}px;width:${f1(w)}px;height:${f1(w)}px">`);
  }
  return `<div class="sea-terrain" aria-hidden="true" style="left:${f1(TERRAIN.x0)}px;top:${f1(TERRAIN.y0)}px;width:${f1(span)}px;height:${f1(span)}px"><div class="st-lo">${lo.join('')}</div><div class="st-hi">${hi.join('')}</div></div><img class="sea-rim" src="${url('rim')}" alt="" aria-hidden="true" draggable="false" decoding="async" style="left:${-RIM.reach}px;top:${-RIM.reach}px;width:${RIM.grid + 2 * RIM.reach}px;height:${RIM.grid + 2 * RIM.reach}px">`;
}

/** Which full-resolution tiles a camera needs: those touching the view, grown by `margin` world units. */
export function tilesInView(cam: { x: number; y: number; z: number }, vw: number, vh: number, margin = 260): string[] {
  if (cam.z < STRAT_Z) return [];
  const u = TERRAIN.unitsPerPixel, w = TERRAIN.tile * u, s = TERRAIN.stride * u;
  const x0 = -cam.x / cam.z - margin - TERRAIN.x0, y0 = -cam.y / cam.z - margin - TERRAIN.y0;
  const x1 = (vw - cam.x) / cam.z + margin - TERRAIN.x0, y1 = (vh - cam.y) / cam.z + margin - TERRAIN.y0;
  const lo = (v: number) => Math.max(0, Math.ceil((v - w) / s)), hi = (v: number) => Math.min(TERRAIN.count - 1, Math.floor(v / s));
  const out: string[] = [];
  for (let j = lo(y0); j <= hi(y1); j++) for (let i = lo(x0); i <= hi(x1); i++) out.push(`t${i}_${j}`);
  return out;
}

let lastNeed = '';
/**
 * Call whenever the camera moves: starts loading the sharp tiles that have come into view, and lets go of the ones
 * left far behind, so a long trip across the map never holds more than a screenful or two of them.
 */
export function syncTerrain(vp: HTMLElement, cam: { x: number; y: number; z: number }) {
  const host = vp.querySelector<HTMLElement>('.st-hi'); if (!host) return;
  const need = tilesInView(cam, vp.clientWidth, vp.clientHeight);
  if (!need.length) return;
  const sig = need.join(' ');
  const fresh = sig !== lastNeed; lastNeed = sig;
  for (const key of need) {
    if (wanted.has(key) && !host.querySelector(`img[data-tile="${key}"]`)) continue;
    wanted.add(key);
    const img = host.querySelector<HTMLImageElement>(`img[data-tile="${key}"]`);
    if (img) { img.src = url(key); img.removeAttribute('data-tile'); }
  }
  if (!fresh || wanted.size <= need.length) return;
  const keep = new Set(tilesInView(cam, vp.clientWidth, vp.clientHeight, 1100));
  for (const key of [...wanted]) {
    if (keep.has(key)) continue;
    wanted.delete(key);
    const img = host.querySelector<HTMLImageElement>(`img[src$="/${key}.webp"]`);
    if (img) { img.removeAttribute('src'); img.dataset.tile = key; }
  }
}
