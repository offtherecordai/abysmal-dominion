/**
 * The battle crucible: the deep-sea floor behind every fight, and the particle layer its combat effects are drawn on.
 *
 * Floor: a painted backdrop dropped in at public/images/battle_crucible_bg.png is used when it loads. Without one the seabed
 * is painted once per battle on a canvas: silt and sand ripples, trench fissures, rock outcrops, sunken ruins (colonnades,
 * steps, fallen column drums, a broken arch), dim coral and caustic light pools.
 * Effects: torpedo trails, muzzle flashes, impact shockwaves, sparks and bubbles on one additive canvas, stepped by the
 * battle clock so 1x / 2x apply to them too.
 * Strictly cool colours throughout: cyan, electric blue, emerald and violet on cobalt and navy.
 */
const TAU = Math.PI * 2;
type Rnd = () => number;
function mulberry(seed: number): Rnd {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hsl = (h: number, s: number, l: number, a = 1) => `hsla(${(((h % 360) + 360) % 360).toFixed(1)},${s}%,${Math.max(0, Math.min(100, l)).toFixed(1)}%,${a})`;

// ---------------- Painted backdrop (optional) ----------------
/** Drop a portrait painting here (public/images/battle_crucible_bg.png) and every battle uses it instead of the drawn seabed. */
export const CRUCIBLE_BG = `${import.meta.env.BASE_URL}images/battle_crucible_bg.png`;
let painted = false, probe: Promise<boolean> | null = null;
/** Looks for the painted backdrop once; resolves true when it has loaded. */
export function crucibleImage(): Promise<boolean> {
  return (probe ??= new Promise<boolean>((done) => {
    if (typeof Image === 'undefined') { done(false); return; }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { painted = img.naturalWidth > 1; done(painted); };
    img.onerror = () => done(false);
    img.src = CRUCIBLE_BG;
  }));
}
export const cruciblePainted = () => painted;

// ---------------- Caustic light web ----------------
let causticCanvas: HTMLCanvasElement | null = null, causticData = '';
/** A tileable web of light (cell-noise ridges), as cast on the seabed through moving water. */
function causticTile(): HTMLCanvasElement {
  if (causticCanvas) return causticCanvas;
  const N = 160, cells = 4, cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const ctx = cv.getContext('2d')!, img = ctx.createImageData(N, N), rnd = mulberry(77), pts: number[] = [];
  for (let i = 0; i < cells * cells; i++) pts.push(0.15 + rnd() * 0.7, 0.15 + rnd() * 0.7);
  const wrap = (v: number) => ((v % cells) + cells) % cells;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x / N) * cells + Math.sin((y / N) * TAU * 2) * 0.16, v = (y / N) * cells + Math.cos((x / N) * TAU * 2) * 0.16;
    const cx = Math.floor(u), cy = Math.floor(v);
    let d1 = 9, d2 = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = cx + i, gy = cy + j, k = (wrap(gy) * cells + wrap(gx)) * 2, d = Math.hypot(gx + pts[k] - u, gy + pts[k + 1] - v);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    const e = Math.max(0, 1 - (d2 - d1) / 0.3), o = (y * N + x) * 4;
    img.data[o] = 165; img.data[o + 1] = 243; img.data[o + 2] = 255; img.data[o + 3] = Math.round(e * e * e * 0.85 * 255);
  }
  ctx.putImageData(img, 0, 0);
  return (causticCanvas = cv);
}
/** The caustic web as a CSS image, for the drifting shimmer over the light pools. */
export function causticUrl(): string {
  if (!causticData) { try { causticData = causticTile().toDataURL('image/png'); } catch { causticData = ''; } }
  return causticData;
}

// ---------------- The seabed ----------------
/** Where the light pools fall (fractions of the crucible: centre x, y and radii): the CSS shimmer is masked to the same spots. */
export const LIGHT_POOLS: [number, number, number, number][] = [[0.56, 0.54, 0.6, 0.27], [0.2, 0.63, 0.32, 0.13], [0.76, 0.29, 0.32, 0.1], [0.3, 0.89, 0.34, 0.1], [0.82, 0.8, 0.28, 0.1]];

/** Soft cloud noise (three octaves of value noise), seeded. */
function cloud(seed: number) {
  const lat = (ix: number, iy: number) => { let n = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const v = (x: number, y: number) => { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), a = lat(ix, iy), b = lat(ix + 1, iy), c = lat(ix, iy + 1), d = lat(ix + 1, iy + 1); return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy; };
  return (x: number, y: number) => v(x, y) * 0.5 + v(x * 2.1 + 7.3, y * 2.1 + 1.7) * 0.3 + v(x * 4.3 + 3.1, y * 4.3 + 9.2) * 0.2;
}
/** A small canvas of light and dark mottling, stretched over the floor (or the stonework) to break up flat colour. */
function mottle(nw: number, nh: number, fx: number, fy: number, seed: number, light: [number, number, number], lightA: number, darkA: number): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = nw; cv.height = nh;
  const ctx = cv.getContext('2d')!, img = ctx.createImageData(nw, nh), n = cloud(seed);
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const v = (n((x / nw) * fx, (y / nh) * fy) - 0.5) * 2.4, o = (y * nw + x) * 4, a = Math.min(1, Math.pow(Math.abs(v), 1.15));
    if (v > 0) { img.data[o] = light[0]; img.data[o + 1] = light[1]; img.data[o + 2] = light[2]; img.data[o + 3] = a * lightA * 255; }
    else { img.data[o] = 1; img.data[o + 1] = 7; img.data[o + 2] = 18; img.data[o + 3] = a * darkA * 255; }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

