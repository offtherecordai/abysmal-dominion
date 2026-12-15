/**
 * ANIMATED DOME SKINS. Every dome skin painting can wear a light canvas overlay that brings it to life: a spinning
 * sonar mast, breathing reactor and bioluminescent glows, rising bubbles and embers, sweeping searchlights, orbiting
 * void rings. The overlay is a <canvas class="sk-fx"> laid over the painting (it reaches a little past it, so bubbles
 * and beams can leave the dome); one shared requestAnimationFrame loop draws every overlay on screen.
 *
 * Cheap by design: particles are worked out from the clock (no arrays to update), glows are one cached sprite drawn
 * with additive blending, and a canvas is only drawn while it is on screen (IntersectionObserver). When the app is
 * hidden, in Battery Saver (Settings → Graphics) or the device asks for reduced motion, every overlay is drawn once,
 * still, and the loop sleeps.
 */
import { batterySaver, dprCap } from '../utils/gfx';
import { sprite } from './html';
import type { DomeSkin } from '../data/dome';

/** How far the overlay reaches past the painting, as fractions of the painting's width (sides) and height (top/bottom). */
const PAD = { x: 0.22, t: 0.45, b: 0.08 };

const ANCHORS: Record<string, Record<string, number[][]>> = {
  standard_issue: { radar: [[0.766, 0.146]], core: [[0.5, 0.413]], vents: [[0.713, 0.619], [0.146, 0.551], [0.854, 0.396], [0.192, 0.12]], beacons: [[0.208, 0.03], [0.747, 0.017], [0.854, 0.378]] },
  leviathan_bone: { glow: [[0.575, 0.526]], nodes: [[0.238, 0.628], [0.815, 0.542], [0.575, 0.778], [0.394, 0.463]], spores: [[0.167, 0.305], [0.944, 0.542], [0.329, 0.817], [0.685, 0.857], [0.575, 0.352]] },
  abyssal_ember: { fissures: [[0.5, 0.205], [0.322, 0.361], [0.686, 0.361], [0.5, 0.51], [0.253, 0.633], [0.754, 0.633], [0.5, 0.749], [0.39, 0.848], [0.617, 0.848]], vents: [[0.143, 0.254], [0.864, 0.246], [0.682, 0.031], [0.631, 0.551]] },
  glacier_tide: { core: [[0.501, 0.41]], glints: [[0.092, 0.529], [0.883, 0.529], [0.501, 0.687], [0.346, 0.215], [0.656, 0.215], [0.453, 0.35]] },
  sovereign_pearl_crown: { apex: [[0.498, 0.123]], spires: [[0.344, 0.156], [0.651, 0.156], [0.275, 0.225], [0.724, 0.225]], pearls: [[0.323, 0.485], [0.651, 0.47], [0.741, 0.375], [0.093, 0.653], [0.311, 0.766], [0.886, 0.558], [0.647, 0.58], [0.494, 0.47]], pennants: [[0.395, 0.518, 0.441, 0.598], [0.57, 0.518, 0.615, 0.598], [0.607, 0.759, 0.656, 0.879], [0.935, 0.682, 0.984, 0.821]] },
  magma_core_eclipse: { core: [[0.5, 0.565]], ring: [[0.5, 0.332, 0.31, 0.199]] },
  abyssal_citadel: { radar: [[0.389, 0.099]], dish: [[0.631, 0.185]], lights: [[0.319, 0.408], [0.698, 0.408]], beacons: [[0.963, 0.663], [0.762, 0.609], [0.29, 0.609], [0.483, 0.853], [0.541, 0.853], [0.04, 0.666]], vents: [[0.523, 0.551], [0.582, 0.551], [0.517, 0.142]] },
  leviathan_bastion: { nodes: [[0.248, 0.498], [0.363, 0.53], [0.565, 0.645], [0.718, 0.494], [0.749, 0.704], [0.867, 0.645], [0.808, 0.399], [0.301, 0.692]], exhausts: [[0.086, 0.384], [0.951, 0.407], [0.612, 0.067]] },
  // The Creator's Citadel (one of one): fractions of its painting (assets/art/creators_citadel_cutout_master.png).
  creators_citadel: { halo: [[0.475, -0.03]], apex: [[0.472, 0.012]], dome: [[0.418, 0.189]], gate: [[0.555, 0.488]], aura: [[0.511, 0.923]],
    pennants: [[0.652, 0.102, 0.765, 0.367], [0.132, 0.367, 0.176, 0.523], [0.822, 0.345, 0.874, 0.514], [0.053, 0.349, 0.077, 0.449], [0.932, 0.341, 0.959, 0.445], [0.184, 0.645, 0.22, 0.784]],
    falls: [[0.136, 0.766, 0.16, 0.884], [0.257, 0.844, 0.281, 0.918], [0.761, 0.805, 0.785, 0.91], [0.85, 0.784, 0.874, 0.884]],
    crystals: [[0.035, 0.671], [0.099, 0.901], [0.709, 0.866], [0.906, 0.523], [0.325, 0.91], [0.927, 0.84]] },
  void_spire: { rings: [[0.278, 0.133, 0.064, 0.021], [0.504, 0.072, 0.06, 0.019], [0.128, 0.378, 0.064, 0.021], [0.88, 0.378, 0.064, 0.021], [0.504, 0.636, 0.06, 0.019]], crystals: [[0.297, 0.058], [0.7, 0.096], [0.15, 0.302], [0.858, 0.302], [0.504, 0.538], [0.504, 0.096], [0.433, 0.839], [0.591, 0.839]] },
};

