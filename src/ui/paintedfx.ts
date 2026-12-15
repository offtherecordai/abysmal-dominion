import SPOTS from './paintedfx-spots.json';
import { sprite } from './html';
import { DOME_ART } from './domeart';

/**
 * Effects over the painted Dominion: the art comes alive without being changed.
 *
 *   windows   warm windows and doors breathe
 *   lava      hot openings throb and throw embers
 *   lights    cyan strips, screens and glass catch twinkling glints
 *   crystal   smaller crystals on buildings crackle now and then; motes drift up off the Magma Core's crystal
 *             (its shimmer, rising energy, facet light, aura and halo gleam are palacefx.ts)
 *   stacks    chimneys and pipes breathe steam or smoke
 *   lamps     the deck's lamps glow and twinkle
 *   water     bubbles rise from the deck and specks of marine snow drift through the dome; a sheen sweeps the glass
 *   deck      light from the water above ripples across the deck: two copies of one seamless caustic net
 *             (tools/dome-caustics.py) drift past each other, faded out toward the deck's rim; and every building
 *             casts a soft contact shadow on the stone under its pad. Both are drawn on an offscreen canvas about
 *             8 times a second (the light drifts a few pixels a second), cut away wherever a building stands
 *             (each picture's own outline, a pixel wider) so they lie on the deck only, and laid first onto the
 *             moving canvas. No extra layer for the phone to composite: one image draw a frame.
 *
 * Where each effect belongs comes from the pictures themselves (paintedfx-spots.json, made by the tooling script
 * fxspots.py from the keyed paintings): positions are fractions of a picture, so they follow it to whichever pad and
 * size it is drawn at. It takes no taps and reads nothing from the game.
 *
 * Phones set the budget. The window, light and lamp glows (over a thousand of them) are drawn once, into two still
 * canvases that the browser fades in and out on the graphics chip, so they cost nothing per frame. Only what moves
 * (smoke, embers, glints, bubbles, plasma, sparks) is drawn each frame, on a third canvas, with at most MAXP particles,
 * at up to 24 frames a second, and not while a finger is dragging or pinching the view. Nothing runs while the view is
 * off screen; with reduced motion the glows hold still and nothing moves.
 */

type Kind = 'window' | 'lava' | 'light' | 'crystal' | 'stack' | 'lamp';
type Spot = [Kind, number, number, number];
const DATA = SPOTS as unknown as Record<string, { w: number; h: number; e: Spot[] }>;

/** A building's picture as the painted view draws it: which picture, its pad's middle on the floor, its width and pad. */
export interface FxPlot { key: string; x: number; y: number; w: number; pad: number }

interface Emitter { kind: Kind; x: number; y: number; r: number; ph: number; acc: number; steam: boolean }
interface P { k: 0 | 1 | 2 | 3 | 4 | 5 | 6; x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; seed: number }
// particle kinds: 0 ember, 1 glint, 2 puff, 3 bubble, 4 snow, 5 mote, 6 tank bubble (inside glowing glass)

const FLOOR = { w: DOME_ART.w, h: DOME_ART.h };
const MAXP = 360;
const FPS = 24;
/** Resolution of the effects canvases, as a fraction of the floor painting. */
const MOVE_RES = 0.6, GLOW_RES = 0.5;
/** The deck (water light and contact shadows): its canvas's resolution (fraction of the painting; it is all soft
 *  light), redraws a second, the band of the painting it covers, and the deck's ellipse of stone in it (painting px). */
const STONE = DOME_ART.deck, CAUS_RES = 0.4, CAUS_FPS = 12, DECK_TOP = STONE.cy - STONE.ry - 30, DECK_H = 2 * STONE.ry + 60;
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** A phone with few cores or little memory: it keeps the Dome's light and life but drops the costliest layers
 *  (the deck's water light and shadows here; some of the crystal's layers, .pd-host.lite in styles.css). */
export function liteDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const n = navigator as Navigator & { deviceMemory?: number };
  return (n.hardwareConcurrency ?? 8) <= 4 || (n.deviceMemory ?? 8) <= 3;
}