/** Paint the deep-sea floor: `w` × `h` in CSS pixels, tinted toward `hue`, details varied by `seed`. */
export function paintSeabed(cv: HTMLCanvasElement, w: number, h: number, hue: number, seed = 7) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.max(2, Math.round(w * dpr)); cv.height = Math.max(2, Math.round(h * dpr));
  const main = cv.getContext('2d');
  if (!main) return;
  main.setTransform(dpr, 0, 0, dpr, 0, 0);
  let ctx: CanvasRenderingContext2D = main;
  const rnd = mulberry(seed), R = (a: number, b: number) => a + rnd() * (b - a);
  const u = Math.min(w, h * 0.62) / 400; // detail scale: one unit is a pixel on a 400-wide phone
  const H0 = 190 + ((((hue - 190) % 360) + 540) % 360 - 180) * 0.2; // seabed teal, leaning a little toward the mode's hue
  const st = (l: number, a = 1) => hsl(H0 - 5, 25, l * 1.24, a); // weathered stone
  const poly = (p: number[], fill: string | CanvasGradient) => { ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
  const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, lw = 1) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); };
  /** A soft elliptical glow or shadow that fades to nothing at its edge. */
  const soft = (x: number, y: number, rx: number, ry: number, hh: number, s: number, l: number, a: number, mid = 0.5) => {
    ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, hsl(hh, s, l, a)); g.addColorStop(mid, hsl(hh, s, l, a * 0.45)); g.addColorStop(1, hsl(hh, s, l, 0));
    ctx.fillStyle = g; ctx.fillRect(-rx, -rx, rx * 2, rx * 2); ctx.restore();
  };
  const shade = (x: number, y: number, rx: number, ry: number, a = 0.5) => soft(x, y, rx, ry, 212, 90, 2, a);

  // ---- Water column to floor: navy above, lit teal silt through the middle ----
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, hsl(H0 + 24, 72, 4)); base.addColorStop(0.16, hsl(H0 + 12, 66, 9)); base.addColorStop(0.36, hsl(H0 + 2, 60, 17)); base.addColorStop(0.56, hsl(H0, 58, 20.5));
  base.addColorStop(0.8, hsl(H0 + 4, 60, 15)); base.addColorStop(1, hsl(H0 + 12, 66, 8));
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  // Uneven ground: clouded silt, then broad swells
  const nw = Math.ceil(w / 3), nh = Math.ceil(h / 3);
  ctx.drawImage(mottle(nw, nh, 6, 6 * (h / w) * 1.7, seed, [96, 214, 226], 0.16, 0.5), 0, 0, w, h);
  ctx.drawImage(mottle(nw, nh, 17, 17 * (h / w) * 1.5, seed + 5, [130, 226, 236], 0.07, 0.26), 0, 0, w, h);
  for (let i = 0; i < 26; i++) { const lightUp = rnd() < 0.5, r = R(50, 150) * u; soft(R(0, w), R(h * 0.12, h), r, r * R(0.35, 0.6), H0 + R(-10, 12), lightUp ? 62 : 80, lightUp ? 40 : 3, lightUp ? 0.06 : 0.16); }
  // Sand ripples: sets of curved ridges, each with a lit crest and a shadowed trough
  for (let i = 0; i < 11; i++) {
    const cx = R(0, w), cy = R(h * 0.18, h), ang = R(-0.45, 0.45), n = 7 + Math.floor(rnd() * 7), len = R(110, 230) * u, gap = R(7, 11) * u, amp = R(2.5, 6) * u, ph = R(0, TAU);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
    for (let k = 0; k < n; k++) for (let pass = 0; pass < 2; pass++) {
      const y0 = (k - n / 2) * gap + pass * 2 * u, fade = 1 - Math.abs(k - n / 2) / (n / 2 + 1);
      const g = ctx.createLinearGradient(-len / 2, 0, len / 2, 0), col = pass ? hsl(H0 + 12, 80, 2, 0.26 * fade) : hsl(H0 - 6, 60, 66, 0.085 * fade), clear = pass ? hsl(H0 + 12, 80, 2, 0) : hsl(H0 - 6, 60, 66, 0);
      g.addColorStop(0, clear); g.addColorStop(0.3, col); g.addColorStop(0.7, col); g.addColorStop(1, clear);
      ctx.beginPath();
      for (let x = -len / 2; x <= len / 2; x += 6 * u) { const y = y0 + Math.sin(x / (30 * u) + ph + k * 0.45) * amp; if (x === -len / 2) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.strokeStyle = g; ctx.lineWidth = (pass ? 2.4 : 1.3) * u; ctx.stroke();
    }
    ctx.restore();
  }
  // Silt grain
  const grains = Math.round((w * h) / 42);
  for (let i = 0; i < grains; i++) {
    const lightUp = rnd() < 0.45, s = R(0.6, 1.5);
    ctx.fillStyle = lightUp ? hsl(H0 - 8, 50, 74, R(0.05, 0.15)) : hsl(H0 + 16, 80, 2, R(0.1, 0.26));
    ctx.fillRect(R(0, w), R(h * 0.08, h), s, s);
  }

  // ---- Primitives, lit from the upper left, seen from above and in front ----
  /** A stone block: front face, lit top face and shadowed right side. (x, y) is its front-left foot. */
  const box = (x: number, y: number, bw: number, d: number, bh: number, l = 26) => {
    const ox = d * 0.5, oy = d * 0.42;
    poly([x + bw, y, x + bw, y - bh, x + bw + ox, y - bh - oy, x + bw + ox, y - oy], st(l * 0.36));
    poly([x, y, x + bw, y, x + bw, y - bh, x, y - bh], st(l * 0.66));
    poly([x, y - bh, x + bw, y - bh, x + bw + ox, y - bh - oy, x + ox, y - bh - oy], st(l));
    line(x, y - bh, x + bw, y - bh, st(l + 18, 0.5), 0.9 * u);
    line(x, y, x + bw, y, st(2, 0.5), 0.9 * u);
  };
  const moss = (x: number, y: number, r: number, n = 4) => { for (let i = 0; i < n; i++) soft(x + R(-r, r), y + R(-r, r) * 0.6, R(2.5, 6) * u, R(1.6, 3.6) * u, 162, 58, 34, 0.4); };
  const chips = (x: number, y: number, n: number, spread: number) => {
    for (let i = 0; i < n; i++) { const px = x + R(-spread, spread), py = y + R(-spread, spread) * 0.45, s = R(2.5, 7) * u; shade(px + s * 0.4, py + s * 0.3, s * 1.5, s * 0.6, 0.45); box(px, py, s * R(0.9, 1.6), s * R(0.6, 1.1), s * R(0.4, 0.9), R(20, 30)); }
  };
  /** A fluted column standing at (x, y): 0 whole with its capital, 1 snapped off, 2 a low stump. */
  const column = (x: number, y: number, r: number, ch: number, kind: 0 | 1 | 2) => {
    const sg = ctx.createLinearGradient(x, y, x + ch * 0.62, y + ch * 0.2);
    sg.addColorStop(0, 'rgba(0,5,12,.6)'); sg.addColorStop(1, 'rgba(0,5,12,0)');
    poly([x - r, y - r * 0.2, x + r, y + r * 0.45, x + r + ch * 0.62, y + r * 0.45 + ch * 0.2, x - r + ch * 0.62, y - r * 0.2 + ch * 0.2], sg);
    box(x - r * 1.55, y + r * 0.5, r * 2.5, r * 1.3, r * 0.5, 27);
    const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
    g.addColorStop(0, st(22)); g.addColorStop(0.26, st(39)); g.addColorStop(0.58, st(23)); g.addColorStop(1, st(8));
    ctx.beginPath();
    if (kind === 0) { ctx.moveTo(x - r, y - ch); ctx.lineTo(x + r, y - ch); } else {
      ctx.moveTo(x - r, y - ch + r * 0.5); ctx.lineTo(x - r * 0.55, y - ch - r * 0.5); ctx.lineTo(x - r * 0.1, y - ch + r * 0.35); ctx.lineTo(x + r * 0.4, y - ch - r * 0.15); ctx.lineTo(x + r, y - ch + r * 0.9);
    }
    ctx.lineTo(x + r, y); ctx.ellipse(x, y, r, r * 0.4, 0, 0, Math.PI); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    for (const k of [-0.62, -0.22, 0.2, 0.6]) { // fluting
      line(x + k * r, y - ch + r * 0.6, x + k * r, y + Math.sqrt(1 - k * k) * r * 0.4, st(3, 0.36), 0.9 * u);
      line(x + k * r - 0.9 * u, y - ch + r * 0.6, x + k * r - 0.9 * u, y + Math.sqrt(1 - k * k) * r * 0.4, st(56, 0.12), 0.7 * u);
    }
    for (let yy = y - ch + r * 2.2; yy < y - r; yy += r * 2.1) { ctx.beginPath(); ctx.ellipse(x, yy, r, r * 0.4, 0, 0, Math.PI); ctx.strokeStyle = st(2, 0.45); ctx.lineWidth = 0.9 * u; ctx.stroke(); }
    if (kind === 0) { box(x - r * 1.3, y - ch + r * 0.25, r * 2.05, r * 1.1, r * 0.42, 31); box(x - r * 1.6, y - ch - r * 0.15, r * 2.6, r * 1.3, r * 0.4, 35); }
    else poly([x - r, y - ch + r * 0.5, x - r * 0.55, y - ch - r * 0.5, x - r * 0.1, y - ch + r * 0.35, x - r * 0.5, y - ch + r * 0.75], st(42, 0.9));
    soft(x, y + r * 0.3, r * 1.6, r * 0.6, 212, 90, 2, 0.4); // settled into the silt
    moss(x, y + r * 0.2, r * 1.3, 3); if (kind !== 0) moss(x, y - ch + r * 0.4, r * 0.8, 2);
  };
  /** A lintel carried across two column tops. */
  const beam = (x1: number, x2: number, yTop: number, r: number) => { box(x1 - r * 1.7, yTop - r * 0.5, x2 - x1 + r * 3, r * 1.5, r * 1.05, 33); line(x1 - r * 1.2, yTop - r * 1.02, x2 + r * 1.2, yTop - r * 1.02, st(3, 0.45), 0.8 * u); };
  /** A fallen column drum lying on the silt. */
  const drum = (x: number, y: number, len: number, r: number, ang: number) => {
    shade(x + Math.cos(ang) * len * 0.5 + r * 0.5, y + Math.sin(ang) * len * 0.5 + r * 0.9, len * 0.62, r * 0.9, 0.55);
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    const g = ctx.createLinearGradient(0, -r, 0, r);
    g.addColorStop(0, st(40)); g.addColorStop(0.45, st(25)); g.addColorStop(1, st(7));
    ctx.fillStyle = g; ctx.fillRect(0, -r, len, r * 2);
    for (const k of [-0.5, 0, 0.5]) line(0, k * r, len, k * r, st(3, 0.28), 0.9 * u);
    for (let xx = len / 3; xx < len - 1; xx += len / 3) line(xx, -r, xx, r, st(3, 0.42), 0.9 * u);
    ctx.beginPath(); ctx.ellipse(len, 0, r * 0.4, r, 0, 0, TAU); ctx.fillStyle = st(11); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.4, r, 0, 0, TAU); ctx.fillStyle = st(33); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.22, r * 0.56, 0, 0, TAU); ctx.strokeStyle = st(8, 0.6); ctx.lineWidth = 0.9 * u; ctx.stroke();
    ctx.restore();
    moss(x + Math.cos(ang) * len * 0.5, y + Math.sin(ang) * len * 0.5 + r * 0.6, len * 0.4, 3);
  };
  /** Temple steps: tiers stacked back and up. */
  const steps = (x: number, y: number, bw: number, d: number, n: number, sh: number) => {
    shade(x + bw * 0.62, y + sh * 0.6, bw * 0.74, d * 0.52, 0.6);
    for (let i = 0; i < n; i++) {
      const bx = x + i * sh * 1.1, by = y - i * sh - i * sh * 0.35, tw = bw - i * sh * 2.2, td = Math.max(sh, d - i * sh * 1.1);
      box(bx, by, tw, td, sh, 21 + i * 3.5);
      for (let xx = bx + R(10, 16) * u; xx < bx + tw - 4 * u; xx += R(13, 20) * u) { line(xx, by, xx, by - sh, st(2, 0.4), 0.8 * u); line(xx, by - sh, xx + td * 0.5, by - sh - td * 0.42, st(2, 0.22), 0.8 * u); } // block joints
    }
    for (let i = 0; i < 5; i++) { const cx = x + R(0.06, 0.9) * bw; poly([cx, y, cx + R(3, 8) * u, y, cx + R(1, 4) * u, y - R(2, 5.5) * u], st(4, 0.75)); } // chipped edge
    moss(x + bw * 0.5, y - sh * 0.3, bw * 0.45, 6);
  };
  /** A flat paving slab with a crack. */
  const slab = (x: number, y: number, bw: number, d: number) => { shade(x + bw * 0.6, y + 1.5 * u, bw * 0.72, d * 0.38, 0.45); box(x, y, bw, d, 2.2 * u, R(21, 28)); line(x + bw * R(0.2, 0.5), y - 2.2 * u, x + bw * R(0.5, 0.9) + d * 0.5, y - 2.2 * u - d * 0.42, st(3, 0.5), 0.8 * u); };
  /** What is left of a paved floor: rows of flagstones, some lost to the silt. */
  const paving = (x: number, y: number, cols: number, rows: number, t: number) => {
    for (let r = rows - 1; r >= 0; r--) for (let c = 0; c < cols; c++) {
      if (rnd() < 0.36) continue;
      const px = x + c * t * 1.06 + r * t * 0.36, py = y - r * t * 0.3, l = R(15, 22);
      poly([px, py, px + t, py, px + t + t * 0.34, py - t * 0.28, px + t * 0.34, py - t * 0.28], st(l, 0.8));
      line(px, py, px + t, py, st(2, 0.5), 0.8 * u); line(px + t * 0.34, py - t * 0.28, px + t * 1.34, py - t * 0.28, st(l + 16, 0.3), 0.7 * u);
    }
  };
  /** A broken wall of coursed blocks with a ragged top. */
  const wall = (x: number, y: number, bw: number, wh: number) => {
    shade(x + bw * 0.7, y + 3 * u, bw * 0.8, wh * 0.3, 0.55);
    const top: number[] = []; const n = 6;
    for (let i = 0; i <= n; i++) top.push(x + (bw * i) / n, y - wh * (1 - (i / n) * 0.55) * R(0.72, 1));
    const g = ctx.createLinearGradient(x, 0, x + bw, 0); g.addColorStop(0, st(28)); g.addColorStop(1, st(14));
    poly([x, y, ...top, x + bw, y], g);
    poly([x + bw, y, top[top.length - 2], top[top.length - 1], x + bw + 7 * u, top[top.length - 1] - 5 * u, x + bw + 7 * u, y - 5 * u], st(7));
    ctx.save(); ctx.beginPath(); ctx.moveTo(x, y); for (let i = 0; i < top.length; i += 2) ctx.lineTo(top[i], top[i + 1]); ctx.lineTo(x + bw, y); ctx.closePath(); ctx.clip();
    for (let row = 0, yy = y - 6.5 * u; yy > y - wh; yy -= 6.5 * u, row++) { line(x, yy, x + bw, yy, st(3, 0.45), 0.8 * u); for (let xx = x + (row % 2 ? 6 : 12) * u; xx < x + bw; xx += 12 * u) line(xx, yy, xx, yy + 6.5 * u, st(3, 0.36), 0.8 * u); }
    ctx.restore();
    moss(x + bw * 0.4, y - 2 * u, bw * 0.5, 4);
  };
  /** A broken arch on two piers, its far side fallen. */
  const arch = (x: number, y: number, span: number, ah: number, th: number) => {
    shade(x + span * 0.6, y + 3 * u, span * 0.78, th * 1.1, 0.6);
    box(x + span - th, y, th, th * 0.9, ah * 0.62, 26); box(x, y, th, th * 0.9, ah, 28);
    const cx = x + span / 2, cy = y - ah, ro = span / 2, ri = ro - th * 0.92, a1 = Math.PI * 1.64;
    for (const [ox, oy, l] of [[th * 0.45, -th * 0.38, 10], [0, 0, 30]] as const) {
      ctx.beginPath(); ctx.arc(cx + ox, cy + oy, ro, Math.PI, a1); ctx.arc(cx + ox, cy + oy, ri, a1, Math.PI, true); ctx.closePath();
      const g = ctx.createLinearGradient(cx - ro, cy - ro, cx + ro, cy); g.addColorStop(0, st(l + 8)); g.addColorStop(1, st(l * 0.5));
      ctx.fillStyle = g; ctx.fill();
    }
    for (let a = Math.PI + 0.2; a < a1; a += 0.21) line(cx + Math.cos(a) * ri, cy + Math.sin(a) * ri, cx + Math.cos(a) * ro, cy + Math.sin(a) * ro, st(3, 0.5), 0.8 * u);
    for (let yy = y - 8 * u; yy > y - ah; yy -= 8 * u) line(x, yy, x + th, yy, st(3, 0.4), 0.8 * u);
    chips(x + span * 0.72, y + 5 * u, 6, span * 0.3); moss(x + th * 0.5, y, th, 3);
  };
  /** A faceted boulder. */
  const rock = (x: number, y: number, r: number) => {
    const n = 6 + Math.floor(rnd() * 3), a0 = rnd() * TAU, p: number[] = [];
    for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU, rr = r * R(0.72, 1.12); p.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.7); }
    shade(x + r * 0.3, y + r * 0.5, r * 1.4, r * 0.62, 0.6);
    poly(p, hsl(H0 + 10, 30, 9));
    const px = x - r * 0.18, py = y - r * 0.22;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, mid = a0 + ((i + 0.5) / n) * TAU, lum = 0.5 + 0.5 * Math.cos(mid + 2.3);
      poly([px, py, p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1]], hsl(H0 + 6 - lum * 10, 24 + (1 - lum) * 16, 7 + lum * 30));
    }
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.closePath(); ctx.strokeStyle = 'rgba(0,7,15,.6)'; ctx.lineWidth = 0.9 * u; ctx.stroke();
  };
  const outcrop = (x: number, y: number, n: number, spread: number, rmax: number) => {
    const rs = Array.from({ length: n }, () => ({ x: x + R(-spread, spread), y: y + R(-spread, spread) * 0.5, r: R(0.4, 1) * rmax })).sort((a, b) => a.y - b.y);
    for (const k of rs) rock(k.x, k.y, k.r);
    moss(x, y + rmax * 0.3, spread, 4);
  };
  /** A trench fissure: a ragged crack in the floor, its far wall catching the light, a faint glow in the depths. */
  const fissure = (pts: [number, number][], wid: number) => {
    const A: number[] = [], B: number[] = [], mid: number[] = [];
    let total = 0, lean = 0; for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    let run = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], seg = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / seg, ny = (bx - ax) / seg, n = Math.max(2, Math.ceil(seg / (7 * u)));
      lean += (nx + ny) * seg;
      for (let s = 0; s < n; s++) {
        const t = s / n, g = (run + seg * t) / total, taper = Math.min(1, Math.sin(Math.min(0.98, Math.max(0.02, g)) * Math.PI) * 1.6);
        const j = R(-1, 1) * wid * 0.7, x = ax + (bx - ax) * t + nx * j, y = ay + (by - ay) * t + ny * j;
        A.push(x + nx * wid * taper * R(0.35, 1.25), y + ny * wid * taper * R(0.35, 1.25)); B.push(x - nx * wid * taper * R(0.35, 1.25), y - ny * wid * taper * R(0.35, 1.25)); mid.push(x, y);
      }
      run += seg;
    }
    const lit = lean > 0 ? A : B; // the bank to the lower right: its wall faces the light
    const trace = (p: number[], dx = 0, dy = 0) => { for (let i = 0; i < p.length; i += 2) { if (i) ctx.lineTo(p[i] + dx, p[i + 1] + dy); else ctx.moveTo(p[i] + dx, p[i + 1] + dy); } };
    const chasm = () => { ctx.beginPath(); trace(A); for (let i = B.length - 2; i >= 0; i -= 2) ctx.lineTo(B[i], B[i + 1]); ctx.closePath(); };
    for (let i = 0; i < mid.length; i += 4) soft(mid[i], mid[i + 1], wid * 3.4, wid * 2.2, 212, 90, 2, 0.32); // the floor sags toward it
    chasm(); ctx.fillStyle = hsl(H0 + 28, 82, 2.2); ctx.fill();
    ctx.save(); chasm(); ctx.clip(); ctx.lineJoin = 'round';
    for (let i = 0; i < mid.length; i += 6) soft(mid[i], mid[i + 1], wid * 1.5, wid * 1.1, H0 - 4, 92, 52, 0.2);
    ctx.beginPath(); trace(lit); ctx.strokeStyle = hsl(H0 - 2, 30, 30, 0.75); ctx.lineWidth = wid * 0.8; ctx.stroke();
    ctx.beginPath(); trace(lit); ctx.strokeStyle = hsl(H0 + 10, 40, 12, 0.6); ctx.lineWidth = wid * 0.34; ctx.setLineDash([3 * u, 5 * u]); ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
    ctx.beginPath(); trace(lit); ctx.strokeStyle = hsl(H0 - 6, 40, 52, 0.4); ctx.lineWidth = 1 * u; ctx.stroke();
    ctx.beginPath(); trace(lit === A ? B : A); ctx.strokeStyle = 'rgba(0,6,14,.7)'; ctx.lineWidth = 1.4 * u; ctx.stroke();
    for (let i = 0; i < mid.length; i += 6) if (rnd() < 0.6) rock(mid[i] + (rnd() < 0.5 ? -1 : 1) * R(1.6, 2.6) * wid, mid[i + 1] + R(-1, 1) * wid, R(3, 7) * u);
  };
  /** A small sea fan: dim branches with faintly glowing tips. */
  const fan = (x: number, y: number, r: number, tip: number) => {
    const grow = (px: number, py: number, a: number, len: number, depth: number) => {
      const ex = px + Math.cos(a) * len, ey = py + Math.sin(a) * len;
      line(px, py, ex, ey, hsl(tip, 34, 20 + (3 - depth) * 5, 0.95), Math.max(0.7, depth * 0.6) * u);
      if (depth <= 0) { soft(ex, ey, 2.2 * u, 2.2 * u, tip, 90, 66, 0.4); return; }
      const kids = 2 + (rnd() < 0.4 ? 1 : 0);
      for (let k = 0; k < kids; k++) grow(ex, ey, a + R(-0.62, 0.62), len * R(0.58, 0.8), depth - 1);
    };
    shade(x + r * 0.2, y + 1.5 * u, r * 0.8, r * 0.22, 0.45);
    for (let k = 0; k < 3; k++) grow(x + R(-2, 2) * u, y, -Math.PI / 2 + R(-0.5, 0.5), r * R(0.3, 0.42), 3);
  };
  /** A cluster of tube sponges. */
  const sponge = (x: number, y: number, r: number, hh: number) => {
    shade(x + r * 0.2, y + 1.5 * u, r, r * 0.3, 0.45);
    for (let k = 0; k < 4; k++) {
      const px = x + (k - 1.5) * r * 0.42 + R(-1, 1) * u, th = r * R(0.5, 1), rw = r * R(0.16, 0.24), g = ctx.createLinearGradient(px - rw, 0, px + rw, 0);
      g.addColorStop(0, hsl(hh, 36, 24)); g.addColorStop(0.4, hsl(hh, 40, 32)); g.addColorStop(1, hsl(hh, 46, 9));
      ctx.beginPath(); ctx.moveTo(px - rw * 0.8, y); ctx.lineTo(px - rw, y - th); ctx.lineTo(px + rw, y - th); ctx.lineTo(px + rw * 0.8, y); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
      ctx.beginPath(); ctx.ellipse(px, y - th, rw, rw * 0.42, 0, 0, TAU); ctx.fillStyle = hsl(hh, 50, 6); ctx.fill(); ctx.strokeStyle = hsl(hh, 60, 52, 0.55); ctx.lineWidth = 0.8 * u; ctx.stroke();
    }
  };
  /** A pinpoint of bioluminescence. */
  const glint = (x: number, y: number, hh: number) => { soft(x, y, R(3, 6) * u, R(3, 6) * u, hh, 95, 62, 0.3); ctx.fillStyle = hsl(hh, 90, 86, 0.8); ctx.beginPath(); ctx.arc(x, y, R(0.5, 1) * u, 0, TAU); ctx.fill(); };

  // ---- Scenery ----
  const X = (f: number) => f * w, Y = (f: number) => f * h;
  // Trench fissures and pebbles lie flat on the floor
  fissure([[X(-0.03), Y(0.742)], [X(0.12), Y(0.766)], [X(0.24), Y(0.836)], [X(0.325), Y(0.922)], [X(0.3), Y(1.03)]], 6.5 * u);
  fissure([[X(1.03), Y(0.676)], [X(0.93), Y(0.708)], [X(0.85), Y(0.748)], [X(0.8), Y(0.796)]], 4.2 * u);
  fissure([[X(0.4), Y(0.118)], [X(0.5), Y(0.158)], [X(0.61), Y(0.15)], [X(0.68), Y(0.192)]], 3.4 * u);
  for (let i = 0; i < 170; i++) { const x = R(0, w), y = R(h * 0.12, h), r = R(1, 3.6) * u; shade(x + r * 0.5, y + r * 0.5, r * 1.5, r * 0.8, 0.45); ctx.fillStyle = hsl(H0 + R(-6, 10), 24, R(12, 36)); ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.7, R(0, 3), 0, TAU); ctx.fill(); }

  // Stonework and rock go on their own layer, far to near, so the whole lot can be weathered in one pass
  const layer = document.createElement('canvas'); layer.width = cv.width; layer.height = cv.height;
  const lctx = layer.getContext('2d');
  if (lctx) { lctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx = lctx; }
  const props: { y: number; draw: () => void }[] = [];
  const P = (y: number, draw: () => void) => props.push({ y, draw });
  // Flagstones that once floored the place, and loose slabs
  P(Y(0.3), () => paving(X(0.24), Y(0.345), 5, 3, 15 * u));
  P(Y(0.3), () => paving(X(0.52), Y(0.33), 4, 2, 14 * u));
  P(Y(0.86), () => paving(X(0.42), Y(0.955), 6, 3, 15 * u));
  for (const [fx, fy, bw] of [[0.36, 0.292, 22], [0.45, 0.268, 16], [0.3, 0.256, 14], [0.52, 0.878, 20], [0.6, 0.925, 24], [0.9, 0.62, 18], [0.02, 0.44, 20], [0.62, 0.288, 15], [0.37, 0.985, 18]] as const) P(Y(fy), () => slab(X(fx), Y(fy), bw * u, bw * 0.7 * u));
  // Upper left: a colonnade on its steps
  { const x = X(0.015), y = Y(0.318), sh = 6.5 * u, top = y - 3 * sh - 3.6 * sh * 0.35 - 12 * u, r = 6.4 * u;
    P(y, () => steps(x, y, 124 * u, 48 * u, 3, sh));
    P(y + 0.1, () => { column(x + 30 * u, top, r, 58 * u, 0); column(x + 62 * u, top, r, 58 * u, 0); beam(x + 30 * u, x + 62 * u, top - 58 * u, r); column(x + 94 * u, top, r, 27 * u, 1); });
    P(y + 9 * u, () => { drum(x + 98 * u, y + 9 * u, 34 * u, 6 * u, 0.22); chips(x + 130 * u, y + 2 * u, 6, 15 * u); chips(x + 20 * u, y + 8 * u, 4, 12 * u); }); }
  // Upper right: three columns, two still carrying their lintel
  { const x = X(0.69), y = Y(0.298), sh = 6 * u, top = y - 2 * sh - 2.4 * sh * 0.35 - 12 * u, r = 6.2 * u;
    P(y, () => steps(x, y, 114 * u, 44 * u, 2, sh));
    P(y + 0.1, () => { column(x + 24 * u, top, r, 22 * u, 2); column(x + 56 * u, top, r, 60 * u, 0); column(x + 88 * u, top, r, 60 * u, 0); beam(x + 56 * u, x + 88 * u, top - 60 * u, r); });
    P(y + 8 * u, () => { chips(x + 8 * u, y + 6 * u, 7, 16 * u); drum(x - 24 * u, y + 12 * u, 26 * u, 5.5 * u, -0.3); }); }
  // Left and right edges: broken walls, stumps and rock, half out of view
  P(Y(0.565), () => { wall(X(-0.04), Y(0.565), 52 * u, 36 * u); chips(X(0.1), Y(0.572), 5, 10 * u); });
  P(Y(0.485), () => column(X(0.972), Y(0.47), 6 * u, 26 * u, 1));
  P(Y(0.4), () => outcrop(X(0.015), Y(0.4), 5, 16 * u, 13 * u));
  P(Y(0.69), () => outcrop(X(0.02), Y(0.69), 4, 13 * u, 12 * u));
  P(Y(0.36), () => outcrop(X(0.985), Y(0.36), 5, 14 * u, 13 * u));
  P(Y(0.645), () => outcrop(X(0.975), Y(0.64), 4, 13 * u, 11 * u));
  P(Y(0.2), () => outcrop(X(0.5), Y(0.2), 4, 20 * u, 9 * u));
  // Lower left: standing and fallen columns over a paved corner
  P(Y(0.885), () => column(X(0.075), Y(0.885), 7 * u, 66 * u, 0));
  P(Y(0.905), () => column(X(0.205), Y(0.905), 6.5 * u, 30 * u, 1));
  P(Y(0.955), () => { drum(X(0.07), Y(0.955), 44 * u, 7 * u, 0.2); chips(X(0.26), Y(0.965), 6, 14 * u); });
  P(Y(0.995), () => steps(X(-0.03), Y(1.0), 96 * u, 34 * u, 2, 6 * u));
  P(Y(0.81), () => outcrop(X(0.03), Y(0.805), 4, 12 * u, 11 * u));
  // Lower right: the broken arch
  P(Y(0.9), () => arch(X(0.7), Y(0.9), 78 * u, 48 * u, 12 * u));
  P(Y(0.868), () => column(X(0.945), Y(0.868), 6.5 * u, 40 * u, 1));
  P(Y(0.985), () => { steps(X(0.76), Y(0.992), 104 * u, 34 * u, 2, 6 * u); drum(X(0.6), Y(0.975), 28 * u, 6 * u, -0.16); });
  P(Y(0.775), () => outcrop(X(0.965), Y(0.77), 4, 12 * u, 10 * u));
  props.sort((a, b) => a.y - b.y);
  for (const p of props) p.draw();
  if (lctx) {
    // Weathering, on the stone only: clouded staining, pitting, and algae creeping up from the silt
    lctx.globalCompositeOperation = 'source-atop';
    lctx.drawImage(mottle(Math.ceil(w / 2), Math.ceil(h / 2), 30, 30 * (h / w), seed + 11, [150, 226, 222], 0.2, 0.42), 0, 0, w, h);
    for (let i = 0; i < Math.round((w * h) / 22); i++) { const lightUp = rnd() < 0.4, s = R(0.6, 1.7); lctx.fillStyle = lightUp ? hsl(H0 - 10, 40, 78, R(0.06, 0.18)) : hsl(H0 + 14, 70, 3, R(0.14, 0.34)); lctx.fillRect(R(0, w), R(0, h), s, s); }
    for (let i = 0; i < 70; i++) { ctx = lctx; soft(R(0, w), R(h * 0.14, h), R(8, 22) * u, R(5, 12) * u, R(150, 176), 56, 30, 0.2); }
    lctx.globalCompositeOperation = 'source-over';
    ctx = main;
    ctx.drawImage(layer, 0, 0, w, h);
  }
  // Dim sea fans and sponges round the stonework, and pinpoints of bioluminescence
  for (const [fx, fy, r] of [[0.335, 0.33, 20], [0.045, 0.348, 17], [0.655, 0.31, 18], [0.97, 0.315, 20], [0.16, 0.6, 15], [0.3, 0.915, 22], [0.02, 0.86, 18], [0.66, 0.915, 20], [0.9, 0.915, 22], [0.985, 0.56, 16], [0.52, 0.99, 20], [0.43, 0.222, 14]] as const)
    fan(X(fx), Y(fy), r * u, [182, 164, 258][Math.floor(rnd() * 3)]);
  for (const [fx, fy, r] of [[0.27, 0.338, 13], [0.93, 0.33, 12], [0.13, 0.925, 14], [0.84, 0.955, 13], [0.07, 0.6, 11], [0.6, 0.235, 10]] as const) sponge(X(fx), Y(fy), r * u, [186, 258, 166][Math.floor(rnd() * 3)]);
  for (let i = 0; i < 50; i++) { const edge = rnd() < 0.7, x = edge ? (rnd() < 0.5 ? R(0, 0.3) : R(0.68, 1)) * w : R(0, w), y = (rnd() < 0.5 ? R(0.16, 0.35) : R(0.76, 1)) * h; glint(x, y, [186, 172, 158, 262, 200][Math.floor(rnd() * 5)]); }

  // ---- Depth haze, then the light: caustic pools on the floor ----
  ctx.fillStyle = hsl(H0 + 4, 62, 10, 0.12); ctx.fillRect(0, 0, w, h);
  const tile = causticTile(), off = document.createElement('canvas'), octx = off.getContext('2d');
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const [fx, fy, frx, fry] of LIGHT_POOLS) {
    const cx = X(fx), cy = Y(fy), rx = frx * w, ry = fry * h;
    soft(cx, cy, rx, ry, H0 - 8, 86, 56, 0.2, 0.45);
    if (!octx) continue;
    off.width = Math.ceil(rx * 2); off.height = Math.ceil(ry * 2);
    const pat = octx.createPattern(tile, 'repeat'); if (!pat) continue;
    octx.save(); octx.scale(1.7 * u, 1.15 * u); octx.translate(R(0, 160), R(0, 160)); octx.fillStyle = pat; octx.fillRect(-200, -200, off.width / u + 400, off.height / u + 400); octx.restore();
    octx.globalCompositeOperation = 'destination-in';
    octx.save(); octx.translate(rx, ry); octx.scale(1, ry / rx);
    const g = octx.createRadialGradient(0, 0, 0, 0, 0, rx); g.addColorStop(0, 'rgba(0,0,0,.34)'); g.addColorStop(0.55, 'rgba(0,0,0,.13)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    octx.fillStyle = g; octx.fillRect(-rx, -rx, rx * 2, rx * 2); octx.restore();
    octx.globalCompositeOperation = 'source-over';
    ctx.drawImage(off, cx - rx, cy - ry);
  }
  ctx.restore();
  // Darkness closing in from above and the edges keeps the header and the fight readable
  const top = ctx.createLinearGradient(0, 0, 0, h * 0.19); top.addColorStop(0, 'rgba(1,7,18,.92)'); top.addColorStop(0.6, 'rgba(1,7,18,.4)'); top.addColorStop(1, 'rgba(1,7,18,0)');
  ctx.fillStyle = top; ctx.fillRect(0, 0, w, h * 0.19);
  ctx.save(); ctx.translate(w / 2, h * 0.56); ctx.scale(1, (h * 0.62) / (w * 0.8));
  const vg = ctx.createRadialGradient(0, 0, w * 0.5, 0, 0, w * 0.9); vg.addColorStop(0, 'rgba(1,6,16,0)'); vg.addColorStop(1, 'rgba(1,6,16,.5)');
  ctx.fillStyle = vg; ctx.fillRect(-w, -w * 2, w * 2, w * 4); ctx.restore();
}