export const skinArtUrl = (sk: DomeSkin, thumb = false) => (sk.art ? sprite(`skins/${sk.art.file}${thumb ? '_thumb' : ''}.webp`) : '');
/** Width factor for a painting on the Trench Map, so tall and wide domes take a similar footprint. */
export const skinMapScale = (sk: DomeSkin) => (sk.art ? Math.min(1.05, Math.max(0.8, Math.sqrt(sk.art.w / sk.art.h / 1.27))) : 1);
/** The overlay canvas (and the box that sizes it to the painting), to sit right after the painting's <img>. */
export function skinFxLayer(sk: DomeSkin): string {
  if (!sk.art) return '';
  return `<span class="sk-host" style="aspect-ratio:${sk.art.w}/${sk.art.h}" aria-hidden="true"><canvas class="sk-fx" data-skfx="${sk.art.file}" data-src="${skinArtUrl(sk)}" style="left:${-PAD.x * 100}%;top:${-PAD.t * 100}%;width:${(1 + 2 * PAD.x) * 100}%;height:${(1 + PAD.t + PAD.b) * 100}%"></canvas></span>`;
}
/** The painting with its overlay, for the Shop preview and the Commander profile. */
export function skinStage(sk: DomeSkin, cls = ''): string {
  if (!sk.art) return '';
  return `<span class="sk-stage${cls ? ` ${cls}` : ''}"><img src="${skinArtUrl(sk)}" alt="${sk.name}" draggable="false">${skinFxLayer(sk)}</span>`;
}

