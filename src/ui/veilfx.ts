/**
 * The Ghost Veil on the Trench Map: a translucent cyan-to-violet hexagonal energy dome over a veiled base.
 *
 * The dome is drawn, not painted: a honeycomb lattice is laid over a hemisphere and projected at the same
 * three-quarter angle as the base sprites (the rim is an ellipse half as tall as it is wide). Only the side of the
 * hemisphere that faces the camera is drawn, and every line is cut off at the rim, so the pattern stops exactly
 * where the dome meets the seabed and nothing is drawn under the base.
 *
 * Layers, back to front, inside a map object (`.sea-obj.veiled`):
 *   .gv-back   behind the base sprite: the rim ellipse on the seabed (the far half shows behind the base)
 *   <img>      the base sprite
 *   .gv-front  over the sprite: glass tint (plain alpha), the hex lattice and energy veins (screen-blended so the
 *              lines stay bright over the dark hull), ripple rings sliding down the dome, the near half of the rim
 *              and a few sparks. Everything that moves animates opacity or transform only.
 *
 * Painted art is drop-in: put a transparent PNG of the dome, cropped to its outline (4:3, rim at the bottom edge),
 * at public/sprites/map/ghost_veil.png and it replaces the drawn lattice and veins with no code change.
 */
import { VEIL_ART, hasArt } from './art';
import { sprite } from './html';

export { VEIL_ART };

/** Lattice space: hemisphere radius, rim flattening (sine of the camera's elevation) and the drawing's size. */
const R = 200, K = 0.5, C = Math.sqrt(1 - K * K);
const W = R * 2, H = R * (1 + K), CX = R, CY = R;
/** Hexagon circumradius on the unrolled dome. */
const HEX = 31;

interface P3 { u: number; v: number; ok: boolean }
/** A point of the unrolled lattice (azimuthal about the zenith) onto the dome, then onto the screen. */
function onDome(px: number, py: number): P3 {
  const r = Math.hypot(px, py), th = r / R, a = Math.atan2(py, px);
  const x = R * Math.sin(th) * Math.cos(a), y = R * Math.sin(th) * Math.sin(a), z = R * Math.cos(th);
  // Visible: above the seabed and on the side of the dome that faces the camera.
  return { u: CX + x, v: CY - (y * K + z * C), ok: th <= Math.PI / 2 && z * K - y * C >= 0 };
}
const f1 = (n: number) => n.toFixed(1);

/** The part of the lattice edge a→b that can be seen, as a polyline. */
function edgeLine(a: [number, number], b: [number, number]): string {
  const N = 4, at = (t: number) => onDome(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
  /** Where visibility flips between t0 (seen) and t1 (hidden). */
  const cut = (t0: number, t1: number) => { for (let i = 0; i < 9; i++) { const m = (t0 + t1) / 2; if (at(m).ok) t0 = m; else t1 = m; } return at(t0); };
  let d = '', open = false;
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N, p0 = at(t0), p1 = at(t1);
    if (p0.ok && p1.ok) { d += `${open ? '' : `M${f1(p0.u)} ${f1(p0.v)}`}L${f1(p1.u)} ${f1(p1.v)}`; open = true; continue; }
    if (p0.ok) { const c = cut(t0, t1); d += `${open ? '' : `M${f1(p0.u)} ${f1(p0.v)}`}L${f1(c.u)} ${f1(c.v)}`; }
    else if (p1.ok) { const c = cut(t1, t0); d += `M${f1(c.u)} ${f1(c.v)}L${f1(p1.u)} ${f1(p1.v)}`; open = true; continue; }
    open = false;
  }
  return d;
}

