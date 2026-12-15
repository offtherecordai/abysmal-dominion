import { DOME_ART } from './domeart';
import { sprite } from './html';

/**
 * Sharks, whales and the manta behind the dome glass, swimming rather than sliding (painted Dominion, sea layer).
 *
 * Each creature is one small canvas in the sea layer, so the glass mask clips it behind the dome's beams like the
 * other fish. BEND_FPS times a second its body is redrawn from the first frame of its atlas cut into STRIPS strips, each
 * strip moved and sheared along a wave that travels from head to tail: the head stays almost still and the bend grows
 * toward the tail tip. A shark beats its tail briskly from side to side (seen from the side as a quick, shallow S with
 * the tail swinging in and out of view); a whale beats its flukes slowly up and down. The canvas itself only moves:
 * along a gentle curve, tilted to follow it, so the browser composites it without repainting anything else.
 *
 * The manta flies instead: its body stays level on its path while the wings rise and fall in a slow wingbeat (one
 * every WING.beat seconds) that ripples from the leading edge back, then it glides a moment with the wings spread
 * before the next beat; the long tail follows the beat a little late. It sweeps along a wide, slow curve, banking
 * with it, and surges a little on each beat.
 *
 * Depth: each swim picks far, middle or near. Far ones are smaller, slower, higher in the water, softly blurred and
 * graded toward the deep blue-teal of the water; near ones are larger, clearer and a little faster. The grading is a
 * multiply toward the water colour plus a light haze, worked into the picture once per depth, so they read as seen
 * through water rather than faded.
 */

type Kind = 'shark' | 'whale' | 'manta';
/** Atlas frame size, which frame is used, length on the painting, speed, and the band of water it keeps to. */
const ART: Record<Kind, { cell: [number, number]; frame: number; len: number; speed: number; y: [number, number] }> = {
  shark: { cell: [300, 112], frame: 0, len: 118, speed: 30, y: [40, 196] },
  whale: { cell: [420, 154], frame: 0, len: 250, speed: 11, y: [64, 146] },
  manta: { cell: [260, 104], frame: 1, len: 104, speed: 17, y: [44, 186] },
};
/** The manta's wingbeat: seconds per beat, glide between beats, how far the far and near wings travel (share of
 *  their height), how far the beat runs ahead at the leading edge, and the body line in the picture (share of height). */
const WING = { beat: 2.2, glide: [0.7, 1.6] as [number, number], up: 0.3, down: 0.24, lead: 0.9, axis: 0.6 };
/** The swim stroke: how far the tail swings (share of body height), beats per second (radians), and waves along the body. */
const STROKE: Record<Kind, { amp: number; w: number; k: number; squeeze: number }> = {
  shark: { amp: 0.07, w: 6.2, k: 4.6, squeeze: 0.2 },
  whale: { amp: 0.17, w: 1.25, k: 3.1, squeeze: 0 },
  manta: { amp: 0.1, w: 0, k: 0, squeeze: 0 },
};
interface Depth { scale: [number, number]; speed: number; tint: number; haze: number; blur: number; alpha: number; band: number }
/** Far, middle, near. */
const DEPTHS: Depth[] = [
  { scale: [0.55, 0.68], speed: 0.72, tint: 0.55, haze: 0.26, blur: 1.6, alpha: 0.92, band: 0 },
  { scale: [0.76, 0.9], speed: 0.92, tint: 0.36, haze: 0.13, blur: 0.7, alpha: 0.97, band: 0.5 },
  { scale: [0.95, 1.1], speed: 1.12, tint: 0.2, haze: 0.04, blur: 0, alpha: 1, band: 1 },
];
const STRIPS = 18;
/** The manta's wings stretch differently strip by strip, so it needs thinner strips for a smooth wing edge. */
const WING_STRIPS = 44;
/** The body is re-bent this many times a second (it moves every frame); plenty for a tail beat, light on a phone. */
const BEND_FPS = 15;
/** Canvas pixels per painting pixel (sharp at the zoom players use most, small enough to redraw every frame). */
const RES = 1.1;
/** The water's colour, for grading. */
const WATER: [number, number, number] = [38, 132, 168];
/** Room around the body inside each canvas, for the bend: [sideways, up and down] as shares of length and height. */
const PADS: Record<Kind, [number, number]> = { shark: [0.08, 0.5], whale: [0.08, 0.5], manta: [0.06, 0.4] };