/** Soft round sprite drawn once and stamped many times. */
function glow(size: number, stops: [number, string][]): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return c;
}
function star(size: number): HTMLCanvasElement {
  const c = glow(size, [[0, 'rgba(255,255,255,1)'], [0.12, 'rgba(190,250,255,.85)'], [0.4, 'rgba(90,220,255,.18)'], [1, 'rgba(60,200,255,0)']]);
  const g = c.getContext('2d')!, m = size / 2;
  g.globalCompositeOperation = 'lighter';
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const gr = g.createLinearGradient(m - dx * m, m - dy * m, m + dx * m, m + dy * m);
    gr.addColorStop(0, 'rgba(160,240,255,0)'); gr.addColorStop(0.5, 'rgba(230,255,255,.95)'); gr.addColorStop(1, 'rgba(160,240,255,0)');
    g.fillStyle = gr;
    if (dx) g.fillRect(0, m - size * 0.025, size, size * 0.05); else g.fillRect(m - size * 0.025, 0, size * 0.05, size);
  }
  return c;
}
function bubble(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!, m = size / 2;
  g.strokeStyle = 'rgba(200,245,255,.75)'; g.lineWidth = size * 0.09;
  g.beginPath(); g.arc(m, m, m * 0.78, 0, Math.PI * 2); g.stroke();
  g.fillStyle = 'rgba(170,235,255,.16)'; g.fill();
  g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(m * 0.68, m * 0.66, m * 0.18, 0, Math.PI * 2); g.fill();
  return c;
}

/** The glass sheen: a soft vertical band of light over the back of the dome, fading out toward the floor. */
function sheenBand(): HTMLCanvasElement {
  const w = Math.round(FLOOR.w * 0.38), h = Math.round(FLOOR.h * 0.3);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); if (!g) return c;
  const across = g.createLinearGradient(0, 0, w, 0);
  across.addColorStop(0, 'rgba(200,245,255,0)'); across.addColorStop(0.5, 'rgba(200,245,255,.22)'); across.addColorStop(1, 'rgba(200,245,255,0)');
  g.fillStyle = across; g.fillRect(0, 0, w, h);
  const down = g.createLinearGradient(0, 0, 0, h);
  down.addColorStop(0, 'rgba(0,0,0,1)'); down.addColorStop(0.55, 'rgba(0,0,0,1)'); down.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalCompositeOperation = 'destination-in'; g.fillStyle = down; g.fillRect(0, 0, w, h);
  return c;
}

export class PaintedFX {
  /** The effects layer: two still glow canvases (faded by CSS) and the canvas of moving things. */
  readonly el: HTMLDivElement;
  readonly canvas: HTMLCanvasElement;
  private glowA: HTMLCanvasElement;
  private glowB: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private lights: Emitter[] = [];
  private scale = 1;
  private em: Emitter[] = [];
  private crystal: Emitter | null = null;
  private ps: P[] = [];
  private arcs: { pts: [number, number][]; age: number; life: number; w: number }[] = [];
  private key = '';
  private host: HTMLElement | null = null;
  private raf = 0; private last = 0; private t = 0;
  private S: Record<string, HTMLCanvasElement>;
  /** The deck (see the header): its offscreen canvas, the net as a pattern, the rim fade, its own clock, the shadows,
   *  and the buildings' outlines it is cut by. */
  private caustic: HTMLCanvasElement;
  private cut: HTMLCanvasElement | null = null;
  private cutKey = '';
  private cg: CanvasRenderingContext2D | null;
  private cPat: CanvasPattern | null = null;
  private cFade: HTMLCanvasElement | null = null;
  private cAcc = 1;
  private shadows: [number, number, number, number][] = [];