// ---------------- drawing helpers ----------------
type Ctx = CanvasRenderingContext2D;
interface Box { x: number; y: number; w: number; h: number; s: number; img: HTMLImageElement | null }
const GLOWS = new Map<string, HTMLCanvasElement>();
/** A soft round glow in one colour, made once and drawn scaled. */
function glowSprite(color: string): HTMLCanvasElement {
  let c = GLOWS.get(color);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, color); gr.addColorStop(0.35, `${color}88`); gr.addColorStop(1, `${color}00`);
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); GLOWS.set(color, c);
  }
  return c;
}
function glow(c: Ctx, x: number, y: number, r: number, color: string, a: number) {
  if (a <= 0.01 || r <= 0) return;
  c.globalAlpha = Math.min(1, a); c.drawImage(glowSprite(color), x - r, y - r, r * 2, r * 2);
}
/** A hash in 0..1 for particle i (stable, so particles need no stored state). */
const hash = (i: number, k = 1) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
const P = (b: Box, a: number[]) => [b.x + a[0] * b.w, b.y + a[1] * b.h] as const;
function bubble(c: Ctx, x: number, y: number, r: number, a: number) {
  c.globalAlpha = a; c.strokeStyle = '#e0faff'; c.lineWidth = Math.max(0.6, r * 0.35);
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
  c.globalAlpha = a * 0.8; c.fillStyle = '#ffffff'; c.fillRect(x - r * 0.45, y - r * 0.55, r * 0.35, r * 0.35);
}
/** Bubbles rising from a vent: n of them, each taking `period` seconds to climb `rise` px. */
function bubbles(c: Ctx, b: Box, t: number, at: number[], n: number, period: number, rise: number, seed: number) {
  const [vx, vy] = P(b, at);
  for (let i = 0; i < n; i++) {
    const p = (t / period + i / n + hash(i, seed) * 0.3) % 1, r = (0.9 + hash(i, seed + 1) * 1.3) * b.s * (0.7 + p * 0.5);
    bubble(c, vx + Math.sin(p * 9 + i * 2) * 3 * b.s + (hash(i, seed + 2) - 0.5) * 6 * b.s, vy - p * rise * b.s, r, (p < 0.15 ? p / 0.15 : 1 - p) * 0.75);
  }
}
/** A four-point sparkle. */
function star(c: Ctx, x: number, y: number, r: number, color: string, a: number) {
  if (a <= 0.02) return;
  c.globalAlpha = a; c.fillStyle = color; c.beginPath();
  c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r); c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r);
  c.fill(); glow(c, x, y, r * 1.4, color, a * 0.6);
}
/** Motes drifting through the overlay: n of them in the box (fractions), each its own speed and twinkle. */
function motes(c: Ctx, b: Box, t: number, n: number, color: string, area: [number, number, number, number], rise: number, size: number, seed: number) {
  for (let i = 0; i < n; i++) {
    const p = (t * (0.05 + hash(i, seed) * 0.07) + hash(i, seed + 3)) % 1;
    const x = b.x + (area[0] + hash(i, seed + 1) * (area[2] - area[0])) * b.w + Math.sin(t * 0.8 + i) * 5 * b.s;
    const y = b.y + (area[1] + (area[3] - area[1]) * (rise > 0 ? 1 - p : p)) * b.h;
    const tw = 0.5 + 0.5 * Math.sin(t * (2 + hash(i, seed + 4) * 3) + i * 1.7);
    glow(c, x, y, size * b.s * (1.6 + tw), color, (p < 0.1 ? p / 0.1 : p > 0.85 ? (1 - p) / 0.15 : 1) * (0.35 + 0.55 * tw));
  }
}
/** A rotating dish / sonar bar seen in 3/4 view. */
function dish(c: Ctx, x: number, y: number, r: number, ang: number, color: string) {
  const cx = Math.cos(ang), sx = Math.sin(ang);
  c.save(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.9; c.strokeStyle = '#1e293b'; c.lineWidth = r * 0.5; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x - cx * r, y - sx * r * 0.42); c.lineTo(x + cx * r, y + sx * r * 0.42); c.stroke();
  c.strokeStyle = '#cbd5e1'; c.lineWidth = r * 0.26;
  c.beginPath(); c.moveTo(x - cx * r, y - sx * r * 0.42); c.lineTo(x + cx * r, y + sx * r * 0.42); c.stroke();
  c.restore();
  glow(c, x + cx * r, y + sx * r * 0.42, r * 0.9, color, 0.8);
}
/** A sonar sweep: a faint wedge turning round a point, flattened onto the seafloor. */
function sweep(c: Ctx, x: number, y: number, r: number, ang: number, color: string, a: number) {
  c.save(); c.translate(x, y); c.scale(1, 0.42); c.globalAlpha = a;
  const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, color); g.addColorStop(1, `${color}00`);
  c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r, ang - 0.55, ang); c.closePath(); c.fill(); c.restore();
}
/** Shimmer: strips of the painting redrawn with a small sideways wobble (heat haze, pennants in the current). */
function strips(c: Ctx, b: Box, t: number, area: number[], n: number, amp: number, speed: number, anchorTop: boolean, a = 1) {
  const im = b.img; if (!im || !im.complete || !im.naturalWidth) return;
  const nw = im.naturalWidth, nh = im.naturalHeight, [x0, y0, x1, y1] = area, dh = (y1 - y0) / n;
  c.globalAlpha = a;
  for (let k = 0; k < n; k++) {
    const yy = y0 + k * dh, f = anchorTop ? (k + 0.5) / n : 1;
    const dx = Math.sin(t * speed + k * 0.7) * amp * b.s * f;
    c.drawImage(im, x0 * nw, yy * nh, (x1 - x0) * nw, dh * nh + 0.5, b.x + x0 * b.w + dx, b.y + yy * b.h, (x1 - x0) * b.w, dh * b.h + 0.5);
  }
}
/** A light sheen sliding across the painting (masked to it), once every `every` seconds. */
let sheenCv: HTMLCanvasElement | null = null;
function sheen(c: Ctx, b: Box, t: number, every: number, color: string, a: number) {
  const im = b.img; if (!im || !im.complete || !im.naturalWidth) return;
  const p = (t % every) / every * 2.2 - 0.6; if (p < -0.3 || p > 1.3) return;
  const w = Math.max(1, Math.round(b.w)), h = Math.max(1, Math.round(b.h));
  sheenCv ??= document.createElement('canvas');
  if (sheenCv.width < w || sheenCv.height < h) { sheenCv.width = w; sheenCv.height = h; }
  const g = sheenCv.getContext('2d')!; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, h);
  const gx = p * w, gr = g.createLinearGradient(gx - w * 0.18, 0, gx + w * 0.18, h * 0.35);
  gr.addColorStop(0, `${color}00`); gr.addColorStop(0.5, color); gr.addColorStop(1, `${color}00`);
  g.fillStyle = gr; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-in'; g.drawImage(im, 0, 0, w, h);
  c.globalAlpha = a; c.drawImage(sheenCv, 0, 0, w, h, b.x, b.y, b.w, b.h);
}
const pulse = (t: number, speed: number, ph = 0) => 0.5 + 0.5 * Math.sin(t * speed + ph);