interface Creature {
  kind: Kind; el: HTMLCanvasElement; g: CanvasRenderingContext2D | null;
  depth: number; scale: number; dir: 1 | -1; x: number; y0: number; amp: number; per: number; ph: number;
  wait: number; t: number; bent: number;
  /** Manta only: time into the current wingbeat-and-glide, and how long this glide lasts. */
  cyc: number; glide: number;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class SeaSwimmers {
  private list: Creature[] = [];
  /** Graded first frames, by kind and depth. */
  private src: Partial<Record<Kind, HTMLCanvasElement[]>> = {};

  constructor(layer: HTMLElement, kinds: Kind[] = ['shark', 'shark', 'whale', 'manta']) {
    for (const kind of kinds) {
      const a = ART[kind], h = a.len * a.cell[1] / a.cell[0], pad = PADS[kind];
      const cw = a.len * (1 + pad[0] * 2), ch = h * (1 + pad[1] * 2);
      const el = document.createElement('canvas'); el.className = 'pd-swim';
      el.width = Math.round(cw * RES); el.height = Math.round(ch * RES);
      el.style.width = `${cw.toFixed(1)}px`; el.style.height = `${ch.toFixed(1)}px`;
      layer.appendChild(el);
      const c: Creature = { kind, el, g: el.getContext('2d'), depth: 2, scale: 1, dir: 1, x: 0, y0: 0, amp: 0, per: 1, ph: 0, wait: 0, t: 0, bent: -1, cyc: 0, glide: 1 };
      this.spawn(c, true);
      this.list.push(c);
    }
    for (const kind of new Set(kinds)) {
      if (typeof Image !== 'function') continue;
      const im = new Image();
      im.onload = () => { this.src[kind] = DEPTHS.map((d) => graded(im, ART[kind].cell, ART[kind].frame, d)); };
      im.src = sprite(`dome/painted/life/fish-${kind}.webp`);
    }
  }

  private spawn(c: Creature, first: boolean) {
    const a = ART[c.kind];
    // far ones are the common sight, near ones the treat
    const r = Math.random();
    c.depth = r < 0.4 ? 0 : r < 0.75 ? 1 : 2;
    const d = DEPTHS[c.depth];
    c.scale = rnd(d.scale[0], d.scale[1]);
    c.dir = Math.random() < 0.5 ? 1 : -1;
    // far up the glass when far away, lower when close
    c.y0 = DOME_ART.swimShift + a.y[0] + (a.y[1] - a.y[0]) * Math.min(1, Math.max(0, d.band + rnd(-0.25, 0.25)));
    // a slow, shallow rise and fall: a whale's is longer and lazier; a manta sweeps wide and slow
    c.amp = c.kind === 'whale' ? rnd(5, 9) : c.kind === 'manta' ? rnd(14, 24) : rnd(6, 12);
    c.per = c.kind === 'whale' ? rnd(18, 30) : c.kind === 'manta' ? rnd(16, 26) : rnd(10, 18);
    c.cyc = Math.random() * WING.beat; c.glide = rnd(WING.glide[0], WING.glide[1]);
    c.ph = Math.random() * Math.PI * 2;
    const off = a.len * c.scale * 0.7 + 20;
    c.x = first ? rnd(80, DOME_ART.w - 80) : c.dir > 0 ? -off : DOME_ART.w + off;
    c.wait = first ? rnd(0, 4) : rnd(3, c.kind === 'whale' ? 40 : 16);
    c.t = Math.random() * 10; c.bent = -1;
    c.el.style.zIndex = String(c.depth);
    c.el.style.visibility = 'hidden';
  }

  step(dt: number) {
    for (const c of this.list) {
      c.t += dt;
      if (c.wait > 0) { c.wait -= dt; continue; }
      const a = ART[c.kind];
      let surge = 1;
      if (c.kind === 'manta') {
        c.cyc += dt;
        if (c.cyc > WING.beat + c.glide) { c.cyc -= WING.beat + c.glide; c.glide = rnd(WING.glide[0], WING.glide[1]); }
        // pushes forward on the down-stroke, eases off through the glide
        surge = c.cyc < WING.beat ? 1 + 0.35 * Math.sin((Math.PI * c.cyc) / WING.beat) ** 2 : 0.85;
      }
      c.x += c.dir * a.speed * DEPTHS[c.depth].speed * c.scale * surge * dt;
      const off = a.len * c.scale * 0.7 + 30;
      if (c.x < -off || c.x > DOME_ART.w + off) this.spawn(c, false);
    }
  }

  draw() {
    for (const c of this.list) {
      if (c.wait > 0) { if (c.el.style.visibility !== 'hidden') c.el.style.visibility = 'hidden'; continue; }
      const src = this.src[c.kind]?.[c.depth];
      if (!src || !c.g) continue;
      const a = ART[c.kind], d = DEPTHS[c.depth];
      // the path: straight on, rising and falling gently; the body tilts to follow it
      const w = (Math.PI * 2) / c.per;
      const y = c.y0 + c.amp * Math.sin(c.t * w + c.ph);
      const vy = c.amp * w * Math.cos(c.t * w + c.ph), vx = a.speed * d.speed * c.scale;
      // the manta banks into its curve more than the fish do
      const bank = c.kind === 'manta' ? [0.17, 0.85] : [0.12, 0.6];
      const tilt = Math.max(-bank[0], Math.min(bank[0], Math.atan2(vy, vx) * bank[1])) * c.dir;
      const cw = parseFloat(c.el.style.width), ch = parseFloat(c.el.style.height);
      c.el.style.transform = `translate3d(${(c.x - cw / 2).toFixed(1)}px,${(y - ch / 2).toFixed(1)}px,0) rotate(${tilt.toFixed(4)}rad) scale(${(c.dir * c.scale).toFixed(3)},${c.scale.toFixed(3)})`;
      c.el.style.opacity = String(d.alpha);
      if (c.el.style.visibility) c.el.style.visibility = '';
      if (c.t - c.bent >= 1 / BEND_FPS || c.bent < 0) {
        c.bent = c.t;
        if (c.kind === 'manta') flap(c.g, src, c.cyc, c.el.width, c.el.height);
        else bend(c.g, src, c.kind, c.t, c.el.width, c.el.height);
      }
    }
  }
}

/** The first frame of an atlas, graded toward the water for one depth (multiply, then haze), softened if far. */
function graded(im: HTMLImageElement, cell: [number, number], frame: number, d: Depth): HTMLCanvasElement {
  const [w, h] = cell, m = 4, sx = frame * w;
  const c = document.createElement('canvas'); c.width = w + m * 2; c.height = h + m * 2;
  const g = c.getContext('2d'); if (!g) return c;
  if (d.blur > 0 && 'filter' in g) g.filter = `blur(${d.blur}px)`;
  g.drawImage(im, sx, 0, w, h, m, m, w, h);
  g.filter = 'none';
  const [r, gg, b] = WATER;
  const mix = (v: number) => Math.round(255 - (255 - v) * d.tint);
  g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgb(${mix(r)},${mix(gg)},${mix(b)})`; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-atop'; g.fillStyle = `rgba(${r},${gg},${b},${d.haze})`; g.fillRect(0, 0, c.width, c.height);
  // multiply also darkened the clear pixels around the body: cut back to the picture's own outline
  g.globalCompositeOperation = 'destination-in';
  if (d.blur > 0 && 'filter' in g) g.filter = `blur(${d.blur}px)`;
  g.drawImage(im, sx, 0, w, h, m, m, w, h);
  g.filter = 'none'; g.globalCompositeOperation = 'source-over';
  return c;
}

/** Draw one creature, cut into strips and bent along its swimming wave (head at the right, tail at the left). */
function bend(g: CanvasRenderingContext2D, src: HTMLCanvasElement, kind: Kind, t: number, W: number, H: number) {
  const st = STROKE[kind];
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  const pad = PADS[kind], bodyW = W / (1 + pad[0] * 2), bodyH = H / (1 + pad[1] * 2);
  const x0 = (W - bodyW) / 2, y0 = (H - bodyH) / 2, A = st.amp * bodyH;
  // per strip edge (0 = tail tip, STRIPS = nose): how far it is bent, and how wide the strip to its left is
  const dy: number[] = [], wide: number[] = [];
  for (let i = 0; i <= STRIPS; i++) {
    const u = i / STRIPS, tail = (1 - u) ** 1.7, phase = t * st.w - st.k * (1 - u);
    dy.push(A * tail * Math.sin(phase));
    // a shark's tail swinging toward and away from us looks shorter, then longer
    wide.push(1 - st.squeeze * tail * (0.5 + 0.5 * Math.sin(phase + 1.2)));
  }
  const sw = (src.width - 8) / STRIPS, sh = src.height;
  let right = x0 + bodyW;
  for (let i = STRIPS - 1; i >= 0; i--) {
    const w = (bodyW / STRIPS) * wide[i], left = right - w;
    const slope = (dy[i + 1] - dy[i]) / w;
    g.setTransform(1, slope, 0, 1, left, y0 + dy[i]);
    // a hair of overlap so no seam shows between strips
    g.drawImage(src, 4 + i * sw, 0, sw + 0.8, sh, 0, -(4 / (src.height - 8)) * bodyH, w + 0.8, bodyH * (sh / (src.height - 8)));
    right = left;
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
}

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Draw the manta at a point in its wingbeat cycle (`cyc` seconds in; the beat lasts WING.beat, then it glides). Each
 * strip is split at the body line: the part above (the far wing) stretches up and the part below (the near wing)
 * folds up as the wings rise, and the other way as they fall. The beat runs a little ahead at the leading edge, so a
 * ripple travels back across the wings; the body line itself stays put. The tail tip follows the beat late.
 */
function flap(g: CanvasRenderingContext2D, src: HTMLCanvasElement, cyc: number, W: number, H: number) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  const pad = PADS.manta, bodyW = W / (1 + pad[0] * 2), bodyH = H / (1 + pad[1] * 2);
  const x0 = (W - bodyW) / 2, y0 = (H - bodyH) / 2;
  const m = 4, sh = src.height - m * 2, sw = (src.width - m * 2) / WING_STRIPS;
  const axisSrc = m + sh * WING.axis, axisDst = y0 + bodyH * WING.axis;
  const k = bodyH / sh;
  // how strongly the wings are working right now: through the beat, easing to still in the glide
  const beating = cyc < WING.beat;
  const glideEase = beating ? 1 : Math.max(0, 1 - (cyc - WING.beat) / 0.5);
  for (let i = 0; i < WING_STRIPS; i++) {
    const u = (i + 0.5) / WING_STRIPS;                                   // 0 = tail tip, 1 = head
    const wing = smooth(0.24, 0.46, u) * (1 - smooth(0.8, 0.96, u)); // where the wings are
    const p = (cyc + WING.lead * (u - 0.5)) / WING.beat;             // the leading edge runs ahead
    const s = beating || glideEase > 0 ? Math.sin(2 * Math.PI * Math.min(1, Math.max(0, p))) * glideEase : 0;
    const up = 1 + WING.up * s * wing, down = Math.max(0.3, 1 - WING.down * s * wing);
    // the long tail trails the beat, its tip the latest
    const tail = 1 - smooth(0.05, 0.3, u);
    const lag = Math.sin(2 * Math.PI * ((cyc - 0.55) / WING.beat)) * (beating ? 1 : glideEase);
    const dy = tail * tail * STROKE.manta.amp * bodyH * lag;
    const sx = m + i * sw, dx = x0 + i * (bodyW / WING_STRIPS), dw = bodyW / WING_STRIPS + 0.8;
    const aboveS = axisSrc, belowS = src.height - axisSrc;
    g.drawImage(src, sx, 0, sw + 0.8, aboveS, dx, axisDst + dy - aboveS * k * up, dw, aboveS * k * up);
    g.drawImage(src, sx, axisSrc, sw + 0.8, belowS, dx, axisDst + dy, dw, belowS * k * down);
  }
}