interface Lattice { lines: string; nodes: string; veins: string[] }
let lattice: Lattice | null = null;
function buildLattice(): Lattice {
  // Pointy-top hexagons covering the unrolled dome (a disc of radius R·π/2).
  const reach = (R * Math.PI) / 2 + HEX, dx = Math.sqrt(3) * HEX, dy = 1.5 * HEX;
  const key = (p: [number, number]) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;
  const verts = new Map<string, [number, number]>(), edges = new Map<string, [string, string]>();
  for (let row = -Math.ceil(reach / dy); row <= Math.ceil(reach / dy); row++) {
    for (let col = -Math.ceil(reach / dx) - 1; col <= Math.ceil(reach / dx) + 1; col++) {
      // Offset so a vertex, not a cell centre, sits on the zenith: the crown reads as a three-way junction.
      const cx = col * dx + (row & 1 ? dx / 2 : 0), cy = row * dy + HEX;
      if (Math.hypot(cx, cy) > reach + HEX) continue;
      const ring: string[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i + Math.PI / 6, p: [number, number] = [cx + HEX * Math.cos(a), cy + HEX * Math.sin(a)];
        const k = key(p); if (!verts.has(k)) verts.set(k, p); ring.push(k);
      }
      for (let i = 0; i < 6; i++) { const a = ring[i], b = ring[(i + 1) % 6]; edges.set(a < b ? `${a}|${b}` : `${b}|${a}`, [a, b]); }
    }
  }
  let lines = '';
  const links = new Map<string, string[]>();
  for (const [a, b] of edges.values()) {
    const d = edgeLine(verts.get(a)!, verts.get(b)!);
    if (!d) continue;
    lines += d;
    const pa = onDome(...verts.get(a)!), pb = onDome(...verts.get(b)!);
    if (pa.ok && pb.ok) { (links.get(a) ?? links.set(a, []).get(a)!).push(b); (links.get(b) ?? links.set(b, []).get(b)!).push(a); }
  }
  let nodes = '';
  for (const k of links.keys()) { const p = onDome(...verts.get(k)!); nodes += `<circle cx="${f1(p.u)}" cy="${f1(p.v)}" r="1.4"/>`; }

  // Energy veins: jagged runs along the honeycomb's own edges, like the arcs crawling over the dome.
  let seed = 0x9e3779b9;
  const rnd = () => { seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x7f4a7c15) >>> 0; return seed / 4294967296; };
  const starts = [...links.keys()].sort();
  const walk = (from: string, steps: number, lean: number): string => {
    let cur = from, prev = '', d = '';
    const seen = new Set([cur]);
    for (let i = 0; i < steps; i++) {
      const p = verts.get(cur)!;
      const opts = (links.get(cur) ?? []).filter((n) => n !== prev && !seen.has(n));
      if (!opts.length) break;
      // Prefer the neighbour that keeps heading the way this vein leans (a rough direction on the unrolled dome).
      opts.sort((m, n) => { const pm = verts.get(m)!, pn = verts.get(n)!; return (Math.cos(lean) * (pn[0] - p[0]) + Math.sin(lean) * (pn[1] - p[1])) - (Math.cos(lean) * (pm[0] - p[0]) + Math.sin(lean) * (pm[1] - p[1])); });
      const next = opts[rnd() < 0.72 ? 0 : Math.min(opts.length - 1, 1)];
      const seg = edgeLine(p, verts.get(next)!);
      d += d ? seg.replace(/^M[^L]+/, '') : seg;
      prev = cur; cur = next; seen.add(cur);
    }
    return d;
  };
  const veins: string[] = [];
  for (let set = 0; set < 2; set++) {
    let d = '';
    for (let i = 0; i < 4; i++) d += walk(starts[Math.floor(rnd() * starts.length)], 7 + Math.floor(rnd() * 6), rnd() * Math.PI * 2);
    veins.push(d);
  }
  return { lines, nodes, veins };
}