// ---------------- the nine skins ----------------
const FX: Record<string, (c: Ctx, b: Box, t: number, A: Record<string, number[][]>) => void> = {
  standard_issue(c, b, t, A) {
    const [cx, cy] = P(b, A.core[0]);
    glow(c, cx, cy, b.w * 0.17, '#5ff2ff', 0.3 + 0.35 * pulse(t, 2.1));
    glow(c, cx, cy, b.w * 0.06, '#e0ffff', 0.35 + 0.4 * pulse(t, 2.1));
    const [rx, ry] = P(b, A.radar[0]), ang = t * 2.6;
    sweep(c, rx, ry, b.w * 0.16, ang, '#5ff2ff', 0.35); dish(c, rx, ry, b.w * 0.03, ang, '#7ff3ff');
    A.beacons.forEach((a, i) => { const [x, y] = P(b, a); const on = Math.sin(t * 3 + i * 2.1) > 0.55; glow(c, x, y, b.w * 0.03, i === 1 ? '#ff6b6b' : '#7ff3ff', on ? 0.95 : 0.15); });
    A.vents.forEach((a, i) => bubbles(c, b, t, a, 4, 2.6 + i * 0.3, 42, i * 7));
  },
  leviathan_bone(c, b, t, A) {
    const [gx, gy] = P(b, A.glow[0]);
    glow(c, gx, gy, b.w * 0.36, '#3df5cf', 0.14 + 0.16 * pulse(t, 1.3));
    A.nodes.forEach((a, i) => { const [x, y] = P(b, a); glow(c, x, y, b.w * 0.09, '#7dfcd9', 0.18 + 0.3 * pulse(t, 1.6, i * 1.3)); });
    motes(c, b, t, 16, '#9ffbe6', [0.05, -0.25, 0.98, 0.95], 1, 1.1, 3);
  },
  abyssal_ember(c, b, t, A) {
    glow(c, b.x + b.w * 0.5, b.y + b.h * 0.5, b.w * 0.5, '#ff5a1a', 0.06 + 0.08 * pulse(t, 1.8));
    A.fissures.forEach((a, i) => { const [x, y] = P(b, a); glow(c, x, y, b.w * 0.11, '#ff7a1f', 0.12 + 0.3 * Math.max(0, Math.sin(t * 2.2 + i * 0.9))); });
    A.vents.forEach((a, i) => {
      const [vx, vy] = P(b, a);
      for (let k = 0; k < 5; k++) {
        const p = (t / (1.7 + hash(k, i) * 0.8) + k / 5 + hash(k, i + 9)) % 1;
        const x = vx + Math.sin(p * 7 + k) * 5 * b.s + (hash(k, i + 4) - 0.5) * 8 * b.s, y = vy - p * 48 * b.s;
        const fl = 0.6 + 0.4 * Math.sin(t * 17 + k * 3);
        glow(c, x, y, (1.4 + hash(k, i) * 1.4) * b.s * 1.8, k % 2 ? '#ffb347' : '#ff5a1f', (1 - p) * fl);
      }
      bubbles(c, b, t, a, 2, 3.1, 30, i * 13 + 5);
    });
  },
  glacier_tide(c, b, t, A) {
    const [cx, cy] = P(b, A.core[0]);
    glow(c, cx, cy, b.w * 0.24, '#3b82f6', 0.22 + 0.2 * pulse(t, 1.5));
    glow(c, cx, cy, b.w * 0.1, '#bae6fd', 0.25 + 0.3 * pulse(t, 1.5, 0.6));
    motes(c, b, t, 14, '#cff4ff', [0.0, -0.2, 1, 0.9], -1, 0.9, 11);
    A.glints.forEach((a, i) => { const [x, y] = P(b, a); const p = ((t + i * 0.83) % 5) / 5; star(c, x, y, b.w * 0.035 * Math.sin(Math.min(1, p * 8) * Math.PI), '#ffffff', p < 0.125 ? 1 : 0); });
    c.globalCompositeOperation = 'lighter'; sheen(c, b, t, 6, '#e0f7ff', 0.5);
  },
  /**
   * The Creator's Citadel, signature effects (exclusive to it): a slowly turning golden halo over the crown, pennants
   * moving in the current, cyan energy breathing in the glass dome, the cascades flowing, golden motes, purple crystals
   * glowing, light running along the gold trim, the gate's warm glow, and now and then a ring of energy from the crown.
   * All of it is a few additive glows and strips of the painting, drawn only while on screen (see the loop below).
   */
  creators_citadel(c, b, t, A) {
    c.globalCompositeOperation = 'source-over';
    A.pennants.forEach((a, i) => strips(c, b, t * 0.8 + i * 1.3, a, 8, 1.4, 2.2, true));
    c.globalCompositeOperation = 'lighter';
    // the glass dome's cyan heart, breathing
    const [dx, dy] = P(b, A.dome[0]);
    glow(c, dx, dy, b.w * 0.2, '#67e8f9', 0.22 + 0.16 * pulse(t, 4.2));
    glow(c, dx, dy - b.h * 0.02, b.w * 0.08, '#e0fbff', 0.18 + 0.2 * pulse(t, 4.2, 1));
    // cascades: bright beads running down each fall
    A.falls.forEach((f, i) => { const [x0, y0, x1, y1] = f; for (let k = 0; k < 4; k++) { const p = (t * 0.55 + k / 4 + i * 0.17) % 1; const x = b.x + (x0 + (x1 - x0) * (0.5 + 0.25 * Math.sin(t * 3 + k))) * b.w, y = b.y + (y0 + (y1 - y0) * p) * b.h; glow(c, x, y, b.w * 0.016, '#a5f3fc', (1 - p) * 0.7); } });
    // purple crystals
    A.crystals.forEach((a, i) => { const [x, y] = P(b, a); glow(c, x, y, b.w * 0.03, '#c084fc', 0.18 + 0.4 * pulse(t, 2.6, i * 1.3)); });
    // the gate's warm light
    const [gx, gy] = P(b, A.gate[0]); glow(c, gx, gy, b.w * 0.07, '#fcd34d', 0.35 + 0.2 * pulse(t, 3.4));
    // foundation aura, gold and cyan
    const [fx, fy] = P(b, A.aura[0]);
    c.save(); c.translate(fx, fy); c.scale(1, 0.28);
    glow(c, 0, 0, b.w * 0.55, '#fbbf24', 0.1 + 0.05 * pulse(t, 5)); glow(c, 0, 0, b.w * 0.42, '#22d3ee', 0.08 + 0.05 * pulse(t, 5, 2));
    c.restore();
    // the golden halo over the crown: a tilted ring turning slowly, its near side brighter
    const [hx, hy] = P(b, A.halo[0]), rx = b.w * 0.11, ry = rx * 0.26, spin = t * 0.45;
    c.save(); c.lineWidth = Math.max(1, b.w * 0.006);
    for (let k = 0; k < 28; k++) {
      const a0 = spin + (k / 28) * Math.PI * 2, near = 0.5 + 0.5 * Math.sin(a0);
      c.globalAlpha = 0.25 + 0.55 * near; c.strokeStyle = near > 0.6 ? '#fff4c2' : '#fbbf24';
      c.beginPath(); c.ellipse(hx, hy, rx, ry, 0, a0, a0 + (Math.PI * 2) / 28 * 0.8); c.stroke();
    }
    c.restore();
    glow(c, hx, hy, rx * 0.9, '#fde68a', 0.16 + 0.1 * pulse(t, 3));
    const [ax, ay] = P(b, A.apex[0]); glow(c, ax, ay, b.w * 0.05, '#fff1b8', 0.45 + 0.3 * pulse(t, 2.4));
    // now and then a ring of energy leaves the crown
    const wave = (t % 9) / 9;
    if (wave < 0.4) { const k = wave / 0.4; c.save(); c.globalAlpha = (1 - k) * 0.45; c.strokeStyle = '#fde68a'; c.lineWidth = Math.max(1, b.w * 0.008 * (1 - k)); c.beginPath(); c.ellipse(ax, ay + b.h * 0.08, b.w * (0.08 + k * 0.5), b.w * (0.03 + k * 0.16), 0, 0, Math.PI * 2); c.stroke(); c.restore(); }
    // golden motes, few and slow
    motes(c, b, t, 10, '#fcd34d', [0.08, 0.1, 0.92, 0.85], 1, 1.4, 41);
    // light travelling along the gold trim, every 8 s
    sheen(c, b, t, 8, '#fff3c4', 0.32);
  },
  sovereign_pearl_crown(c, b, t, A) {
    c.globalCompositeOperation = 'source-over';
    A.pennants.forEach((a, i) => strips(c, b, t + i, a, 9, 1.6, 2.6, true));
    c.globalCompositeOperation = 'lighter';
    const [ax, ay] = P(b, A.apex[0]);
    for (let k = 0; k < 2; k++) {
      const ang = t * 1.4 + k * Math.PI, ex = Math.cos(ang), len = b.w * 0.34;
      c.save(); c.translate(ax, ay); c.globalAlpha = 0.22 + 0.18 * Math.abs(Math.sin(ang));
      const g = c.createLinearGradient(0, 0, ex * len, 0); g.addColorStop(0, '#fff3c4'); g.addColorStop(1, '#fbbf2400');
      c.fillStyle = g; c.beginPath(); c.moveTo(0, -1.5 * b.s); c.lineTo(ex * len, -6 * b.s * Math.abs(Math.sin(ang)) - 2 * b.s); c.lineTo(ex * len, 6 * b.s * Math.abs(Math.sin(ang)) + 2 * b.s); c.lineTo(0, 1.5 * b.s); c.closePath(); c.fill(); c.restore();
    }
    glow(c, ax, ay, b.w * 0.07, '#ffd76a', 0.55 + 0.35 * pulse(t, 2.8));
    A.spires.forEach((a, i) => { const [x, y] = P(b, a); glow(c, x, y, b.w * 0.025, '#fff3c4', 0.2 + 0.5 * pulse(t, 2.2, i * 1.7)); });
    A.pearls.forEach((a, i) => { const [x, y] = P(b, a); const p = ((t * 0.9 + i * 0.61) % 4) / 4; if (p < 0.12) star(c, x, y, b.w * 0.028 * Math.sin(p / 0.12 * Math.PI), '#fdf8ff', 1); });
    sheen(c, b, t, 7, '#fff7e0', 0.35);
  },
  magma_core_eclipse(c, b, t, A) {
    c.globalCompositeOperation = 'source-over';
    strips(c, b, t, [0.1, 0.0, 0.9, 0.42], 12, 1.4, 6, false, 0.55);
    c.globalCompositeOperation = 'lighter';
    const [rx, ry, rw, rh] = [...P(b, A.ring[0]), A.ring[0][2] * b.w, A.ring[0][3] * b.h];
    glow(c, rx, ry, rw * 1.1, '#ff8a1f', 0.08 + 0.06 * pulse(t, 1.2));
    c.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const wob = Math.sin(t * 1.7 + k * 2) * 0.04;
      c.globalAlpha = 0.45 - k * 0.1; c.strokeStyle = k === 1 ? '#ffd27a' : '#ff7a1f'; c.lineWidth = (2.6 - k * 0.6) * b.s;
      c.setLineDash([rw * 0.35, rw * 0.22]); c.lineDashOffset = -t * rw * (0.5 + k * 0.25) * (k % 2 ? -1 : 1);
      c.beginPath(); c.ellipse(rx, ry, rw * (1 + wob + k * 0.04), rh * (1 - wob + k * 0.05), 0, 0, Math.PI * 2); c.stroke();
    }
    c.setLineDash([]);
    const [fx, fy] = P(b, A.core[0]), p = (t % 3.4) / 3.4;
    glow(c, fx, fy, b.w * 0.09, '#ffcf5a', 0.35 + 0.2 * pulse(t, 3));
    if (p < 0.3) { const q = p / 0.3; glow(c, fx, fy, b.w * (0.1 + q * 0.3), '#ffd27a', (1 - q) * 0.7); c.globalAlpha = (1 - q) * 0.6; c.strokeStyle = '#ffe2a0'; c.lineWidth = 2 * b.s; c.beginPath(); c.ellipse(fx, fy, b.w * (0.05 + q * 0.4), b.w * (0.02 + q * 0.14), 0, 0, Math.PI * 2); c.stroke(); }
  },
  abyssal_citadel(c, b, t, A) {
    A.lights.forEach((a, i) => {
      const [x, y] = P(b, a), dir = i ? 1 : -1, ang = -Math.PI / 2 + dir * (0.9 + 0.45 * Math.sin(t * 0.7 + i * 2)), len = b.w * 0.5;
      c.save(); c.translate(x, y); c.rotate(ang); c.globalAlpha = 0.16;
      const g = c.createLinearGradient(0, 0, len, 0); g.addColorStop(0, '#bff7ff'); g.addColorStop(1, '#22d3ee00');
      c.fillStyle = g; c.beginPath(); c.moveTo(0, -1.5 * b.s); c.lineTo(len, -len * 0.16); c.lineTo(len, len * 0.16); c.lineTo(0, 1.5 * b.s); c.closePath(); c.fill(); c.restore();
      glow(c, x, y, b.w * 0.04, '#bff7ff', 0.8);
    });
    const [rx, ry] = P(b, A.radar[0]); dish(c, rx, ry, b.w * 0.03, t * 2.2, '#7ff3ff'); sweep(c, rx, ry, b.w * 0.18, t * 2.2, '#5ff2ff', 0.3);
    const [dx, dy] = P(b, A.dish[0]); dish(c, dx, dy, b.w * 0.025, -t * 1.6, '#93c5fd');
    A.beacons.forEach((a, i) => { const [x, y] = P(b, a); const on = Math.sin(t * 2.6 + i * 1.9) > 0.5; glow(c, x, y, b.w * 0.028, i % 3 === 0 ? '#ff5b5b' : '#5ff2ff', on ? 0.95 : 0.12); });
    A.vents.forEach((a, i) => bubbles(c, b, t, a, 3, 2.8 + i * 0.4, 36, i * 5 + 2));
  },
  leviathan_bastion(c, b, t, A) {
    A.nodes.forEach((a, i) => { const [x, y] = P(b, a); glow(c, x, y, b.w * 0.07, '#2ff5c0', 0.2 + 0.5 * pulse(t, 1.8, -i * 0.55)); });
    A.exhausts.forEach((a, i) => {
      const [vx, vy] = P(b, a), cyc = ((t + i * 1.1) % 3.2) / 3.2;
      for (let k = 0; k < 4; k++) { const p = cyc - k * 0.08; if (p < 0 || p > 0.75) continue; const q = p / 0.75;
        glow(c, vx + (i === 0 ? -1 : i === 1 ? 1 : 0) * q * 10 * b.s, vy - q * 26 * b.s, (4 + q * 10) * b.s, '#d6f5ee', (1 - q) * 0.4); }
      bubbles(c, b, t, a, 3, 2.4, 34, i * 17 + 4);
    });
  },
  void_spire(c, b, t, A) {
    A.crystals.forEach((a, i) => { const [x, y] = P(b, a); glow(c, x, y, b.w * 0.06, '#b26bff', 0.2 + 0.45 * pulse(t, 2.4, i * 1.1)); });
    A.rings.forEach((a, i) => {
      const [x, y] = P(b, a), rw = a[2] * b.w * 1.15, rh = a[3] * b.h * 1.4, st = t * (1.6 + i * 0.15) + i;
      c.globalAlpha = 0.75; c.strokeStyle = '#d8b4fe'; c.lineWidth = 1.3 * b.s;
      c.beginPath(); c.ellipse(x, y, rw, rh, 0, st, st + 4.4); c.stroke();
      const px = x + Math.cos(st + 4.4) * rw, py = y + Math.sin(st + 4.4) * rh; glow(c, px, py, 3.5 * b.s, '#f5e8ff', 0.95);
    });
    for (let i = 0; i < 14; i++) {
      const sp = 0.25 + hash(i, 21) * 0.35, ang = t * sp * (i % 2 ? 1 : -1) + hash(i, 22) * 6.28, rr = 0.35 + hash(i, 23) * 0.25;
      const x = b.x + b.w * (0.5 + Math.cos(ang) * rr * 0.9), y = b.y + b.h * (0.55 + Math.sin(ang) * rr * 0.45) - Math.sin(t + i) * 4 * b.s;
      glow(c, x, y, 2.6 * b.s, i % 3 ? '#c084fc' : '#f0abfc', 0.35 + 0.45 * pulse(t, 3, i));
    }
  },
};

