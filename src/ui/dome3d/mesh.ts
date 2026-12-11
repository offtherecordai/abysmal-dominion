import { clamp, type V3 } from './math';

/**
 * Geometry builder for the Dominion 3D view. Every model (buildings, the crystal, the dome frame, props) is assembled
 * from these parts in code: extruded outlines, lathed profiles, tubes, stairs. Vertices are interleaved, 24 bytes each:
 *
 *   position  3 × f32
 *   normal    4 × i8 (normalized)
 *   colour    4 × u8: albedo r, g, b and emissive strength (× 8 in the shader)
 *   material  4 × u8: roughness, metalness, animation channel (see ANIM), sway weight (vegetation)
 *
 * A transform stack places parts; normals go through the inverse-transpose so stretched parts still shade right.
 */
export const STRIDE = 24;

/** Animation channels a vertex can follow in the shader. */
export const ANIM = { none: 0, pulse: 1, strip: 2, blink: 3, sway: 4, flicker: 5, ground: 6, beacon: 7, holo: 8, panel: 9, plaza: 10 } as const;

export interface Mat { color: V3; emis?: number; rough?: number; metal?: number; anim?: number; sway?: number }
export interface MeshData { data: ArrayBuffer; index: Uint32Array; count: number; min: V3; max: V3 }

type Mat3 = number[];

export class MeshBuilder {
  private pos: number[] = []; private nrm: number[] = []; private col: number[] = []; private mat: number[] = []; private idx: number[] = [];
  private stack: number[][] = [];
  private m: number[] = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  private nm: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  cur: Required<Mat> = { color: [0.8, 0.8, 0.8], emis: 0, rough: 0.6, metal: 0, anim: 0, sway: 0 };
  /** Contact shading: vertices within this height of the ground get darker (baked ambient occlusion). 0 turns it off. */
  aoHeight = 2.2;

  get vertexCount() { return this.pos.length / 3; }

  set(m: Mat): this { this.cur = { color: m.color, emis: m.emis ?? 0, rough: m.rough ?? 0.6, metal: m.metal ?? 0, anim: m.anim ?? 0, sway: m.sway ?? 0 }; return this; }