// ---------------- Combat particles ----------------
export interface CrucibleFx {
  /** Fit the canvas to its box (call when the crucible is resized). */
  resize(): void;
  /** Advance and redraw by `dt` battle-clock milliseconds. */
  step(dt: number): void;
  /** The wake a torpedo leaves between two points of its flight. */
  trail(x0: number, y0: number, x1: number, y1: number, color: string, size?: number): void;
  /** A launch flash at a muzzle, thrown along `ang` (radians). */
  muzzle(x: number, y: number, ang: number, color: string, scale?: number): void;
  /** A detonation: flash, shockwave, a ring across the silt, sparks and bubbles. */
  impact(x: number, y: number, color: string, scale?: number): void;
  /** One expanding ring (sonar ping, shield flare). `sq` flattens it onto the seabed. */
  ring(x: number, y: number, color: string, r0: number, r1: number, life: number, opts?: { w?: number; sq?: number; a?: number; delay?: number }): void;
  clear(): void;
}
interface Pt { k: 0 | 1 | 2 | 3 | 4; x: number; y: number; vx: number; vy: number; t: number; life: number; s: number; s1: number; c: string; a: number; w: number; sq: number }
const rgbOf = (hex: string) => { const v = parseInt(hex.slice(1, 7), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };

export function crucibleFx(cv: HTMLCanvasElement): CrucibleFx {
  const ctx = cv.getContext('2d');
  let dpr = 1, W = 0, H = 0, pts: Pt[] = [];
  const glows = new Map<string, HTMLCanvasElement>();
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** A soft light sprite in one colour: white-hot centre, coloured halo. */
  const glow = (color: string) => {
    let g = glows.get(color);
    if (!g) {
      g = document.createElement('canvas'); g.width = g.height = 64;
      const c = g.getContext('2d')!, [r, gg, b] = rgbOf(color), grad = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.18, `rgba(${(r + 255) >> 1},${(gg + 255) >> 1},${(b + 255) >> 1},.92)`);
      grad.addColorStop(0.42, `rgba(${r},${gg},${b},.5)`); grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
      c.fillStyle = grad; c.fillRect(0, 0, 64, 64); glows.set(color, g);
    }
    return g;
  };
  const add = (p: Partial<Pt> & Pick<Pt, 'k' | 'x' | 'y' | 'life' | 'c'>) => { if (pts.length < 900) pts.push({ vx: 0, vy: 0, t: 0, s: 6, s1: 0, a: 1, w: 2, sq: 1, ...p }); };
  const rr = (a: number, b: number) => a + Math.random() * (b - a);
  const COOL_SPARKS = ['#e0f7ff', '#67e8f9', '#38bdf8', '#a78bfa', '#6ee7b7'];

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.max(2, Math.round(W * dpr)); cv.height = Math.max(2, Math.round(H * dpr));
  }
  function step(dt: number) {
    if (!ctx) return;
    const ds = dt / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!pts.length) return;
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    const keep: Pt[] = [];
    for (const p of pts) {
      p.t += dt;
      if (p.t < 0) { keep.push(p); continue; }
      const k = p.t / p.life;
      if (k >= 1) continue;
      keep.push(p);
      if (p.k === 4) { // a stretch of wake: (x, y) to (vx, vy), thinning as it fades
        ctx.globalAlpha = p.a * Math.pow(1 - k, 1.5); ctx.strokeStyle = p.c; ctx.lineWidth = Math.max(0.5, p.s * (1 - k * 0.6));
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.vx, p.vy); ctx.stroke();
        continue;
      }
      p.x += p.vx * ds; p.y += p.vy * ds;
      if (p.k === 1) { const drag = Math.max(0, 1 - 3.2 * ds); p.vx *= drag; p.vy *= drag; }
      else if (p.k === 3) { p.vx *= Math.max(0, 1 - 2 * ds); p.x += Math.sin((p.t + p.s * 90) / 130) * 6 * ds; }
      if (p.k === 0) {
        const size = p.s + (p.s1 - p.s) * k; if (size <= 0.5) continue;
        ctx.globalAlpha = p.a * Math.pow(1 - k, 1.25);
        ctx.drawImage(glow(p.c), p.x - size / 2, p.y - size / 2, size, size);
      } else if (p.k === 1) {
        ctx.globalAlpha = p.a * (1 - k); ctx.strokeStyle = p.c; ctx.lineWidth = Math.max(0.6, p.s * (1 - k * 0.7));
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045); ctx.stroke();
      } else if (p.k === 2) {
        const e = 1 - Math.pow(1 - k, 2.4), r = p.s + (p.s1 - p.s) * e;
        ctx.globalAlpha = p.a * Math.pow(1 - k, 1.4); ctx.strokeStyle = p.c; ctx.lineWidth = Math.max(0.6, p.w * (1 - k * 0.8));
        ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * p.sq, 0, 0, TAU); ctx.stroke();
      } else {
        ctx.globalAlpha = p.a * Math.min(1, k * 6) * (1 - k); ctx.strokeStyle = p.c; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (0.7 + k * 0.5), 0, TAU); ctx.stroke();
      }
    }
    pts = keep;
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  const bubbles = (x: number, y: number, n: number, spread: number) => { for (let i = 0; i < n; i++) add({ k: 3, x: x + rr(-spread, spread), y: y + rr(-spread, spread), vx: rr(-14, 14), vy: rr(-46, -18), life: rr(600, 1100), s: rr(1.4, 3.4), c: '#bae6fd', a: 0.75 }); };

  return {
    resize, step,
    trail(x0, y0, x1, y1, color, size = 11) {
      const dist = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.min(14, Math.ceil(dist / 6)));
      add({ k: 4, x: x0, y: y0, vx: x1, vy: y1, life: 340, s: size * 0.46, c: color, a: 0.6 });
      add({ k: 4, x: x0, y: y0, vx: x1, vy: y1, life: 170, s: size * 0.17, c: '#f0fbff', a: 0.9 });
      for (let i = 0; i < n; i++) {
        const t = (i + 1) / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
        add({ k: 0, x: x + rr(-1.2, 1.2), y: y + rr(-1.2, 1.2), vx: rr(-6, 6), vy: rr(-10, 2), life: rr(260, 460), s: size, s1: size * 0.25, c: color, a: 0.42 });
      }
      add({ k: 0, x: x1, y: y1, life: 90, s: size * 2.3, s1: size * 1.4, c: color, a: 0.55 }); // the hot core just behind the nose
      if (!calm && Math.random() < 0.35) bubbles(x1, y1, 1, 3);
    },
    muzzle(x, y, ang, color, scale = 1) {
      add({ k: 0, x, y, life: 150, s: 58 * scale, s1: 10, c: color, a: 1 });
      add({ k: 0, x: x + Math.cos(ang) * 10 * scale, y: y + Math.sin(ang) * 10 * scale, life: 110, s: 34 * scale, s1: 6, c: '#e0f7ff', a: 0.9 });
      add({ k: 2, x, y, life: 240, s: 4, s1: 24 * scale, c: color, a: 0.8, w: 2 });
      const n = calm ? 3 : 7;
      for (let i = 0; i < n; i++) { const a = ang + rr(-0.5, 0.5), v = rr(110, 320) * scale; add({ k: 1, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rr(160, 260), s: rr(1.2, 2.2), c: i % 2 ? color : '#e0f7ff', a: 0.95 }); }
      if (!calm) bubbles(x - Math.cos(ang) * 6, y, 2, 4);
    },
    impact(x, y, color, scale = 1) {
      const small = scale < 0.9;
      add({ k: 0, x, y, life: 260, s: 78 * scale, s1: 22 * scale, c: color, a: 1 });
      add({ k: 0, x, y, life: 150, s: 40 * scale, s1: 8, c: '#f0fbff', a: 1 });
      add({ k: 2, x, y, life: 380, s: 6, s1: 44 * scale, c: color, a: 0.95, w: 3 });
      if (!small) {
        add({ k: 2, x, y, life: 460, s: 4, s1: 30 * scale, c: '#e0f7ff', a: 0.6, w: 1.4, t: -50 });
        add({ k: 2, x, y: y + 10 * scale, life: 560, s: 10, s1: 70 * scale, c: color, a: 0.5, w: 2, sq: 0.38 });
      }
      const n = Math.round((calm ? 5 : 12) * Math.min(1.6, scale) * (small ? 0.6 : 1));
      for (let i = 0; i < n; i++) { const a = rr(0, TAU), v = rr(120, 420) * Math.sqrt(scale); add({ k: 1, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, life: rr(240, 480), s: rr(1.2, 2.6), c: i % 3 === 0 ? color : COOL_SPARKS[i % COOL_SPARKS.length], a: 1 }); }
      if (!calm) bubbles(x, y, small ? 2 : 4, 12 * scale);
    },
    ring(x, y, color, r0, r1, life, opts = {}) { add({ k: 2, x, y, life, s: r0, s1: r1, c: color, a: opts.a ?? 0.85, w: opts.w ?? 2, sq: opts.sq ?? 1, t: -(opts.delay ?? 0) }); },
    clear() { pts = []; if (ctx) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); } },
  };
}