const svg = (body: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${body}</svg>`)}")`;

let installed: 'drawn' | 'art' | null = null;
/**
 * Give the dome its artwork (once, and again if the painted sprite turns up): a style rule carrying the lattice and
 * the two vein sets as images, so the map's HTML stays small however often it is rebuilt.
 */
export function installVeilArt() {
  if (typeof document === 'undefined') return;
  const want = hasArt(VEIL_ART) ? 'art' : 'drawn';
  if (installed === want) return;
  installed = want;
  let css: string;
  if (want === 'art') css = `.gv-hex{background-image:url("${sprite(VEIL_ART)}")}.gv-vein{display:none}`;
  else {
    const l = (lattice ??= buildLattice());
    const grad = `<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${W * 0.15}" y1="0" x2="${W * 0.85}" y2="${H}"><stop offset="0" stop-color="#a5f3fc"/><stop offset=".42" stop-color="#22d3ee"/><stop offset=".74" stop-color="#818cf8"/><stop offset="1" stop-color="#a78bfa"/></linearGradient></defs>`;
    const hex = svg(`${grad}<g fill="none" stroke="url(#g)" stroke-linecap="round" stroke-linejoin="round"><path d="${l.lines}" stroke-width="5" opacity=".2"/><path d="${l.lines}" stroke-width="1.6" opacity=".95"/></g><g fill="#e0f7ff" opacity=".85">${l.nodes}</g>`);
    const vein = (d: string) => svg(`<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="#8b5cf6" stroke-width="9" opacity=".32"/><path d="${d}" stroke="#c4b5fd" stroke-width="3"/><path d="${d}" stroke="#f5f3ff" stroke-width="1"/></g>`);
    css = `.gv-hex{background-image:${hex}}.gv-vein.a{background-image:${vein(l.veins[0])}}.gv-vein.b{background-image:${vein(l.veins[1])}}`;
  }
  let el = document.getElementById('gv-art') as HTMLStyleElement | null;
  if (!el) { el = document.createElement('style'); el.id = 'gv-art'; document.head.appendChild(el); }
  el.textContent = css;
}

/** Where a base sprite's footprint sits, as fractions of its drawn width: the dome's centre height and its radius. */
export interface VeilFit { cy: number; r: number }
export const VEIL_FIT: Record<'home' | 'rival', VeilFit> = { home: { cy: 0.63, r: 0.64 }, rival: { cy: 0.5, r: 0.66 } };

/** Sparks at fixed spots on the near face of the dome (percent of the dome's box), each on its own beat. */
const SPARKS: [number, number, number][] = [[22, 52, 0], [37, 24, 1.1], [58, 15, 2.3], [74, 38, 0.6], [84, 62, 1.7], [48, 70, 2.9], [14, 74, 3.4]];

/**
 * The two halves of the dome for a map object `width` world units wide. `back` goes before the sprite's <img>,
 * `front` after it. Hook: add the `veiled` class to the object and drop these in.
 */
export function veilDome(width: number, fit: VeilFit): { back: string; front: string } {
  const r = fit.r * width, box = `left:50%;top:${((fit.cy * width) - r).toFixed(1)}px;width:${(r * 2).toFixed(1)}px`;
  const sparks = SPARKS.map(([x, y, d]) => `<i class="gv-spark" style="left:${x}%;top:${y}%;animation-delay:-${d}s"></i>`).join('');
  return {
    back: `<span class="gv gv-back" style="${box}" aria-hidden="true"><i class="gv-rim"></i></span>`,
    front: `<span class="gv gv-front" style="${box}" aria-hidden="true"><i class="gv-glass"></i><i class="gv-hex"></i><i class="gv-vein a"></i><i class="gv-vein b"></i><i class="gv-ring"></i><i class="gv-ring r2"></i><i class="gv-rim near"></i>${sparks}</span>`,
  };
}

/** The Ghost Veil glyph: a small spectral dome of hexagons (cyan outline, violet lattice). */
export const veilIcon = (cls = '') => `<svg class="gv-ico ${cls}" viewBox="0 0 32 24" aria-hidden="true"><path class="d" d="M3 17a13 13 0 0 1 26 0a13 4.5 0 0 1-26 0z"/><path class="h" d="M16 8.3l3.6 2.1v4.2L16 16.7l-3.6-2.1v-4.2zM16 8.3V4M19.6 10.4l4.9-3.2M19.6 14.6l6.6 5M12.4 10.4 7.5 7.2M12.4 14.6l-6.6 5M16 16.7v4.8"/><path class="r" d="M3 17a13 4.5 0 0 0 26 0"/></svg>`;
