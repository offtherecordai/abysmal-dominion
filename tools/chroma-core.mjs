/**
 * Chroma-key core: strips a pure key colour (default #FF00FF) from RGBA pixels.
 *
 * Each pixel C is modelled as a blend  C = a*F + (1-a)*K  of an unknown foreground F and the key K.
 * Two alpha estimates are combined:
 *   1. a_min   — the smallest alpha that still gives a valid (0..255) foreground colour (GIMP colour-to-alpha).
 *   2. a_spill — 1 - spill/255, where spill measures how far the pixel leans towards the key hue
 *                (for magenta: min(R,B) - G). A neutral foreground has no spill, so any spill came from K.
 * a = max(a_min, a_spill). Then F = (C - (1-a)K) / a removes the key from the pixel ("despill"), so soft
 * shadows, glass and anti-aliased edges keep their true colour at partial alpha instead of keeping a
 * magenta fringe.
 *
 *   a*255 <= tolerance -> fully transparent
 *   a*255 >= opaque    -> left exactly as drawn (protects interior colours that carry a little spill)
 *
 * The spill estimate assumes a neutral foreground. Cool colours (cyan glass) come out a little more opaque
 * than they were drawn, and warm-purple ones a little more transparent. No magenta is left either way.
 * Limitation: foreground colours that are themselves magenta/purple are read as partly see-through.
 * Keep the art palette away from the key hue (the CLI reports such pixels as "tinted").
 *
 * Pure function over a Uint8 RGBA buffer, so it can be unit-tested and reused (Node, browser, worker).
 */

export const DEFAULTS = Object.freeze({
  key: [255, 0, 255],
  tolerance: 10,   // 0-255
  opaque: 235,     // 0-255
  crisp: false,    // snap alpha to 0/255 (pixel art)
  crispThreshold: 128,
});

export function parseHex(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`Bad key colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Minimum alpha (0..1) of pixel (r,g,b) against key colour. */
export function minAlpha(r, g, b, key = DEFAULTS.key) {
  const ch = (c, k) => (c > k ? (c - k) / (255 - k || 1) : c < k ? (k - c) / (k || 1) : 0);
  return Math.max(ch(r, key[0]), ch(g, key[1]), ch(b, key[2]));
}

/**
 * Key-hue spill (0..255) for pure keys whose channels are all 0 or 255 (magenta, green, blue, ...):
 * min(high channels) - max(low channels). Returns 0 for other keys.
 */
export function spill(r, g, b, key = DEFAULTS.key) {
  const c = [r, g, b];
  if (!key.every((k) => k === 0 || k === 255)) return 0;
  const hi = c.filter((_, i) => key[i] === 255), lo = c.filter((_, i) => key[i] === 0);
  if (!hi.length || !lo.length) return 0;
  return Math.max(0, Math.min(...hi) - Math.max(...lo));
}

export function estimateAlpha(r, g, b, key = DEFAULTS.key) {
  return Math.max(minAlpha(r, g, b, key), 1 - spill(r, g, b, key) / 255);
}

/** Mutates `data` (RGBA, length = w*h*4) in place. Returns stats. */
export function chromaKey(data, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const [kr, kg, kb] = o.key;
  const t0 = o.tolerance / 255, t1 = Math.max(o.opaque, o.tolerance + 1) / 255;
  let cleared = 0, edge = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2], a0 = data[i + 3];
    if (a0 === 0) { cleared++; continue; }
    const a = estimateAlpha(r, g, b, o.key);
    if (a <= t0) { data[i] = data[i + 1] = data[i + 2] = data[i + 3] = 0; cleared++; continue; }
    if (a >= t1) continue;
    const un = (c, k) => Math.max(0, Math.min(255, Math.round((c - (1 - a) * k) / a)));
    data[i] = un(r, kr); data[i + 1] = un(g, kg); data[i + 2] = un(b, kb);
    let outA = a;
    if (o.crisp) outA = a * 255 >= o.crispThreshold ? 1 : 0;
    data[i + 3] = Math.round(outA * a0);
    if (data[i + 3] === 0) { data[i] = data[i + 1] = data[i + 2] = 0; cleared++; } else edge++;
  }
  return { pixels: data.length / 4, cleared, edge };
}

/** Visible pixels that are still (almost) the pure key colour. Should be 0 after keying. */
export function residualKeyPixels(data, key = DEFAULTS.key, threshold = 40) {
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    if (minAlpha(data[i], data[i + 1], data[i + 2], key) * 255 < threshold) n++;
  }
  return n;
}

/** Visible pixels with a strong key-hue cast (magenta fringe/tint). Should be ~0 for clean sprites. */
export function tintedPixels(data, key = DEFAULTS.key, threshold = 64) {
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 16) continue;
    if (spill(data[i], data[i + 1], data[i + 2], key) > threshold) n++;
  }
  return n;
}

/** Bounding box of non-transparent pixels, or null if fully transparent. */
export function alphaBounds(data, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Crop RGBA buffer to bounds expanded by pad (clamped to image). */
export function crop(data, w, h, bounds, pad = 0) {
  const x = Math.max(0, bounds.x - pad), y = Math.max(0, bounds.y - pad);
  const cw = Math.min(w, bounds.x + bounds.w + pad) - x, ch = Math.min(h, bounds.y + bounds.h + pad) - y;
  const out = new Uint8Array(cw * ch * 4);
  for (let row = 0; row < ch; row++) {
    const src = ((y + row) * w + x) * 4;
    out.set(data.subarray(src, src + cw * 4), row * cw * 4);
  }
  return { data: out, w: cw, h: ch };
}