// ---------------- Cool-grading painted sprites ----------------
const graded = new Map<string, Promise<string>>();
/** One pixel's colour moved out of the warm band: reds to violet, rust and orange to cobalt, gold to cyan. Cool pixels are untouched. */
function coolPixel(d: Uint8ClampedArray, o: number) {
  const r = d[o] / 255, g = d[o + 1] / 255, b = d[o + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
  if (c < 0.05) return;
  const l = (mx + mn) / 2, s = c / (1 - Math.abs(2 * l - 1) || 1);
  if (s < 0.1) return;
  let hh = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
  hh *= 60; if (hh >= 310) hh -= 360; if (hh < -50) hh += 360;
  let nh: number, ns = s, nl = l;
  if (hh >= -30 && hh <= 80) { nh = 266 - ((hh + 30) / 110) * 78; ns = s * (0.5 + 0.5 * Math.min(1, l * 2.1)); nl = Math.min(0.94, l * 1.42 + 0.025); } // blue reads darker than rust: lift it
  else if (hh > 80 && hh < 105) nh = 188 + (hh - 188) * ((hh - 80) / 25);
  else if (hh > -50 && hh < -30) nh = 266 + (hh + 360 - 266) * ((-30 - hh) / 20);
  else return;
  const cc = (1 - Math.abs(2 * nl - 1)) * Math.min(1, ns), hp = (((nh % 360) + 360) % 360) / 60, x = cc * (1 - Math.abs((hp % 2) - 1)), m = nl - cc / 2;
  const [r1, g1, b1] = hp < 1 ? [cc, x, 0] : hp < 2 ? [x, cc, 0] : hp < 3 ? [0, cc, x] : hp < 4 ? [0, x, cc] : hp < 5 ? [x, 0, cc] : [cc, 0, x];
  d[o] = Math.round((r1 + m) * 255); d[o + 1] = Math.round((g1 + m) * 255); d[o + 2] = Math.round((b1 + m) * 255);
}
/**
 * A sprite with its warm pixels recoloured for the crucible (rust hulls, red lamps, molten glows, gold trim), as an image URL.
 * Falls back to the untouched sprite if the picture cannot be read.
 */
export function coolSprite(src: string): Promise<string> {
  let p = graded.get(src);
  if (!p) {
    p = new Promise<string>((done) => {
      if (typeof Image === 'undefined' || typeof document === 'undefined') { done(src); return; }
      const img = new Image();
      img.decoding = 'async';
      img.onerror = () => done(src);
      img.onload = () => {
        try {
          const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
          const ctx = cv.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(img, 0, 0);
          const data = ctx.getImageData(0, 0, cv.width, cv.height);
          for (let o = 0; o < data.data.length; o += 4) if (data.data[o + 3] > 0) coolPixel(data.data, o);
          ctx.putImageData(data, 0, 0);
          done(cv.toDataURL('image/png'));
        } catch { done(src); }
      };
      img.src = src;
    });
    graded.set(src, p);
  }
  return p;
}