  push(): this { this.stack.push(this.m.slice()); return this; }
  pop(): this { this.m = this.stack.pop()!; this.updNm(); return this; }
  private apply(t: number[]) {
    const a = this.m, o = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * t[c * 4] + a[4 + r] * t[c * 4 + 1] + a[8 + r] * t[c * 4 + 2] + a[12 + r] * t[c * 4 + 3];
    this.m = o; this.updNm();
  }
  private updNm() {
    const m = this.m;
    const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
    const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
    const det = a * A + b * B + c * C || 1;
    // inverse-transpose of the 3×3 (stored column-major)
    this.nm = [A / det, -(b * i - c * h) / det, (b * f - c * e) / det,
      B / det, (a * i - c * g) / det, -(a * f - c * d) / det,
      C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
    // the above is rows of the inverse; transpose so nm maps normals: n' = inv^T n
    const n = this.nm; this.nm = [n[0], n[3], n[6], n[1], n[4], n[7], n[2], n[5], n[8]];
  }
  translate(x: number, y: number, z: number): this { this.apply([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); return this; }
  rotY(r: number): this { const c = Math.cos(r), s = Math.sin(r); this.apply([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); return this; }
  rotX(r: number): this { const c = Math.cos(r), s = Math.sin(r); this.apply([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); return this; }
  rotZ(r: number): this { const c = Math.cos(r), s = Math.sin(r); this.apply([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); return this; }
  scale(x: number, y = x, z = x): this { this.apply([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]); return this; }

  /** Add one vertex (local coordinates) and return its index. */
  v(p: V3, n: V3): number {
    const m = this.m, q = this.nm;
    this.pos.push(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]);
    let nx = q[0] * n[0] + q[3] * n[1] + q[6] * n[2], ny = q[1] * n[0] + q[4] * n[1] + q[7] * n[2], nz = q[2] * n[0] + q[5] * n[1] + q[8] * n[2];
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.nrm.push(nx, ny, nz);
    const c = this.cur;
    this.col.push(c.color[0], c.color[1], c.color[2], c.emis);
    this.mat.push(c.rough, c.metal, c.anim / 255, c.sway);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number): this { this.idx.push(a, b, c); return this; }

  /** Flat quad, corners counter-clockwise seen from the front. */
  quad(a: V3, b: V3, c: V3, d: V3): this {
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const i = this.v(a, n), j = this.v(b, n), k = this.v(c, n), l = this.v(d, n);
    return this.tri(i, j, k).tri(i, k, l);
  }

  /**
   * Extrude an outline (x, z points, counter-clockwise seen from above) from y0 to y1. `top`/`bottom` add caps.
   * `inset` shrinks the top cap's outline toward its centre (a chamfered or tapered block).
   */
  prism(pts: [number, number][], y0: number, y1: number, o: { top?: boolean; bottom?: boolean; inset?: number } = {}): this {
    const n = pts.length, ins = o.inset ?? 0;
    let cx = 0, cz = 0; for (const p of pts) { cx += p[0] / n; cz += p[1] / n; }
    const topPt = (p: [number, number]): [number, number] => ins ? [p[0] + (cx - p[0]) * ins, p[1] + (cz - p[1]) * ins] : p;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n], ta = topPt(a), tb = topPt(b);
      this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [tb[0], y1, tb[1]], [ta[0], y1, ta[1]]);
    }
    if (o.top !== false) {
      const c = this.v([cx, y1, cz], [0, 1, 0]);
      const ids = pts.map((p) => { const t = topPt(p); return this.v([t[0], y1, t[1]], [0, 1, 0]); });
      for (let i = 0; i < n; i++) this.tri(c, ids[i], ids[(i + 1) % n]);
    }
    if (o.bottom) {
      const c = this.v([cx, y0, cz], [0, -1, 0]);
      const ids = pts.map((p) => this.v([p[0], y0, p[1]], [0, -1, 0]));
      for (let i = 0; i < n; i++) this.tri(c, ids[(i + 1) % n], ids[i]);
    }
    return this;
  }

  /** Axis-aligned box: centre (x, z), from y0 up by h. */
  box(x: number, y0: number, z: number, w: number, h: number, d: number, o: { top?: boolean; bottom?: boolean; inset?: number } = {}): this {
    const a = w / 2, b = d / 2;
    return this.prism([[x - a, z + b], [x + a, z + b], [x + a, z - b], [x - a, z - b]], y0, y0 + h, o);
  }

  /** Box with its vertical edges cut at 45° (an eight-sided block): reads as machined rather than primitive. */
  cbox(x: number, y0: number, z: number, w: number, h: number, d: number, cut: number, o: { top?: boolean; inset?: number } = {}): this {
    const a = w / 2, b = d / 2, c = Math.min(cut, a * 0.9, b * 0.9);
    return this.prism([[x - a + c, z + b], [x + a - c, z + b], [x + a, z + b - c], [x + a, z - b + c], [x + a - c, z - b], [x - a + c, z - b], [x - a, z - b + c], [x - a, z + b - c]], y0, y0 + h, o);
  }

  /** Rounded-rectangle outline (for plinths, pads). */
  static rrect(w: number, d: number, r: number, seg = 4, x = 0, z = 0): [number, number][] {
    const a = w / 2 - r, b = d / 2 - r, out: [number, number][] = [];
    const corners: [number, number][] = [[a, b], [a, -b], [-a, -b], [-a, b]];
    corners.forEach(([cx, cz], k) => {
      for (let i = 0; i <= seg; i++) { const t = (k + i / seg) * (Math.PI / 2); out.push([x + cx + Math.sin(t) * r, z + cz + Math.cos(t) * r]); }
    });
    return out;
  }

  /**
   * Lathe: revolve a profile of [radius, y] points round the vertical axis at (x, z). Smooth-shaded sides.
   * `from`/`to` limit the sweep (radians) for partial shells.
   */
  lathe(x: number, z: number, prof: [number, number][], seg: number, o: { from?: number; to?: number; flat?: boolean } = {}): this {
    const a0 = o.from ?? 0, a1 = o.to ?? Math.PI * 2, full = !o.from && !o.to;
    const rows = prof.length, cols = full ? seg : seg + 1;
    // profile normals from neighbouring points
    const pn: [number, number][] = prof.map((_p, i) => {
      const a = prof[Math.max(0, i - 1)], b = prof[Math.min(rows - 1, i + 1)];
      const dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1;
      return [dy / l, -dr / l];
    });
    if (o.flat) {
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < seg; c++) {
        const t0 = a0 + ((a1 - a0) * c) / seg, t1 = a0 + ((a1 - a0) * (c + 1)) / seg;
        const P = (t: number, p: [number, number]): V3 => [x + Math.sin(t) * p[0], p[1], z + Math.cos(t) * p[0]];
        const A = prof[r], B = prof[r + 1];
        if (A[0] < 1e-4) { this.flatTri(P(t0, A), P(t0, B), P(t1, B)); continue; }
        if (B[0] < 1e-4) { this.flatTri(P(t0, A), P(t0, B), P(t1, A)); continue; }
        this.quad(P(t0, A), P(t1, A), P(t1, B), P(t0, B));
      }
      return this;
    }
    const base = this.vertexCount;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const t = a0 + ((a1 - a0) * c) / seg, s = Math.sin(t), co = Math.cos(t);
      const [rad, y] = prof[r], [nr, ny] = pn[r];
      this.v([x + s * rad, y, z + co * rad], [s * nr, ny, co * nr]);
    }
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < seg; c++) {
      const c1 = full ? (c + 1) % seg : c + 1;
      const i = base + r * cols + c, j = base + r * cols + c1, k = base + (r + 1) * cols + c1, l = base + (r + 1) * cols + c;
      this.tri(i, j, k).tri(i, k, l);
    }
    return this;
  }
  private flatTri(a: V3, b: V3, c: V3) {
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    // emitted as (a, c, b): its face normal is w × u
    const n: V3 = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    this.tri(this.v(a, n), this.v(c, n), this.v(b, n));
  }

  /** Upright cylinder (or cone when r1 ≠ r0) with optional caps. */
  cyl(x: number, z: number, y0: number, y1: number, r0: number, r1 = r0, seg = 16, o: { top?: boolean; bottom?: boolean } = {}): this {
    // hard edges at the caps: build the cap rings separately so the side stays smooth
    this.lathe(x, z, [[r0, y0], [r1, y1]], seg);
    if (o.top !== false && r1 > 0) this.disc(x, y1, z, r1, seg, 1);
    if (o.bottom) this.disc(x, y0, z, r0, seg, -1);
    return this;
  }
  disc(x: number, y: number, z: number, r: number, seg: number, up: 1 | -1 = 1): this {
    const c = this.v([x, y, z], [0, up, 0]), ids: number[] = [];
    for (let i = 0; i < seg; i++) { const t = (i / seg) * Math.PI * 2; ids.push(this.v([x + Math.sin(t) * r, y, z + Math.cos(t) * r], [0, up, 0])); }
    for (let i = 0; i < seg; i++) up > 0 ? this.tri(c, ids[i], ids[(i + 1) % seg]) : this.tri(c, ids[(i + 1) % seg], ids[i]);
    return this;
  }
  /** Flat ring on a horizontal plane (a light strip, a ring road edge). */
  ring(x: number, y: number, z: number, r0: number, r1: number, seg: number, o: { from?: number; to?: number } = {}): this {
    const a0 = o.from ?? 0, a1 = o.to ?? Math.PI * 2;
    for (let i = 0; i < seg; i++) {
      const t0 = a0 + ((a1 - a0) * i) / seg, t1 = a0 + ((a1 - a0) * (i + 1)) / seg;
      const P = (t: number, r: number): V3 => [x + Math.sin(t) * r, y, z + Math.cos(t) * r];
      this.quad(P(t0, r1), P(t1, r1), P(t1, r0), P(t0, r0));
    }
    return this;
  }

  /** Sphere or squashed dome (hemi = true keeps the top half). */
  sphere(x: number, y: number, z: number, r: number, seg = 16, rings = 10, o: { hemi?: boolean; ys?: number } = {}): this {
    const ys = o.ys ?? 1, prof: [number, number][] = [];
    const start = o.hemi ? Math.PI / 2 : Math.PI;
    for (let i = 0; i <= rings; i++) { const t = start - (i / rings) * start; prof.push([Math.sin(t) * r, y + Math.cos(t) * r * ys]); }
    return this.lathe(x, z, prof, seg);
  }

  /** Half cylinder lying along x: an arched hangar roof, from x0 to x1, radius r, its spring line at height y. */
  arch(x0: number, x1: number, y: number, z: number, r: number, seg = 12, o: { caps?: boolean; ys?: number } = {}): this {
    const ys = o.ys ?? 1, base = this.vertexCount;
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI, cz = Math.cos(t), sy = Math.sin(t);
      const n: V3 = [0, sy / ys, cz]; const l = Math.hypot(n[1], n[2]);
      this.v([x0, y + sy * r * ys, z + cz * r], [0, n[1] / l, n[2] / l]);
      this.v([x1, y + sy * r * ys, z + cz * r], [0, n[1] / l, n[2] / l]);
    }
    for (let i = 0; i < seg; i++) { const a = base + i * 2; this.tri(a, a + 1, a + 3).tri(a, a + 3, a + 2); }
    if (o.caps !== false) for (const [xx, s] of [[x0, -1], [x1, 1]] as [number, number][]) {
      const c = this.v([xx, y, z], [s, 0, 0]), ids: number[] = [];
      for (let i = 0; i <= seg; i++) { const t = (i / seg) * Math.PI; ids.push(this.v([xx, y + Math.sin(t) * r * ys, z + Math.cos(t) * r], [s, 0, 0])); }
      for (let i = 0; i < seg; i++) s > 0 ? this.tri(c, ids[i + 1], ids[i]) : this.tri(c, ids[i], ids[i + 1]);
    }
    return this;
  }

  /** A tube through a list of points (pipes, dome ribs), with round joints. */
  tube(path: V3[], r: number, seg = 8): this {
    for (let i = 0; i < path.length - 1; i++) this.segment(path[i], path[i + 1], r, seg);
    return this;
  }
  /** Cylinder between two points. */
  segment(a: V3, b: V3, r: number, seg = 8, r1 = r): this {
    const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]);
    if (L < 1e-5) return this;
    const z: V3 = [d[0] / L, d[1] / L, d[2] / L];
    const up: V3 = Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let x: V3 = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]];
    const xl = Math.hypot(...x); x = [x[0] / xl, x[1] / xl, x[2] / xl];
    const y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const base = this.vertexCount;
    for (let e = 0; e < 2; e++) {
      const p = e ? b : a, rr = e ? r1 : r;
      for (let i = 0; i < seg; i++) {
        const t = (i / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        const n: V3 = [x[0] * c + y[0] * s, x[1] * c + y[1] * s, x[2] * c + y[2] * s];
        this.v([p[0] + n[0] * rr, p[1] + n[1] * rr, p[2] + n[2] * rr], n);
      }
    }
    for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; this.tri(base + i, base + j, base + seg + j).tri(base + i, base + seg + j, base + seg + i); }
    return this;
  }

  /** A flight of steps rising toward -z from (x, y, z): width w, run d, rise h. */
  stairs(x: number, y: number, z: number, w: number, d: number, h: number, steps: number): this {
    const sd = d / steps, sh = h / steps;
    for (let i = 0; i < steps; i++) this.box(x, y, z - i * sd - sd / 2, w, sh * (i + 1), sd);
    return this;
  }

  /** Bounds of what has been added so far, in builder space. */
  bounds(): { min: V3; max: V3 } {
    const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.pos.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], this.pos[i + k]); max[k] = Math.max(max[k], this.pos[i + k]); }
    return { min, max };
  }

  /** Build the GPU-ready interleaved data. */
  build(): MeshData {
    const n = this.vertexCount, buf = new ArrayBuffer(n * STRIDE), f = new Float32Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf);
    const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE, px = this.pos[i * 3], py = this.pos[i * 3 + 1], pz = this.pos[i * 3 + 2];
      f[o / 4] = px; f[o / 4 + 1] = py; f[o / 4 + 2] = pz;
      min[0] = Math.min(min[0], px); min[1] = Math.min(min[1], py); min[2] = Math.min(min[2], pz);
      max[0] = Math.max(max[0], px); max[1] = Math.max(max[1], py); max[2] = Math.max(max[2], pz);
      for (let k = 0; k < 3; k++) i8[o + 12 + k] = Math.round(clamp(this.nrm[i * 3 + k], -1, 1) * 127);
      i8[o + 15] = 0;
      const emis = this.col[i * 4 + 3];
      // baked contact occlusion: darken what stands close to the ground (not light sources)
      const ao = this.aoHeight > 0 && emis < 0.05 ? 0.5 + 0.5 * Math.min(1, Math.max(0, py / this.aoHeight)) ** 0.7 : 1;
      for (let k = 0; k < 3; k++) u8[o + 16 + k] = Math.round(clamp(this.col[i * 4 + k] * ao, 0, 1) * 255);
      u8[o + 19] = Math.round(clamp(emis, 0, 1) * 255);
      for (let k = 0; k < 4; k++) u8[o + 20 + k] = Math.round(clamp(this.mat[i * 4 + k], 0, 1) * 255);
    }
    return { data: buf, index: new Uint32Array(this.idx), count: this.idx.length, min, max };
  }

  /** Append another builder's geometry (merging static props into one draw). */
  merge(o: MeshBuilder): this {
    const off = this.vertexCount;
    this.pos.push(...o.pos); this.nrm.push(...o.nrm); this.col.push(...o.col); this.mat.push(...o.mat);
    for (const i of o.idx) this.idx.push(i + off);
    return this;
  }
}