  constructor() {
    this.el = document.createElement('div'); this.el.className = 'pd-fx'; this.el.setAttribute('aria-hidden', 'true');
    // Canvases below floor resolution: everything on them is soft light, and a phone redraws and uploads the moving one
    // every frame (at full size that alone held a phone to a few frames a second).
    const layer = (cls: string, k: number) => { const c = document.createElement('canvas'); c.className = cls; c.width = Math.round(FLOOR.w * k); c.height = Math.round(FLOOR.h * k); this.el.append(c); return c; };
    this.glowA = layer('pd-fx-glow a', GLOW_RES); this.glowB = layer('pd-fx-glow b', GLOW_RES);
    this.scale = MOVE_RES;
    this.canvas = layer('pd-fx-move', MOVE_RES);
    this.g = this.canvas.getContext('2d')!;
    this.S = {
      warm: glow(64, [[0, 'rgba(255,214,120,.95)'], [0.25, 'rgba(255,170,60,.55)'], [1, 'rgba(255,120,20,0)']]),
      hot: glow(64, [[0, 'rgba(255,230,160,1)'], [0.2, 'rgba(255,120,40,.7)'], [1, 'rgba(255,60,10,0)']]),
      cyan: glow(64, [[0, 'rgba(210,255,255,.95)'], [0.25, 'rgba(80,220,255,.5)'], [1, 'rgba(20,160,255,0)']]),
      ember: glow(16, [[0, 'rgba(255,240,180,1)'], [0.35, 'rgba(255,150,50,.9)'], [1, 'rgba(255,80,0,0)']]),
      puff: glow(64, [[0, 'rgba(245,252,255,.95)'], [0.4, 'rgba(215,235,250,.5)'], [1, 'rgba(180,210,235,0)']]),
      smoke: glow(64, [[0, 'rgba(48,56,70,.85)'], [0.45, 'rgba(58,66,80,.45)'], [1, 'rgba(70,78,92,0)']]),
      star: star(48), bubble: bubble(24), sheen: sheenBand(),
      snow: glow(8, [[0, 'rgba(220,245,255,.9)'], [1, 'rgba(220,245,255,0)']]),
      shade: glow(64, [[0, 'rgba(2,10,22,.7)'], [0.45, 'rgba(2,10,22,.5)'], [0.78, 'rgba(2,10,22,.15)'], [1, 'rgba(2,10,22,0)']]),
    };
    // the deck canvas covers the band of the painting the deck is in, at CAUS_RES
    this.caustic = document.createElement('canvas');
    this.caustic.width = Math.round(FLOOR.w * CAUS_RES); this.caustic.height = Math.round(DECK_H * CAUS_RES);
    this.cg = this.caustic.getContext('2d');
    const img = new Image();
    img.onload = () => { if (this.cg && !this.lite) { this.cPat = this.cg.createPattern(img, 'repeat'); this.cAcc = 1; this.drawCaustic(); } };
    img.src = sprite('dome/painted/caustics.webp');
    document.addEventListener('visibilitychange', () => this.kick());
  }

