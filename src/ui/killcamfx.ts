/**
 * Kill Cam clips, drawn rather than filmed: a top-down tactical read-out of one timeline event on a canvas.
 *
 * The scene is a wireframe trench with the fleet's lead sub in the lower left and the target in the upper right.
 * Four clips play over it: SONAR (a sweep finds the target), SKILL (a hero charges the fleet and marks the target),
 * VOLLEY (torpedoes, the blast, an electric shockwave, the target recoiling or breaking up) and COUNTER (the target
 * strikes back with a lash or a barrage, or the Defense Matrix turns it aside).
 *
 * Everything is a function of the clip clock, so a clip can be restarted, or jumped to its last frame, at any moment.
 * The viewer (./killcam) owns the frame loop and decides whether this canvas or an .mp4 is on screen.
 * Strictly cool colours: ice, cyan, cobalt and violet on navy.
 */
import type { Sfx } from '../platform/audio';

export type KcModel = 'kraken' | 'beast' | 'pack' | 'dome' | 'fleet';
export type KcKind = 'contact' | 'skill' | 'volley' | 'counter';

export interface ClipSpec {
  kind: KcKind; model: KcModel;
  /** Shapes the trench, so every battle is fought over its own ground. */
  seed: number;
  /** The result burned into the clip ("−150 HP", "+12% DMG", "BLOCKED"). */
  label: string;
  /** Boss-weight impacts, the target (volley) or the fleet (counter) destroyed by this event, and no damage done. */
  heavy: boolean; kill: boolean; blocked: boolean;
  /** Escorts drawn behind the lead sub (0 to 2). */
  escorts: number;
}
/** What a clip tells the viewer while it plays: each torpedo leaving its tube, the moment the hit lands, and sounds. */
export interface ClipHooks { launch(n: number): void; impact(): void; sfx(cue: Sfx): void }
export interface KcScene {
  resize(): void;
  /** Start a clip from its first frame. */
  play(spec: ClipSpec, hooks: ClipHooks): void;
  /** Advance by dt milliseconds and draw. True while the clip is still running (afterwards the scene idles). */
  frame(dt: number): boolean;
  /** Jump to the clip's last frame, firing whatever it still owed the viewer (no sounds). */
  finish(): void;
}

const W = 320, H = 240, TAU = Math.PI * 2;
type P = [number, number];
const SUB: P = [84, 180], TGT: P = [230, 84];
const AIM = Math.atan2(TGT[1] - SUB[1], TGT[0] - SUB[0]), AX = Math.cos(AIM), AY = Math.sin(AIM);
const BOW: P = [SUB[0] + AX * 36, SUB[1] + AY * 36];
const RANGE = Math.hypot(TGT[0] - SUB[0], TGT[1] - SUB[1]);
const DUR: Record<KcKind, number> = { contact: 2600, skill: 2500, volley: 3100, counter: 2700 };
const V_HIT = 1300, C_HIT = 900;
const INK = { ice: '#e6f9ff', pale: '#bfeaff', cyan: '#67e8f9', sky: '#38bdf8', cobalt: '#3b82f6', violet: '#a78bfa', lilac: '#ddd6fe' };
const TINT: Record<KcModel, string> = { kraken: '#d6f3ff', beast: '#d6f3ff', pack: '#c9ecff', dome: '#9bdcff', fleet: '#c4b5fd' };

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (v: number) => 1 - (1 - clamp(v)) ** 3;
const smooth = (v: number) => { const c = clamp(v); return c * c * (3 - 2 * c); };
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const bell = (v: number) => Math.sin(clamp(v) * Math.PI);
const bez = (a: P, b: P, c: P, u: number): P => { const v = 1 - u; return [v * v * a[0] + 2 * v * u * b[0] + u * u * c[0], v * v * a[1] + 2 * v * u * b[1] + u * u * c[1]]; };
function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}
const hash = (x: number, y: number, s: number) => { const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); };
function noise(x: number, y: number, s: number) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = smooth(x - xi), fy = smooth(y - yi);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

interface Part { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; color: string }
interface Torp { t0: number; dur: number; a: P; b: P; c: P; hit: boolean }
interface Cue { at: number; run: () => void; done: boolean }
interface Pose { dx: number; dy: number; flash: number; alpha: number; derez: number; flare: number }
const rest = (): Pose => ({ dx: 0, dy: 0, flash: 0, alpha: 1, derez: 0, flare: 0 });

