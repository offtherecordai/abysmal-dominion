import SPOTS from './paintedfx-spots.json';

/**
 * Effects over the painted Dominion: the art comes alive without being changed.
 *
 *   windows   warm windows and doors breathe
 *   lava      hot openings throb and throw embers
 *   lights    cyan strips, screens and glass catch twinkling glints
 *   crystal   the Magma Core's crystal crackles with plasma arcs, sparks orbit it, its glow pulses
 *   stacks    chimneys and pipes breathe steam or smoke
 *   lamps     the deck's lamps glow and twinkle
 *   water     bubbles rise from the deck and specks of marine snow drift through the dome; a sheen sweeps the glass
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

const FLOOR = { w: 1199, h: 1312 };
const MAXP = 360;
const FPS = 24;
/** Resolution of the effects canvases, as a fraction of the floor painting. */
const MOVE_RES = 0.6, GLOW_RES = 0.5;
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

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
      core: glow(128, [[0, 'rgba(220,255,255,.9)'], [0.2, 'rgba(110,230,255,.55)'], [0.55, 'rgba(40,150,255,.18)'], [1, 'rgba(20,80,255,0)']]),
      ember: glow(16, [[0, 'rgba(255,240,180,1)'], [0.35, 'rgba(255,150,50,.9)'], [1, 'rgba(255,80,0,0)']]),
      puff: glow(64, [[0, 'rgba(245,252,255,.95)'], [0.4, 'rgba(215,235,250,.5)'], [1, 'rgba(180,210,235,0)']]),
      smoke: glow(64, [[0, 'rgba(48,56,70,.85)'], [0.45, 'rgba(58,66,80,.45)'], [1, 'rgba(70,78,92,0)']]),
      star: star(48), bubble: bubble(24), sheen: sheenBand(),
      snow: glow(8, [[0, 'rgba(220,245,255,.9)'], [1, 'rgba(220,245,255,0)']]),
    };
    document.addEventListener('visibilitychange', () => this.kick());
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
    for (const [, x, y, r] of DATA._floor?.e ?? []) this.em.push({ kind: 'lamp', x, y, r, ph: Math.random() * 6.28, acc: 0, steam: false });
    this.lights = this.em.filter((e) => e.kind === 'light');
    if (!this.ps.some((p) => p.k === 4)) for (let i = 0; i < 40; i++) this.ps.push(this.snow(true));
    this.paintGlows();
    this.draw();
  }

  attach(host: HTMLElement) { this.host = host; this.kick(); }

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
        if (!this.host.classList.contains('dragging')) { this.step(dt); this.draw(); }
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
      if (e.kind === 'crystal' && e === this.crystal && e.acc > 0.12) {
        e.acc = 0;
        // rising motes off the crystal
        this.add({ k: 5, x: e.x + rnd(-e.r, e.r) * 0.6, y: e.y + rnd(-e.r * 0.3, e.r * 0.6), vx: rnd(-5, 5), vy: rnd(-30, -14), age: 0, life: rnd(1.2, 2.2), size: rnd(2, 3.4), seed: Math.random() * 6.28 });
        if (Math.random() < 0.85) this.arc(e);
      }
    }
    // glints: a few a second, each on a light picked at random
    for (let n = Math.floor(rnd(0, 1) + dt * 9); n > 0 && this.lights.length; n--) {
      const e = this.lights[Math.floor(Math.random() * this.lights.length)];
      this.add({ k: 1, x: e.x + rnd(-e.r, e.r) * 0.7, y: e.y + rnd(-e.r, e.r) * 0.7, vx: 0, vy: 0, age: 0, life: rnd(0.45, 0.85), size: rnd(10, 18), seed: 0 });
    }
    // bubbles rising from the deck
    if (Math.random() < dt * 2.4) {
      const x = rnd(120, 1080), y = rnd(330, 1120);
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
    const e = this.crystal;
    if (e) {
      const pulse = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 1.6);
      stamp(S.core, e.x, e.y, e.r * (4.2 + pulse * 0.8), 0.32 + pulse * 0.18);
      if (!still) {
        // sparks orbiting the crystal on a tilted ring
        for (let i = 0; i < 7; i++) {
          const a = t * (0.9 + (i % 3) * 0.25) + i * 0.9, rx = e.r * (1.25 + (i % 2) * 0.25), ry = rx * 0.32;
          const x = e.x + Math.cos(a) * rx, y = e.y + e.r * 0.35 + Math.sin(a) * ry;
          const front = Math.sin(a) > 0 ? 1 : 0.45;
          stamp(S.star, x, y, 18 * front, 0.95 * front);
          for (let k = 1; k <= 4; k++) stamp(S.cyan, x - Math.cos(a - k * 0.09) * rx + Math.cos(a) * rx, y - Math.sin(a - k * 0.09) * ry + Math.sin(a) * ry, 14 - k * 2, 0.35 * front * (1 - k / 5));
        }
      }
    }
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