  /** The deck at the current time: two drifting copies of the caustic net, faded toward the deck's rim, then the
   *  buildings' contact shadows. */
  private drawCaustic() {
    const g = this.cg, pat = this.cPat; if (!g || !pat) return;
    const w = this.caustic.width, h = this.caustic.height, t = this.t;
    if (!this.cFade) {
      const f = document.createElement('canvas'); f.width = w; f.height = h;
      const fg = f.getContext('2d')!, k = CAUS_RES, rx = STONE.rx * k, ry = STONE.ry * k, cy = (STONE.cy - DECK_TOP) * k, cx = STONE.cx * k;
      fg.setTransform(1, 0, 0, ry / rx, cx - rx, cy - ry);
      const gr = fg.createRadialGradient(rx, rx, 0, rx, rx, rx);
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.62, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      fg.fillStyle = gr; fg.fillRect(0, 0, 2 * rx, 2 * rx);
      this.cFade = f;
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, h);
    g.fillStyle = pat;
    const k = CAUS_RES;
    // [tile w, tile h, seconds per tile, direction x, direction y, strength]; foreshortened like the deck
    const layers: [number, number, number, number, number, number][] = [[250, 133, 41, -1, -1, 0.55], [176, 93, 29, 1, -1, 0.4]];
    for (const [tw, th, sec, dx, dy, a] of layers) {
      const f = (t / sec) % 1;
      pat.setTransform(new DOMMatrix([tw * k / 512, 0, 0, th * k / 512, dx * f * tw * k, dy * f * th * k]));
      g.globalAlpha = a; g.fillRect(0, 0, w, h);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.drawImage(this.cFade, 0, 0);
    // energy travelling along the floor's inlay lines: a soft bead of light with a fading tail, one after another,
    // each path at its own pace and with a rest between beads
    g.globalCompositeOperation = 'lighter';
    DOME_ART.paths.forEach((path, i) => {
      const segs = path.slice(1).map((b, j) => { const a = path[j]; return { a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]) }; });
      const total = segs.reduce((n, sg) => n + sg.len, 0), speed = 38 + i * 7, cycle = total / speed + 2.6 + i * 0.9;
      const at = (d: number): [number, number] | null => {
        if (d < 0 || d > total) return null;
        for (const sg of segs) { if (d <= sg.len) { const f = d / sg.len; return [sg.a[0] + (sg.b[0] - sg.a[0]) * f, sg.a[1] + (sg.b[1] - sg.a[1]) * f]; } d -= sg.len; }
        return null;
      };
      const head = ((t + i * 1.7) % cycle) * speed;
      for (let n = 0; n < 7; n++) {
        const p = at(head - n * 7); if (!p) continue;
        const fade = 1 - n / 7, size = (26 - n * 2.4) * k;
        g.globalAlpha = 0.55 * fade; g.drawImage(DOME_ART.pathGlow === 'warm' ? this.S.warm : this.S.cyan, p[0] * k - size / 2, (p[1] - DECK_TOP) * k - size / 2, size, size);
      }
    });
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    for (const [x, y, rx, ry] of this.shadows) g.drawImage(this.S.shade, (x - rx) * k, (y - ry - DECK_TOP) * k, 2 * rx * k, 2 * ry * k);
    // cut away where the buildings stand (their outlines, drawn at this canvas's resolution)
    if (this.cut) { g.globalCompositeOperation = 'destination-out'; g.drawImage(this.cut, 0, 0); g.globalCompositeOperation = 'source-over'; }
  }

  /** Put the effects where the pictures are now (called when the dome changes). */
  update(plots: FxPlot[]) {
    const key = plots.map((p) => `${p.key}@${p.x},${p.y},${p.w}`).join('|');
    if (key === this.key) return;
    this.key = key;
    this.em = []; this.crystal = null;
    for (const p of plots) {
      const d = DATA[p.key]; if (!d) continue;
      const H = p.w * d.h / d.w;
      // heavy industry puffs dark smoke; everything else breathes white steam
      const smoky = /^(smeltery|quarry|ventrig|exchanger|barracks|goliathbay)/.test(p.key);
      for (const [kind, u, v, r] of d.e) {
        const e: Emitter = { kind, x: p.x - p.w / 2 + u * p.w, y: p.y - p.pad * H + v * H, r: r * p.w, ph: Math.random() * 6.28, acc: Math.random(), steam: !smoky };
        if (kind === 'crystal' && p.key.startsWith('magmacore')) this.crystal = e;
        this.em.push(e);
      }
    }
    // the painting's own lights (domeart.ts): its lanterns and the warm studs on the ribs glow and flicker; its cyan
    // crystal stars catch glints
    for (const [x, y, r] of [...DOME_ART.lanterns, ...DOME_ART.studs]) this.em.push({ kind: 'lamp', x, y, r, ph: Math.random() * 6.28, acc: 0, steam: false });
    for (const [x, y, r] of DOME_ART.crystals) this.em.push({ kind: 'light', x, y, r, ph: Math.random() * 6.28, acc: 0, steam: false });
    this.lights = this.em.filter((e) => e.kind === 'light');
    // contact shadows: a soft ellipse under each pad's middle (the Magma Core's plaza a little wider)
    this.shadows = plots.map((p) => { const big = p.key.startsWith('magmacore'); return [p.x, p.y + p.w * 0.012, p.w * (big ? 0.46 : 0.43), p.w * (big ? 0.17 : 0.15)]; });
    this.cAcc = 1; this.drawCaustic();
    this.cutOut(plots);
    if (!this.ps.some((p) => p.k === 4)) for (let i = 0; i < 40; i++) this.ps.push(this.snow(true));
    this.paintGlows();
    this.draw();
  }

  /** The buildings' outlines at the moving canvas's resolution, each a pixel wider than its picture. */
  private cutOut(plots: FxPlot[]) {
    if (this.lite) return;
    const key = plots.map((p) => `${p.key}@${p.x},${p.y},${p.w}`).join('|');
    if (key === this.cutKey) return;
    this.cutKey = key;
    const c = document.createElement('canvas'); c.width = this.caustic.width; c.height = this.caustic.height;
    const g = c.getContext('2d'); if (!g) return;
    let left = plots.length;
    const done = () => { if (--left <= 0 && this.cutKey === key) { this.cut = c; this.drawCaustic(); this.draw(); } };
    for (const p of plots) {
      const im = new Image();
      im.onload = () => {
        const k = CAUS_RES, h = p.w * im.naturalHeight / im.naturalWidth, x = (p.x - p.w / 2) * k, y = (p.y - p.pad * h - DECK_TOP) * k;
        for (const [dx, dy] of [[0, 0], [-0.7, 0], [0.7, 0], [0, -0.7], [0, 0.7]]) g.drawImage(im, x + dx, y + dy, p.w * k, h * k);
        done();
      };
      im.onerror = done;
      im.src = sprite(`buildings/painted/${p.key}.webp`);
    }
    if (!plots.length) { this.cut = c; }
  }

  attach(host: HTMLElement) { this.host = host; this.drawCaustic(); this.kick(); }
  /** A low-powered phone skips the deck (water light and contact shadows): redrawing it and laying it over the deck
   *  is the costliest thing here. The buildings keep the contact shading painted into their own bases. */
  private lite = liteDevice();

  private kick() {
    if (this.raf || reduced() || document.hidden || !this.host?.isConnected) return;
    this.last = performance.now();
    const tick = (now: number) => {
      this.raf = 0;
      if (document.hidden || !this.host?.isConnected) return;
      const dt = Math.min(0.1, (now - this.last) / 1000);
      if (dt >= 1 / (FPS + 1)) {
        this.last = now;
        // a finger on the view: hold the effects still so the phone can spend everything on moving the dome
        if (!this.host.classList.contains('dragging')) {
          this.step(dt); this.draw();
          this.cAcc += dt; if (this.cAcc >= 1 / CAUS_FPS) { this.cAcc = 0; this.drawCaustic(); }
        }
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private snow(anywhere: boolean): P {
    return { k: 4, x: rnd(0, FLOOR.w), y: anywhere ? rnd(0, FLOOR.h) : -10, vx: rnd(-3, 3), vy: rnd(3, 9), age: 0, life: 1e9, size: rnd(1.2, 2.6), seed: Math.random() * 6.28 };
  }
  private add(p: P) { if (this.ps.length < MAXP) this.ps.push(p); }

  private step(dt: number) {
    this.t += dt;
    for (const e of this.em) {
      e.acc += dt;
      if (e.kind === 'lava' && e.acc > 1.1) { e.acc = rnd(0, 0.4); this.add({ k: 0, x: e.x + rnd(-e.r, e.r) * 0.6, y: e.y + rnd(-e.r, e.r) * 0.3, vx: rnd(-6, 6), vy: rnd(-34, -18), age: 0, life: rnd(1.1, 1.9), size: rnd(2, 3.6), seed: Math.random() * 6.28 }); }
      // a big glowing light is a tank or window of glass: small bubbles stream up inside it
      if (e.kind === 'light' && e.r > 7 && Math.random() < dt * 0.3) this.add({ k: 6, x: e.x + rnd(-e.r, e.r) * 0.5, y: e.y + e.r * 0.6, vx: 0, vy: rnd(-16, -9), age: 0, life: e.r * 1.1 / 12, size: rnd(1.6, 2.6), seed: Math.random() * 6.28 });
      if (e.kind === 'stack' && e.acc > 0.75) { e.acc = rnd(0, 0.25); this.add({ k: 2, x: e.x + rnd(-2, 2), y: e.y, vx: rnd(4, 11), vy: rnd(-28, -18), age: 0, life: rnd(2.6, 3.4), size: Math.max(9, e.r * 1.4), seed: e.steam ? 1 : 0 }); }
      if (e.kind === 'crystal' && e !== this.crystal && e.acc > 0.5) { e.acc = 0; if (Math.random() < 0.35) this.arc(e); }
      if (e.kind === 'crystal' && e === this.crystal && e.acc > 0.42) {
        e.acc = rnd(0, 0.15);
        // now and then a small mote of light drifts up off the crystal (its shimmer and glow are palacefx.ts)
        this.add({ k: 5, x: e.x + rnd(-e.r, e.r) * 0.5, y: e.y + rnd(-e.r * 0.2, e.r * 0.5), vx: rnd(-3, 3), vy: rnd(-17, -9), age: 0, life: rnd(2.4, 3.8), size: rnd(1.6, 2.8), seed: Math.random() * 6.28 });
      }
    }
    // glints: a few a second, each on a light picked at random
    for (let n = Math.floor(rnd(0, 1) + dt * 9); n > 0 && this.lights.length; n--) {
      const e = this.lights[Math.floor(Math.random() * this.lights.length)];
      this.add({ k: 1, x: e.x + rnd(-e.r, e.r) * 0.7, y: e.y + rnd(-e.r, e.r) * 0.7, vx: 0, vy: 0, age: 0, life: rnd(0.45, 0.85), size: rnd(10, 18), seed: 0 });
    }
    // bubbles rising from the deck
    if (Math.random() < dt * 2.4) {
      const a = rnd(0, Math.PI * 2), r = Math.sqrt(Math.random()) * 0.9, x = STONE.cx + Math.cos(a) * STONE.rx * r, y = STONE.cy + Math.sin(a) * STONE.ry * r;
      this.add({ k: 3, x, y, vx: 0, vy: rnd(-34, -20), age: 0, life: rnd(2.5, 4.5), size: rnd(3, 6.5), seed: Math.random() * 6.28 });
    }
    for (const p of this.ps) {
      p.age += dt;
      if (p.k === 4) { p.x += (p.vx + Math.sin(this.t * 0.5 + p.seed) * 4) * dt; p.y += p.vy * dt; if (p.y > FLOOR.h + 10) Object.assign(p, this.snow(false)); if (p.x < -5) p.x += FLOOR.w; if (p.x > FLOOR.w + 5) p.x -= FLOOR.w; continue; }
      if (p.k === 3) p.x += Math.sin(this.t * 3 + p.seed) * 10 * dt;
      if (p.k === 0 || p.k === 5) p.x += Math.sin(this.t * 4 + p.seed) * 8 * dt;
      if (p.k === 2) p.vx *= 1 - dt * 0.2;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    this.ps = this.ps.filter((p) => p.age < p.life);
    for (const a of this.arcs) a.age += dt;
    this.arcs = this.arcs.filter((a) => a.age < a.life);
  }

  /** A jagged plasma arc across or out of the crystal. */
  private arc(e: Emitter) {
    const a0 = rnd(0, 6.28), out = Math.random() < 0.75;
    const p0: [number, number] = [e.x + Math.cos(a0) * e.r * 0.5, e.y + Math.sin(a0) * e.r * 0.7];
    const a1 = out ? a0 + rnd(-0.6, 0.6) : a0 + Math.PI + rnd(-0.8, 0.8), d1 = out ? e.r * rnd(1.3, 2.1) : e.r * 0.6;
    const p1: [number, number] = [e.x + Math.cos(a1) * d1, e.y + Math.sin(a1) * d1 * 1.1];
    const n = 9, pts: [number, number][] = [];
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), nx = -(p1[1] - p0[1]) / (len || 1), ny = (p1[0] - p0[0]) / (len || 1);
    for (let i = 0; i <= n; i++) {
      const f = i / n, j = i === 0 || i === n ? 0 : rnd(-1, 1) * len * 0.14 * Math.sin(f * Math.PI);
      pts.push([p0[0] + (p1[0] - p0[0]) * f + nx * j, p0[1] + (p1[1] - p0[1]) * f + ny * j]);
    }
    this.arcs.push({ pts, age: 0, life: rnd(0.12, 0.26), w: rnd(1.8, 3.2) });
  }

  /** The still glows, drawn once per layout: warm windows and lamps on one canvas, cool lights, lava and the
   *  smaller crystals on the other. CSS fades the two canvases at different paces, so the dome breathes. */
  private paintGlows() {
    const S = this.S;
    for (const [c, warm] of [[this.glowA, true], [this.glowB, false]] as const) {
      const g = c.getContext('2d'); if (!g) continue;
      g.setTransform(GLOW_RES, 0, 0, GLOW_RES, 0, 0); g.clearRect(0, 0, FLOOR.w, FLOOR.h); g.globalCompositeOperation = 'lighter';
      const stamp = (im: HTMLCanvasElement, x: number, y: number, size: number, a: number) => { g.globalAlpha = a; g.drawImage(im, x - size / 2, y - size / 2, size, size); };
      for (const e of this.em) {
        if (warm && e.kind === 'window') stamp(S.warm, e.x, e.y, e.r * 3, 0.34);
        else if (warm && e.kind === 'lamp') stamp(S.warm, e.x, e.y, e.r * 3.2, 0.36);
        else if (!warm && e.kind === 'light') stamp(S.cyan, e.x, e.y, e.r * 2.4, 0.24);
        else if (!warm && e.kind === 'lava') stamp(S.hot, e.x, e.y, e.r * 3, 0.4);
        else if (!warm && e.kind === 'crystal' && e !== this.crystal) stamp(S.cyan, e.x, e.y, e.r * 3, 0.36);
      }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    }
  }

  private draw() {
    const g = this.g, S = this.S, t = this.t, still = reduced();
    g.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    g.clearRect(0, 0, FLOOR.w, FLOOR.h);
    // the deck first: its water light and shadows, cut away where the buildings stand
    if (this.cPat && this.cut) {
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      g.drawImage(this.caustic, 0, DECK_TOP, FLOOR.w, DECK_H);
    }
    if (!still) {
      // a slow sheen sweeping the glass at the back of the dome, once every 11 seconds
      const ph = (t % 11) / 11;
      if (ph < 0.55) {
        const x = -0.45 * FLOOR.w + (ph / 0.55) * 1.9 * FLOOR.w;
        g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.5; g.drawImage(this.S.sheen, x, 0);
      }
    }
    g.globalCompositeOperation = 'lighter';
    const stamp = (im: HTMLCanvasElement, x: number, y: number, size: number, a: number) => {
      if (a <= 0.003 || size <= 0.5) return;
      g.globalAlpha = Math.min(1, a); g.drawImage(im, x - size / 2, y - size / 2, size, size);
    };
    // The Magma Core's own crystal breathes and shimmers in palacefx.ts (the orbiting sparks once drawn here read as
    // flashing); here only its motes are drawn, with the other particles below.
    if (still) { g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; return; }
    // plasma arcs: a wide faint stroke, then a thin white-hot core
    for (const a of this.arcs) {
      const k = 1 - a.age / a.life;
      // violet plasma, so it reads against the cyan crystal
      for (const [w, col] of [[a.w * 6, `rgba(170,90,255,${0.3 * k})`], [a.w * 2.4, `rgba(215,160,255,${0.7 * k})`], [a.w * 0.9, `rgba(255,245,255,${0.98 * k})`]] as const) {
        g.globalAlpha = 1; g.strokeStyle = col; g.lineWidth = w; g.lineJoin = 'round';
        g.beginPath(); a.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
      }
    }
    for (const p of this.ps) {
      const f = p.age / p.life;
      if (p.k === 0) stamp(S.ember, p.x, p.y, p.size * 2.4, (1 - f) * (0.7 + 0.3 * Math.sin(t * 20 + p.seed)));
      else if (p.k === 1) { const k = Math.sin(f * Math.PI); stamp(S.star, p.x, p.y, p.size * (0.4 + k), k); }
      else if (p.k === 5) stamp(S.cyan, p.x, p.y, p.size * 3, (1 - f) * 0.8);
      else if (p.k === 6) stamp(S.snow, p.x, p.y, p.size * 2.2, Math.sin(f * Math.PI) * 0.9);
      else if (p.k === 4) stamp(S.snow, p.x, p.y, p.size * 2, 0.35 + 0.15 * Math.sin(t + p.seed));
    }
    // the lanterns flicker: each its own uneven candle beat, gentle, never off
    for (const e of this.em) {
      if (e.kind !== 'lamp') continue;
      const f = 0.5 + 0.28 * Math.sin(t * 6.1 + e.ph) * Math.sin(t * 2.3 + e.ph * 1.7) + 0.12 * Math.sin(t * 13.7 + e.ph * 3.1);
      stamp(S.warm, e.x, e.y, e.r * 2.6, 0.22 * f);
    }
    // smoke and bubbles sit in the water rather than glowing
    g.globalCompositeOperation = 'source-over';
    for (const p of this.ps) {
      const f = p.age / p.life;
      if (p.k === 2) stamp(p.seed ? S.puff : S.smoke, p.x, p.y, p.size * (1.3 + f * 6), Math.min(1, f * 5) * (1 - f) * 1.5);
      else if (p.k === 3) stamp(S.bubble, p.x, p.y, p.size * 2, f > 0.92 ? (1 - f) * 8 : 0.75);
    }
    g.globalAlpha = 1;
  }
}