/** The trench, drawn once per battle: a height field (flat floor, walls rising to either side) as a mesh of lines. */
function paintTrench(g: CanvasRenderingContext2D, seed: number) {
  const bg = g.createRadialGradient(W * 0.56, H * 0.46, 8, W * 0.5, H * 0.5, W * 0.74);
  bg.addColorStop(0, '#07294f'); bg.addColorStop(0.55, '#03152e'); bg.addColorStop(1, '#010915');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const ph = ((seed % 97) / 97) * TAU;
  const mid = (x: number) => 206 - 152 * (x / W) + Math.sin((x / W) * TAU * 0.9 + ph) * 11;
  const half = (x: number) => 39 + Math.sin((x / W) * 5.2 + ph * 1.7) * 6;
  const rise = (x: number, y: number) => smooth((Math.abs(y - mid(x)) * 0.8 - half(x)) / 30) * (0.8 + 0.55 * noise(x * 0.045, y * 0.045, seed));
  const pt = (x: number, y: number): [number, number, number] => { const h = rise(x, y); return [x, y - h * 15, h]; };
  g.lineCap = 'round'; g.lineWidth = 0.7; g.strokeStyle = '#4cc4ff';
  const seg = (a: [number, number, number], b: [number, number, number]) => {
    const h = (a[2] + b[2]) / 2;
    g.globalAlpha = 0.05 + Math.min(0.5, Math.abs(a[2] - b[2]) * 2.4) + (h > 0.06 && h < 0.78 ? 0.2 : 0);
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
  };
  const S = 8;
  for (let y = -8; y <= H + 24; y += S) for (let x = -8; x < W + 8; x += S) seg(pt(x, y), pt(x + S, y));
  for (let x = -8; x <= W + 8; x += S) for (let y = -8; y < H + 24; y += S) seg(pt(x, y), pt(x, y + S));
  // The fleet's sonar range, as arcs across the trench floor.
  g.strokeStyle = INK.sky; g.lineWidth = 0.6; g.setLineDash([2, 5]);
  for (const [r, a] of [[62, 0.1], [118, 0.08], [174, 0.06]]) { g.globalAlpha = a; g.beginPath(); g.arc(SUB[0], SUB[1], r, AIM - 0.95, AIM + 0.95); g.stroke(); }
  g.setLineDash([]); g.globalAlpha = 1;
  const vig = g.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, W * 0.7);
  vig.addColorStop(0, '#01091500'); vig.addColorStop(1, '#010915cc');
  g.fillStyle = vig; g.fillRect(0, 0, W, H);
}

/** Two edges and cross rungs along a spine: tentacles and bodies as wire mesh. Adds to the current path. */
function ribbon(g: CanvasRenderingContext2D, pts: P[], width: (u: number) => number) {
  const L: P[] = [], R: P[] = [], n = pts.length - 1;
  for (let i = 0; i <= n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, w = width(i / n);
    L.push([pts[i][0] - (dy / d) * w, pts[i][1] + (dx / d) * w]); R.push([pts[i][0] + (dy / d) * w, pts[i][1] - (dx / d) * w]);
  }
  g.moveTo(L[0][0], L[0][1]); for (const p of L) g.lineTo(p[0], p[1]);
  g.moveTo(R[0][0], R[0][1]); for (const p of R) g.lineTo(p[0], p[1]);
  for (let i = 0; i <= n; i += 2) { g.moveTo(L[i][0], L[i][1]); g.lineTo(R[i][0], R[i][1]); }
}