// ---------------- the shared loop ----------------
const IMGS = new Map<string, HTMLImageElement>();
function artImg(src: string | undefined): HTMLImageElement | null {
  if (!src) return null;
  let im = IMGS.get(src);
  if (!im) { im = new Image(); im.decoding = 'async'; im.src = src; IMGS.set(src, im); }
  return im;
}
const onScreen = new WeakMap<Element, boolean>();
const sized = new WeakMap<HTMLCanvasElement, { cw: number; ch: number; dpr: number }>();
let io: IntersectionObserver | null = null;
const watched = new WeakSet<Element>();
let raf = 0, timer = 0, started = false;
const stillDrawn = new WeakSet<HTMLCanvasElement>();
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Should overlays hold still? (app hidden, Battery Saver, reduced motion, or a test asked for it.) */
export const skinFxFrozen = () => (typeof document !== 'undefined' && document.hidden) || batterySaver() || reduced() || !!(globalThis as { __skinFxFreeze?: boolean }).__skinFxFreeze;

/** Draw one overlay at time t (seconds). */
let draws = 0;
export function drawSkinFx(cv: HTMLCanvasElement, t: number) {
  draws++;
  const id = cv.dataset.skfx ?? '', fx = FX[id], A = ANCHORS[id]; if (!fx || !A) return;
  const cw = cv.clientWidth, ch = cv.clientHeight; if (!cw || !ch) return;
  const dpr = Math.min(dprCap(), window.devicePixelRatio || 1), sz = sized.get(cv);
  if (!sz || sz.cw !== cw || sz.ch !== ch || sz.dpr !== dpr) { cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); sized.set(cv, { cw, ch, dpr }); }
  const c = cv.getContext('2d'); if (!c) return;
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, cw, ch);
  const bw = cw / (1 + 2 * PAD.x), bh = ch / (1 + PAD.t + PAD.b);
  const box: Box = { x: bw * PAD.x, y: bh * PAD.t, w: bw, h: bh, s: bw / 160, img: artImg(cv.dataset.src) };
  c.globalCompositeOperation = 'lighter'; c.globalAlpha = 1;
  fx(c, box, t, A);
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
}
function frame(now: number) {
  raf = 0;
  const els = document.getElementsByClassName('sk-fx') as HTMLCollectionOf<HTMLCanvasElement>;
  if (!els.length) { timer = window.setTimeout(wake, 400); return; }
  const frozen = skinFxFrozen();
  for (let i = 0; i < els.length; i++) {
    const cv = els[i];
    if (!watched.has(cv)) { watched.add(cv); io?.observe(cv); }
    if (onScreen.get(cv) === false) continue;
    if (frozen) { if (!stillDrawn.has(cv)) { drawSkinFx(cv, 1.3); stillDrawn.add(cv); } continue; }
    stillDrawn.delete(cv);
    drawSkinFx(cv, now / 1000);
  }
  if (frozen) timer = window.setTimeout(wake, 500);
  else raf = requestAnimationFrame(frame);
}
function wake() { timer = 0; if (!raf) raf = requestAnimationFrame(frame); }
/** Start the overlay loop (once). It sleeps by itself while no overlay is on the page. */
export function startSkinFx() {
  if (started || typeof window === 'undefined') return;
  started = true;
  if (typeof IntersectionObserver !== 'undefined') io = new IntersectionObserver((es) => { for (const e of es) onScreen.set(e.target, e.isIntersecting); }, { rootMargin: '60px' });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { window.clearTimeout(timer); wake(); } });
  wake();
}
/** For tests: is the loop running a frame right now, or asleep? */
export const skinFxState = () => ({ running: !!raf, sleeping: !!timer, draws });
if (typeof window !== 'undefined') (window as unknown as { __skinFx: typeof skinFxState }).__skinFx = skinFxState;