/** The Kraken from above: a ribbed mantle trailing away from the fleet, eight arms reaching toward it. */
function krakenPath(g: CanvasRenderingContext2D, tm: number, flare: number, s: number) {
  const L = (x: number, y: number): P => [(x * AX - y * AY) * s, (x * AY + y * AX) * s];
  const breathe = 1 + Math.sin(tm * 0.0022) * 0.05;
  const mc = L(24, 0);
  for (const w of [1, 0.62, 0.24]) { const st = L(24 + 24 * breathe, 0); g.moveTo(st[0], st[1]); g.ellipse(mc[0], mc[1], 24 * breathe * s, 13.5 * w * s, AIM, 0, TAU); }
  for (const u of [-0.6, -0.1, 0.45]) { const hgt = 13.5 * Math.sqrt(1 - u * u), a = L(24 + u * 24, -hgt), b = L(24 + u * 24, hgt); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
  g.moveTo(9.5 * s, 0); g.arc(0, 0, 9.5 * s, 0, TAU);
  for (const side of [-1, 1]) { const e = L(-1.5, side * 5); g.moveTo(e[0] + 1.9 * s, e[1]); g.arc(e[0], e[1], 1.9 * s, 0, TAU); }
  for (let i = 0; i < 8; i++) {
    const base = Math.PI + (i - 3.5) * 0.41 * (1 + flare * 0.22), len = 40 + ((i * 7) % 4) * 5 + flare * 9, curl = ((i % 2) * 2 - 1) * 0.55;
    const pts: P[] = [];
    for (let j = 0; j <= 10; j++) {
      const u = j / 10, ang = base + Math.sin(u * 3.2 - tm * 0.003 + i * 1.7) * (0.3 + flare * 0.45) * u + curl * u * u, r = 8 + u * len;
      pts.push(L(Math.cos(ang) * r, Math.sin(ang) * r));
    }
    ribbon(g, pts, (u) => (3.5 - 3 * u) * s);
  }
}

/** A Leviathan from above: a long, swimming body with its head toward the fleet. */
function beastPath(g: CanvasRenderingContext2D, tm: number, flare: number, s: number, ox = 0, oy = 0, phase = 0) {
  const a = AIM + Math.PI + 0.5, ca = Math.cos(a), sa = Math.sin(a);
  const L = (x: number, y: number): P => [ox + (x * ca - y * sa) * s, oy + (x * sa + y * ca) * s];
  const wave = (u: number) => Math.sin(u * 5.2 - tm * 0.004 + phase) * (3 + u * 9) * (1 + flare * 0.6);
  const pts: P[] = [];
  for (let j = 0; j <= 16; j++) { const u = j / 16; pts.push(L(44 - u * 96, wave(u))); }
  ribbon(g, pts, (u) => (1.4 + 9 * Math.sin(Math.PI * Math.min(1, u * 1.18 + 0.14)) * (1 - u * 0.3)) * s);
  const y0 = wave(0), nose = L(60, y0), j1 = L(44, y0 - 5.4), j2 = L(44, y0 + 5.4), eye = L(47, y0 - 2.2);
  g.moveTo(j1[0], j1[1]); g.lineTo(nose[0], nose[1]); g.lineTo(j2[0], j2[1]);
  const m = L(50, y0); g.moveTo(nose[0], nose[1]); g.lineTo(m[0], m[1]);
  g.moveTo(eye[0] + 1.3 * s, eye[1]); g.arc(eye[0], eye[1], 1.3 * s, 0, TAU);
  for (const side of [-1, 1]) {
    const yf = wave(0.26), f1 = L(20, yf + side * 9), f2 = L(6, yf + side * 21), f3 = L(4, yf + side * 9);
    g.moveTo(f1[0], f1[1]); g.lineTo(f2[0], f2[1]); g.lineTo(f3[0], f3[1]);
  }
  const yt = wave(1), tail = L(-52, yt), t1 = L(-63, yt - 8), t2 = L(-63, yt + 8);
  g.moveTo(t1[0], t1[1]); g.lineTo(tail[0], tail[1]); g.lineTo(t2[0], t2[1]);
}

/** A dome from a high three-quarter view: rings of latitude, meridians, a foundation ring and two turrets. */
function domePath(g: CanvasRenderingContext2D, s: number) {
  const R = 40 * s, cy = 16 * s;
  const at = (lat: number, lon: number): P => { const c = Math.cos(lat) * R; return [c * Math.cos(lon), cy + c * Math.sin(lon) * 0.36 - Math.sin(lat) * R * 0.86]; };
  for (const lat of [0, 0.42, 0.84, 1.22]) for (let j = 0; j <= 28; j++) { const p = at(lat, (j / 28) * TAU); if (j) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }
  for (let m = 0; m < 8; m++) for (let j = 0; j <= 8; j++) { const p = at((j / 8) * (Math.PI / 2), (m / 8) * TAU + 0.2); if (j) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }
  g.moveTo(R + 10 * s, cy + 3 * s); g.ellipse(0, cy + 3 * s, R + 10 * s, (R + 10 * s) * 0.36, 0, 0, TAU);
  for (const side of [-1, 1]) {
    const x = side * (R + 17 * s), y = cy + 2 * s;
    g.rect(x - 4 * s, y - 3 * s, 8 * s, 6 * s); g.moveTo(x, y); g.lineTo(x - AX * 13 * s, y - AY * 13 * s);
  }
}

/** A schematic sub, nose along +x. */
function drawSub(g: CanvasRenderingContext2D, x: number, y: number, ang: number, s: number, color: string, alpha: number, glow: number, hollow = false) {
  if (alpha <= 0.01) return;
  g.save(); g.translate(x, y); g.rotate(ang); g.scale(s, s);
  g.globalAlpha = alpha; g.strokeStyle = color; g.lineWidth = 1.15; g.lineJoin = 'round'; g.shadowColor = color; g.shadowBlur = glow;
  g.beginPath(); g.moveTo(-30, 0); g.bezierCurveTo(-30, -6, -18, -7, 0, -7); g.lineTo(18, -6); g.bezierCurveTo(28, -5, 34, -2, 34, 0);
  g.bezierCurveTo(34, 2, 28, 5, 18, 6); g.lineTo(0, 7); g.bezierCurveTo(-18, 7, -30, 6, -30, 0); g.closePath();
  if (!hollow) { g.fillStyle = '#04203fcc'; g.fill(); }
  g.stroke();
  g.shadowBlur = 0; g.globalAlpha = alpha * 0.7; g.lineWidth = 0.7; g.beginPath();
  for (const [rx, rh] of [[-20, 6.2], [-10, 6.9], [14, 6.2], [24, 4.6]]) { g.moveTo(rx, -rh); g.lineTo(rx, rh); }
  g.moveTo(-28, 0); g.lineTo(32, 0);
  for (const side of [-1, 1]) { g.moveTo(-26, side * 5); g.lineTo(-35, side * 11); g.lineTo(-32, side * 4); }
  g.moveTo(-31.5, -4.5); g.lineTo(-31.5, 4.5);
  g.stroke();
  g.globalAlpha = alpha; g.lineWidth = 1; g.beginPath(); g.rect(-5, -3.2, 13, 6.4);
  if (!hollow) { g.fillStyle = '#0a3764e6'; g.fill(); }
  g.stroke();
  if (!hollow) { g.fillStyle = INK.ice; g.beginPath(); g.arc(30, 0, 1.2, 0, TAU); g.fill(); }
  g.restore();
}

export function kcScene(canvas: HTMLCanvasElement): KcScene {
  const g = canvas.getContext('2d')!;
  let px = 1;                                   // device pixels per scene unit
  let land: HTMLCanvasElement | null = null, landKey = '';
  let spec: ClipSpec | null = null, hooks: ClipHooks | null = null, quiet = false;
  let t = 0, life = 0, running = false, seen = -1, foeGone = false, fleetGone = false;
  let cues: Cue[] = [], parts: Part[] = [], torps: Torp[] = [], rays: number[] = [], rnd = rng(7);

  const at = (ms: number, run: () => void) => cues.push({ at: ms, run, done: false });
  const sfx = (cue: Sfx) => { if (!quiet) hooks?.sfx(cue); };
  function burst(p: P, n: number, speed: number, colors: string[], ms: number, dir = 0, spread = Math.PI) {
    if (quiet) return;
    for (let i = 0; i < n; i++) {
      const a = dir + (rnd() - 0.5) * 2 * spread, v = speed * (0.35 + rnd() * 0.85);
      parts.push({ x: p[0], y: p[1], vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: ms * (0.5 + rnd() * 0.7), size: 1.1 + rnd() * 1.6, color: colors[i % colors.length] });
    }
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    if (r.width < 2) return;
    // The canvas covers its box (object-fit), so size the bitmap for whichever side sets the scale.
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(Math.max(r.width, (r.height * W) / H) * dpr), h = Math.round((w * H) / W);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    px = w / W; landKey = '';
    draw();
  }
  function ground() {
    if (!spec) return;
    const key = `${spec.seed}:${canvas.width}`;
    if (key === landKey && land) return;
    land ??= document.createElement('canvas');
    land.width = canvas.width; land.height = canvas.height; landKey = key;
    const lg = land.getContext('2d')!;
    lg.setTransform(px, 0, 0, px, 0, 0);
    paintTrench(lg, spec.seed);
  }

  function play(next: ClipSpec, h: ClipHooks) {
    spec = next; hooks = h; quiet = false;
    t = 0; running = true; seen = -1; foeGone = false; fleetGone = false; cues = []; parts = []; torps = [];
    rnd = rng(next.seed * 31 + next.kind.length * 7 + 3);
    rays = Array.from({ length: 18 }, (_, i) => (i / 18) * TAU + (rnd() - 0.5) * 0.3);
    const cool = [INK.ice, INK.cyan, INK.violet, INK.sky];
    if (next.kind === 'contact') at(80, () => sfx('ping'));
    if (next.kind === 'skill') {
      at(200, () => sfx('burst'));
      at(820, () => burst(BOW, 16, 120, [INK.violet, INK.lilac, INK.cyan], 620, AIM, 0.32));
      at(1500, () => { hooks?.impact(); sfx('ping'); burst(TGT, 14, 60, [INK.violet, INK.lilac], 700); });
    }
    if (next.kind === 'volley') {
      at(60, () => sfx('ping'));
      for (let i = 0; i < 4; i++) {
        const t0 = 420 + i * 90, side = [-24, 10, -9, 22][i];
        const c: P = [TGT[0] - AX * 12 + (rnd() - 0.5) * 14, TGT[1] - AY * 12 + (rnd() - 0.5) * 14];
        const a: P = [BOW[0] - AY * (i - 1.5) * 2.4, BOW[1] + AX * (i - 1.5) * 2.4];
        torps.push({ t0, dur: 860 - i * 50, a, b: [(a[0] + c[0]) / 2 - AY * side, (a[1] + c[1]) / 2 + AX * side], c, hit: false });
        at(t0, () => { hooks?.launch(i); if (i % 2 === 0) sfx('torpedo'); burst(a, 5, 34, [INK.ice, INK.cyan], 360, AIM, 0.5); });
      }
      at(V_HIT, () => {
        hooks?.impact(); sfx(next.blocked ? 'shield' : next.heavy ? 'heavyhit' : 'impact');
        if (!next.blocked) burst([TGT[0] - AX * 10, TGT[1] - AY * 10], next.heavy ? 54 : 44, 150, cool, 1150);
      });
      if (next.kill) at(V_HIT + 320, () => { sfx('wave'); burst(TGT, 46, 86, cool, 1400); });
    }
    if (next.kind === 'counter') {
      const lash = next.model === 'kraken' || next.model === 'beast';
      at(120, () => sfx(lash ? 'roar' : 'turret'));
      at(C_HIT, () => {
        hooks?.impact(); sfx(next.blocked ? 'shield' : next.heavy ? 'heavyhit' : 'impact');
        const p = strikePoint(next);
        burst(p, next.blocked ? 16 : 26, next.blocked ? 70 : 110, next.blocked ? [INK.cyan, INK.ice] : [INK.violet, INK.lilac, INK.ice], 800, AIM + Math.PI, next.blocked ? 1.2 : Math.PI);
      });
      if (next.kill) at(C_HIT + 300, () => { sfx('wave'); burst(SUB, 40, 80, [INK.cyan, INK.ice, INK.violet], 1300); });
    }
    ground();
  }

  const strikePoint = (s: ClipSpec): P => (s.blocked ? [SUB[0] + AX * 40, SUB[1] + AY * 40] : [SUB[0] + AX * 14, SUB[1] + AY * 14]);
  function settle() {
    if (!spec) return;
    running = false;
    foeGone = spec.kind === 'volley' && spec.kill;
    fleetGone = spec.kind === 'counter' && spec.kill;
  }

  function frame(dt: number): boolean {
    life += dt;
    if (running && spec) {
      t += dt;
      for (const c of cues) if (!c.done && t >= c.at) { c.done = true; c.run(); }
      for (const tp of torps) if (!tp.hit && t >= tp.t0 + tp.dur) { tp.hit = true; burst(tp.c, 7, 60, [INK.ice, INK.cyan], 420); }
      if (spec.kind === 'contact' && seen < 0 && sweepAngle() >= AIM) { seen = t; sfx('ping'); burst(TGT, 12, 40, [INK.cyan, INK.ice], 700); }
      if (t >= DUR[spec.kind]) settle();
    }
    const drag = Math.exp(-dt * 0.0026);
    for (const p of parts) { p.age += dt; p.x += (p.vx * dt) / 1000; p.y += (p.vy * dt) / 1000; p.vx *= drag; p.vy *= drag; }
    parts = parts.filter((p) => p.age < p.life);
    draw();
    return running;
  }

  function finish() {
    if (!spec) return;
    quiet = true;
    for (const c of cues) if (!c.done) { c.done = true; c.run(); }
    t = DUR[spec.kind]; seen = 0; parts = [];
    settle();
    draw();
  }

  // ---------------- Drawing ----------------
  const sweepAngle = () => AIM - 1.2 + 2.2 * smooth(span(t, 120, 2050));

  function sweep(phi: number, reach: number, alpha: number) {
    if (alpha <= 0.005) return;
    g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = INK.sky;
    const N = 16, w = 0.055;
    for (let i = 0; i < N; i++) {
      g.globalAlpha = alpha * (1 - i / N) ** 1.6;
      g.beginPath(); g.moveTo(SUB[0], SUB[1]); g.arc(SUB[0], SUB[1], reach, phi - (i + 1) * w, phi - i * w + 0.004); g.closePath(); g.fill();
    }
    g.globalAlpha = Math.min(1, alpha * 4); g.strokeStyle = INK.ice; g.lineWidth = 1;
    g.beginPath(); g.moveTo(SUB[0], SUB[1]); g.lineTo(SUB[0] + Math.cos(phi) * reach, SUB[1] + Math.sin(phi) * reach); g.stroke();
    g.restore();
  }
  /** A ring; with `jag`, a ragged electric one that crawls. */
  function ring(p: P, r: number, color: string, alpha: number, width: number, jag = 0) {
    if (alpha <= 0.01 || r <= 0.5) return;
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, alpha); g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round';
    g.beginPath();
    if (!jag) g.arc(p[0], p[1], r, 0, TAU);
    else {
      for (let i = 0; i < 56; i++) {
        const a = (i / 56) * TAU, rr = r + (noise(Math.cos(a) * 2.6 + 9, Math.sin(a) * 2.6 + life * 0.006, r > 60 ? 3 : 5) - 0.5) * jag * 2 + ((i * 7) % 3 - 1) * jag * 0.22;
        if (i) g.lineTo(p[0] + Math.cos(a) * rr, p[1] + Math.sin(a) * rr); else g.moveTo(p[0] + Math.cos(a) * rr, p[1] + Math.sin(a) * rr);
      }
      g.closePath();
    }
    g.stroke(); g.restore();
  }
  function arc(p: P, r: number, a0: number, a1: number, color: string, alpha: number, width: number) {
    if (alpha <= 0.01) return;
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, alpha); g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round';
    g.beginPath(); g.arc(p[0], p[1], r, a0, a1); g.stroke(); g.restore();
  }
  function glow(p: P, r: number, color: string, alpha: number) {
    if (alpha <= 0.01) return;
    const gr = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
    gr.addColorStop(0, color); gr.addColorStop(0.4, `${color}88`); gr.addColorStop(1, `${color}00`);
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, alpha); g.fillStyle = gr;
    g.beginPath(); g.arc(p[0], p[1], r, 0, TAU); g.fill(); g.restore();
  }
  function reticle(p: P, size: number, color: string, alpha: number) {
    if (alpha <= 0.01) return;
    g.save(); g.globalAlpha = Math.min(1, alpha); g.strokeStyle = color; g.lineWidth = 1.2; g.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = p[0] + sx * size, y = p[1] + sy * size; g.moveTo(x - sx * 9, y); g.lineTo(x, y); g.lineTo(x, y - sy * 9); }
    g.stroke(); g.restore();
  }
  function text(str: string, x: number, y: number, size: number, color: string, halo: string, alpha: number) {
    if (alpha <= 0.01 || !str) return;
    g.save(); g.globalAlpha = Math.min(1, alpha);
    g.font = `700 ${size}px Oswald, "Arial Narrow", "Segoe UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(str).width, cx = clamp(x, w / 2 + 8, W - w / 2 - 8);
    g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = '#010a18e6'; g.strokeText(str, cx, y);
    g.shadowColor = halo; g.shadowBlur = 8; g.fillStyle = color; g.fillText(str, cx, y);
    g.restore();
  }

  /** The blast: a white-blue core with a lens streak and rays, then a ragged shockwave, cyan outside and violet within. */
  function boom(p: P, q: number, big: number) {
    g.save(); g.globalCompositeOperation = 'lighter';
    const f0 = clamp(1 - q / 210);
    if (f0 > 0) { g.globalAlpha = f0 * 0.4; g.fillStyle = INK.pale; g.fillRect(-10, -10, W + 20, H + 20); }
    const c = clamp(1 - q / 520);
    if (c > 0) {
      const r = (10 + 74 * ease(q / 420)) * big, gr = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.25, '#d9f6ff'); gr.addColorStop(0.6, '#38bdf888'); gr.addColorStop(1, '#3b82f600');
      g.globalAlpha = c; g.fillStyle = gr; g.beginPath(); g.arc(p[0], p[1], r, 0, TAU); g.fill();
      g.globalAlpha = clamp(1 - q / 380); g.fillStyle = INK.ice;
      g.beginPath(); g.ellipse(p[0], p[1], (40 + 150 * ease(q / 240)) * big, 2.2 * c + 0.4, 0, 0, TAU); g.fill();
      g.globalAlpha = c * 0.9; g.strokeStyle = '#d9f6ff'; g.lineWidth = 1.1; g.beginPath();
      rays.forEach((a, i) => {
        const e = ease(q / (420 + (i % 5) * 40)), r1 = (14 + 86 * e) * big, r2 = r1 + 30 * (1 - e) + 4;
        g.moveTo(p[0] + Math.cos(a) * r1, p[1] + Math.sin(a) * r1); g.lineTo(p[0] + Math.cos(a) * r2, p[1] + Math.sin(a) * r2);
      });
      g.stroke();
    }
    g.restore();
    const w = span(q, 60, 1350);
    if (w > 0 && w < 1) {
      const R = (16 + 98 * ease(w)) * big;
      ring(p, R, INK.cyan, (1 - w) * 0.95, 2.2, 7); ring(p, R * 0.84, INK.violet, (1 - w) * 0.8, 3, 9); ring(p, R * 0.66, INK.cobalt, (1 - w) ** 2 * 0.65, 1.4, 6);
      glow(p, R * 0.8, INK.violet, (1 - w) ** 2 * 0.22);
    }
  }

  function target(s: ClipSpec, pose: Pose) {
    const tint = TINT[s.model], big = s.heavy ? 1.12 : 1;
    const shape = (color: string, alpha: number, blur: number, width: number) => {
      if (alpha <= 0.01) return;
      if (s.model === 'fleet') {
        for (const [ox, oy, sc] of [[22, 15, 0.72], [0, -27, 0.72], [0, 0, 0.95]]) drawSub(g, ox, oy, AIM + Math.PI, sc, color, alpha * (sc < 0.9 ? 0.7 : 1), blur, color !== tint);
        return;
      }
      g.strokeStyle = color; g.globalAlpha = alpha; g.shadowColor = color; g.shadowBlur = blur; g.lineWidth = width; g.lineJoin = 'round';
      g.beginPath();
      if (s.model === 'kraken') krakenPath(g, life, pose.flare, big);
      else if (s.model === 'beast') beastPath(g, life, pose.flare, big);
      else if (s.model === 'dome') domePath(g, big);
      else { beastPath(g, life, pose.flare, 0.5, 16, -20, 0); beastPath(g, life, pose.flare, 0.46, -18, 4, 2.1); beastPath(g, life, pose.flare, 0.42, 20, 24, 4.2); }
      g.stroke();
    };
    g.save(); g.translate(TGT[0] + pose.dx, TGT[1] + pose.dy);
    if (pose.derez > 0) { g.setLineDash([Math.max(0.6, 5 * (1 - pose.derez)), 2 + pose.derez * 16]); g.lineDashOffset = -pose.derez * 30; const sc = 1 + pose.derez * 0.4; g.scale(sc, sc); }
    shape(tint, pose.alpha * (1 - pose.derez), 5, 1);
    if (pose.flash > 0.02) { g.globalCompositeOperation = 'lighter'; shape('#ffffff', pose.flash * pose.alpha * (1 - pose.derez), 12, 1.7); }
    g.restore();
  }

  function fleet(s: ClipSpec, pose: Pose) {
    const a = pose.alpha * (1 - pose.derez), bob = Math.sin(life * 0.0018) * 0.8;
    g.save();
    if (pose.derez > 0) { g.setLineDash([Math.max(0.6, 5 * (1 - pose.derez)), 2 + pose.derez * 16]); g.lineDashOffset = -pose.derez * 30; }
    const escorts: P[] = [[-38, 12], [-18, 32]];
    for (let i = 0; i < Math.min(2, s.escorts); i++) drawSub(g, SUB[0] + escorts[i][0] + pose.dx * 0.5, SUB[1] + escorts[i][1] + pose.dy * 0.5 - bob, AIM, 0.66, INK.sky, a * 0.55, 3);
    drawSub(g, SUB[0] + pose.dx, SUB[1] + pose.dy + bob, AIM, 1, '#7ff3ff', a, 7);
    if (pose.flash > 0.02) { g.globalCompositeOperation = 'lighter'; drawSub(g, SUB[0] + pose.dx, SUB[1] + pose.dy + bob, AIM, 1, INK.lilac, a * pose.flash, 12, true); }
    g.restore();
  }

  function poses(s: ClipSpec): [Pose, Pose] {
    const foe = rest(), own = rest();
    if (!running) return [foe, own];
    if (s.kind === 'contact') {
      foe.alpha = seen < 0 ? 0.13 : 0.13 + 0.87 * ease((t - seen) / 380);
      foe.flash = seen < 0 ? 0 : clamp(1 - (t - seen) / 520);
    } else if (s.kind === 'skill') {
      own.flash = 0.6 * bell(span(t, 150, 1100));
      foe.flash = 0.7 * clamp(1 - Math.abs(t - 1560) / 280);
    } else if (s.kind === 'volley') {
      const q = t - V_HIT;
      if (q > 0 && !s.blocked) {
        const rec = Math.sin(Math.min(q / 110, 1) * Math.PI * 0.5) * Math.exp(-q / 300), push = (s.heavy ? 9 : 12) * rec, j = clamp(1 - q / 320) * 3;
        foe.dx = AX * push + (rnd() - 0.5) * j; foe.dy = AY * push + (rnd() - 0.5) * j;
        foe.flash = clamp(1 - q / 460); foe.flare = Math.exp(-q / 520);
      }
      if (s.kill) foe.derez = span(t, V_HIT + 280, V_HIT + 1250);
    } else {
      const lunge = Math.sin(Math.PI * span(t, 300, 1050)), reach = s.model === 'kraken' || s.model === 'beast' ? 12 : 3;
      foe.dx = -AX * reach * lunge; foe.dy = -AY * reach * lunge; foe.flare = lunge * 0.8;
      const q = t - C_HIT;
      if (q > 0 && !s.blocked) {
        const j = clamp(1 - q / 300) * 3, kick = 5 * Math.exp(-q / 200);
        own.flash = clamp(1 - q / 440); own.dx = (rnd() - 0.5) * j - AX * kick; own.dy = (rnd() - 0.5) * j - AY * kick;
      }
      if (s.kill) own.derez = span(t, C_HIT + 250, C_HIT + 1150);
    }
    return [foe, own];
  }

  function effects(s: ClipSpec, foe: Pose) {
    if (s.kind === 'contact') {
      sweep(sweepAngle(), 230, 0.36 * (1 - span(t, 2050, 2550)));
      if (seen >= 0) {
        for (const d of [0, 230]) { const q = span(t, seen + d, seen + d + 900); if (q > 0 && q < 1) ring(TGT, 12 + 54 * ease(q), INK.cyan, (1 - q) * 0.85, 1.4); }
        const q = t - seen;
        reticle(TGT, 58 - 14 * ease(q / 300), INK.cyan, clamp(q / 160) * (1 - span(q, 900, 1300)));
        text(s.label, TGT[0] - 4, TGT[1] + 70, 12, INK.ice, INK.cyan, clamp(q / 160) * (1 - span(q, 950, 1350)));
      }
      return;
    }
    if (s.kind === 'skill') {
      glow(SUB, 40, INK.violet, 0.5 * bell(span(t, 100, 1300)));
      for (let i = 0; i < 3; i++) { const q = span(t, i * 170, i * 170 + 620); if (q > 0 && q < 1) ring(SUB, 64 - 52 * ease(q), i % 2 ? INK.cyan : INK.violet, q * 0.9, 1.6); }
      for (let i = 0; i < 3; i++) {
        const q = span(t, 820 + i * 140, 1500 + i * 140);
        if (q > 0 && q < 1) arc(SUB, 28 + (RANGE - 34) * smooth(q), AIM - 0.4 + q * 0.12, AIM + 0.4 - q * 0.12, i % 2 ? INK.lilac : INK.violet, (1 - q * 0.55) * 0.9, 2.3 - i * 0.5);
      }
      const q = span(t, 1500, 2300);
      if (q > 0) {
        if (q < 1) ring(TGT, 16 + 34 * ease(q), INK.violet, (1 - q) * 0.9, 1.8);
        reticle(TGT, 56 - 12 * ease(q), INK.violet, clamp(q * 5) * (1 - span(t, 2150, 2480)));
        text(s.label, TGT[0] - 62, TGT[1] - 30 - 8 * ease(q), 14, INK.lilac, INK.violet, clamp(q * 5) * (1 - span(t, 2150, 2480)));
      }
      return;
    }
    if (s.kind === 'volley') {
      const lock = span(t, 0, 340), q = t - V_HIT;
      reticle(TGT, 76 - 22 * ease(lock), INK.cyan, lock * (q < 0 ? 0.55 + 0.45 * Math.abs(Math.sin(t * 0.016)) : clamp(1 - q / 200)));
      g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; g.strokeStyle = INK.sky;
      for (const tp of torps) {
        const u = (t - tp.t0) / tp.dur;
        if (u <= 0 || u >= 1) continue;
        const e = u * u * 0.35 + u * 0.65;
        for (let j = 0; j < 9; j++) {
          const a = bez(tp.a, tp.b, tp.c, Math.max(0, e - (j + 1) * 0.032)), b = bez(tp.a, tp.b, tp.c, Math.max(0, e - j * 0.032));
          g.globalAlpha = (1 - j / 9) * 0.8; g.lineWidth = 2.8 * (1 - j / 10); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
        }
        const head = bez(tp.a, tp.b, tp.c, e);
        glow(head, 10, INK.pale, 1);
        g.globalAlpha = 1; g.fillStyle = '#ffffff'; g.beginPath(); g.arc(head[0], head[1], 1.7, 0, TAU); g.fill();
      }
      g.restore();
      if (q > 0) {
        const p: P = [TGT[0] - AX * 10, TGT[1] - AY * 10], fade = clamp(q / 120) * (1 - span(q, 1150, 1650));
        if (s.blocked) { const w = span(q, 0, 700); ring(TGT, 46 + 16 * ease(w), INK.cyan, (1 - w) * 0.9, 2); glow(p, 26, INK.cyan, (1 - w) * 0.6); }
        else boom(p, q, s.heavy ? 1.2 : 1);
        text(s.label, TGT[0] - 62 + foe.dx * 0.3, TGT[1] - 26 - 14 * ease(q / 900), 16, INK.ice, INK.cyan, fade);
        if (s.kill) text('TARGET DESTROYED', TGT[0] - 62, TGT[1] - 9 - 14 * ease(q / 900), 9.5, INK.cyan, INK.sky, clamp((q - 300) / 160) * (1 - span(q, 1250, 1700)));
      }
      return;
    }
    // Counter-attack.
    const q = t - C_HIT, hit = strikePoint(s), lash = s.model === 'kraken' || s.model === 'beast';
    if (s.blocked) {
      const up = span(t, 150, 450) * (1 - span(t, 2200, 2650)), flash = q > 0 ? clamp(1 - q / 480) : 0;
      for (const r of [40, 43.5]) arc(SUB, r, AIM - 0.95, AIM + 0.95, INK.cyan, up * (0.45 + flash * 0.55), r > 41 ? 0.8 : 1.6);
      g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = up * (0.35 + flash * 0.5); g.strokeStyle = INK.cyan; g.lineWidth = 0.7; g.beginPath();
      for (let i = 0; i <= 10; i++) { const a = AIM - 0.95 + i * 0.19; g.moveTo(SUB[0] + Math.cos(a) * 40, SUB[1] + Math.sin(a) * 40); g.lineTo(SUB[0] + Math.cos(a + 0.095) * 43.5, SUB[1] + Math.sin(a + 0.095) * 43.5); }
      g.stroke(); g.restore();
      if (q > 0) { const w = span(q, 0, 620); arc(SUB, 44 + 10 * ease(w), AIM - 0.8, AIM + 0.8, INK.ice, (1 - w) * 0.9, 1.6); glow(hit, 22, INK.cyan, (1 - w) * 0.7); }
    }
    if (lash) {
      const from: P = [TGT[0] + foe.dx - AX * 16, TGT[1] + foe.dy - AY * 16], ctl: P = [(from[0] + hit[0]) / 2 - AY * 44, (from[1] + hit[1]) / 2 + AX * 44];
      const u1 = smooth(span(t, 470, C_HIT)), u0 = smooth(span(t, 640, C_HIT + 330));
      if (u1 > u0 + 0.01) {
        const L: P[] = [], R: P[] = [], N = 14;
        for (let i = 0; i <= N; i++) {
          const f = i / N, u = u0 + (u1 - u0) * f, p = bez(from, ctl, hit, u), n = bez(from, ctl, hit, Math.min(1, u + 0.02));
          const dx = n[0] - p[0], dy = n[1] - p[1], d = Math.hypot(dx, dy) || 1, w = 0.4 + 4.2 * Math.sin(Math.PI * (0.15 + 0.85 * f)) ** 0.7;
          L.push([p[0] - (dy / d) * w, p[1] + (dx / d) * w]); R.push([p[0] + (dy / d) * w, p[1] - (dx / d) * w]);
        }
        g.save(); g.globalCompositeOperation = 'lighter'; g.shadowColor = INK.violet; g.shadowBlur = 10; g.fillStyle = '#9f7bff'; g.globalAlpha = 0.85;
        g.beginPath(); g.moveTo(L[0][0], L[0][1]); for (const p of L) g.lineTo(p[0], p[1]); for (let i = N; i >= 0; i--) g.lineTo(R[i][0], R[i][1]); g.closePath(); g.fill();
        g.shadowBlur = 0; g.strokeStyle = INK.ice; g.lineWidth = 0.9; g.globalAlpha = 0.85; g.beginPath();
        for (let i = 0; i <= N; i++) { const x = (L[i][0] + R[i][0]) / 2, y = (L[i][1] + R[i][1]) / 2; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
        g.stroke(); g.restore();
      }
    } else {
      g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
      [[-30, 12], [0, -4], [28, 14]].forEach(([ox, oy], i) => {
        const u = span(t, 480 + i * 130, C_HIT + i * 130);
        if (u <= 0 || u >= 1) return;
        const from: P = [TGT[0] + ox, TGT[1] + oy], to: P = [hit[0] + (i - 1) * 5, hit[1] + (i - 1) * 4];
        const at2 = (v: number): P => [from[0] + (to[0] - from[0]) * v, from[1] + (to[1] - from[1]) * v], a = at2(Math.max(0, u - 0.16)), b = at2(u);
        g.globalAlpha = 0.9; g.strokeStyle = INK.violet; g.lineWidth = 2.6; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
        g.strokeStyle = INK.ice; g.lineWidth = 1; g.beginPath(); g.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); g.lineTo(b[0], b[1]); g.stroke();
        glow(b, 8, INK.lilac, 0.9);
      });
      g.restore();
    }
    if (q > 0) {
      const fade = clamp(q / 120) * (1 - span(q, 1100, 1600));
      if (!s.blocked) {
        const f0 = clamp(1 - q / 200);
        if (f0 > 0) { g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = f0 * 0.3; g.fillStyle = INK.lilac; g.fillRect(-10, -10, W + 20, H + 20); g.restore(); }
        glow(hit, 44, INK.lilac, clamp(1 - q / 340));
        for (const d of [0, 160]) { const w = span(q, d, d + 760); if (w > 0 && w < 1) ring(hit, 8 + 50 * ease(w), d ? INK.cyan : INK.violet, (1 - w) * 0.9, d ? 1.4 : 2.4, d ? 0 : 5); }
      }
      text(s.label, SUB[0] + 58, SUB[1] - 34 - 12 * ease(q / 900), 15, s.blocked ? INK.ice : INK.lilac, s.blocked ? INK.cyan : INK.violet, fade);
      if (s.kill) text('FLEET LOST', SUB[0] + 58, SUB[1] - 18 - 12 * ease(q / 900), 9.5, INK.violet, INK.violet, clamp((q - 300) / 160) * (1 - span(q, 1250, 1700)));
    }
  }

  function draw() {
    const s = spec;
    if (!s || !canvas.width) return;
    ground();
    g.setTransform(px, 0, 0, px, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.shadowBlur = 0; g.setLineDash([]);
    const hitAt = s.kind === 'volley' ? V_HIT : s.kind === 'counter' ? C_HIT : -1;
    const shake = running && hitAt > 0 && t > hitAt && !s.blocked ? clamp(1 - (t - hitAt) / 380) * (s.heavy ? 5 : 3.5) : 0;
    const sx = (rnd() - 0.5) * shake, sy = (rnd() - 0.5) * shake;
    if (land) g.drawImage(land, -6 + sx, -6 + sy, W + 12, H + 12);
    g.save(); g.translate(sx, sy);
    if (!running && !fleetGone) sweep(life * 0.0011, 230, 0.13);
    const [foe, own] = poses(s);
    if (!foeGone) target(s, foe);
    if (!fleetGone) fleet(s, own);
    if (running) effects(s, foe);
    g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    for (const p of parts) {
      const q = p.age / p.life;
      g.globalAlpha = Math.min(1, (1 - q) * 1.5) * (0.7 + 0.3 * Math.sin(p.age * 0.03 + p.x));
      g.strokeStyle = p.color; g.lineWidth = p.size * (1 - q * 0.5);
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.06, p.y - p.vy * 0.06); g.stroke();
    }
    g.restore(); g.restore();
  }

  return { resize, play, frame, finish };
}
