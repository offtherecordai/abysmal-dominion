import type { BuildingId } from '../../data/buildings';
import { ANIM, MeshBuilder, type Mat, type MeshData } from './mesh';
import { hex, rng, type V3 } from './math';
import { plants, seaTree } from './world';

/**
 * The 3D buildings of the Dominion, modelled in code from a shared kit of architectural parts: chamfered hull
 * modules with navy panel bands, arched hangar roofs with ribs, round towers with window rings, glass domes,
 * tanks, stairs, pennants and planters. The look follows the reference: pale hull plating, deep-blue panels, warm
 * amber windows, teal edge light, glass, and a little planting on every lot.
 *
 * Each building grows with its level in five bands (construction, 1–4, 5–9, 10–19, 20+): more floors and annexes,
 * more light, brass trim, glass crowns and spires. Every model faces +z (toward the camera) and stands on the
 * origin, which is the top of its lot; it fits a square of side `size` − 2.
 */

export const LOT_TOP = 0.48;

const C = {
  hull: [0.76, 0.8, 0.85] as V3, hull2: [0.6, 0.65, 0.71] as V3, navy: [0.14, 0.26, 0.55] as V3, blue: [0.22, 0.45, 0.82] as V3,
  trim: [0.3, 0.34, 0.4] as V3, dark: [0.16, 0.18, 0.22] as V3, brass: [0.86, 0.66, 0.34] as V3, stone: [0.66, 0.6, 0.5] as V3,
  amber: [1, 0.7, 0.36] as V3, teal: [0.35, 0.92, 1] as V3, red: [1, 0.36, 0.34] as V3, white: [0.95, 0.96, 0.98] as V3,
};

export interface BuildLook { accent: V3; band: number; seed: number; size: number }

/** The kit: parts placed on a solid builder (b) and a glass builder (g). */
class Kit {
  constructor(readonly b: MeshBuilder, readonly g: MeshBuilder, readonly L: BuildLook) {}
  get band() { return this.L.band; }
  /** Plain material; plated surfaces (no emission, no other animation) get panel seams. */
  m(color: V3, o: Partial<Mat> = {}): this { this.b.set({ color, rough: 0.45, metal: 0.35, anim: ANIM.panel, ...o }); return this; }
  hull() { return this.m(C.hull, { rough: 0.42, metal: 0.3 }); }
  trimM() { return this.m(this.band >= 3 ? C.brass : C.trim, { rough: 0.32, metal: 0.85 }); }
  glow(e = 0.55) { this.b.set({ color: C.amber, emis: e, rough: 0.3, anim: ANIM.flicker }); return this; }
  teal(e = 0.32) { this.b.set({ color: C.teal, emis: e, rough: 0.3, anim: ANIM.strip }); return this; }
  accent(e = 0.4, anim: number = ANIM.none) { this.b.set({ color: this.L.accent, emis: e, rough: 0.3, anim }); return this; }

  /** Foundation slab with a lit skirt and steps at the front. */
  base(w: number, d: number, h = 0.5) {
    const b = this.b;
    this.m(C.hull2, { rough: 0.6, metal: 0.25 }); b.cbox(0, 0, 0, w, h, d, 0.8);
    this.teal(0.3); b.cbox(0, h, 0, w - 0.25, 0.05, d - 0.25, 0.7);
    this.m(C.hull2, { rough: 0.6 }); b.cbox(0, h + 0.05, 0, w - 0.5, 0.04, d - 0.5, 0.6);
    return h + 0.09;
  }

  /** A row of lit windows along one face. face: 0 front (+z), 1 right (+x), 2 back, 3 left. */
  windows(x: number, y: number, z: number, along: number, face: number, n: number, ww = 0.7, wh = 0.9, e = 0.55) {
    const b = this.b, step = along / n;
    b.push().translate(x, 0, z).rotY(face * Math.PI / 2);
    for (let i = 0; i < n; i++) {
      const px = -along / 2 + step * (i + 0.5);
      this.m(C.dark, { rough: 0.4, metal: 0.6 }); b.box(px, y - 0.08, 0.02, ww + 0.16, wh + 0.16, 0.08);
      this.glow(e); b.box(px, y, 0.07, ww, wh, 0.06);
    }
    b.pop();
  }

  /** A door with a lit frame and a short stair. */
  door(x: number, y: number, z: number, w = 1.4, h = 2.1, face = 0) {
    const b = this.b;
    b.push().translate(x, 0, z).rotY(face * Math.PI / 2);
    this.trimM(); b.box(0, y, 0.05, w + 0.4, h + 0.25, 0.2);
    this.glow(0.75); b.box(0, y, 0.16, w, h, 0.05);
    this.teal(0.4); b.box(0, y + h + 0.05, 0.17, w + 0.3, 0.08, 0.05);
    if (y > 0.15) { this.m(C.hull2, { rough: 0.6 }); b.stairs(0, 0, 0.3 + y * 1.6, w + 0.6, y * 1.6, y, Math.max(2, Math.round(y / 0.22))); }
    b.pop();
  }

  /**
   * A hull module: chamfered walls with a navy band, windows on three faces, and a roof:
   * 'flat' (rim and rooftop units), 'arch' (ribbed hangar vault along x) or 'dome' (low cap).
   */
  module(x: number, y: number, z: number, w: number, h: number, d: number, roof: 'flat' | 'arch' | 'dome' = 'flat', o: { win?: number; door?: boolean; navy?: V3 } = {}) {
    const b = this.b;
    this.hull(); b.push().translate(x, y, z);
    b.cbox(0, 0, 0, w, h, d, Math.min(w, d) * 0.12);
    this.m(o.navy ?? C.navy, { rough: 0.35, metal: 0.5 }); b.cbox(0, h * 0.18, 0, w + 0.08, h * 0.16, d + 0.08, Math.min(w, d) * 0.12);
    this.m(C.hull2, { rough: 0.5 }); b.cbox(0, h - 0.12, 0, w + 0.14, 0.24, d + 0.14, Math.min(w, d) * 0.12);
    const wy = h * 0.58, nw = o.win ?? Math.max(2, Math.round(w / 1.6));
    if (h > 1.6) {
      this.windows(0, wy, d / 2, w * 0.75, 0, nw);
      this.windows(w / 2, wy, 0, d * 0.6, 1, Math.max(1, Math.round(d / 2)));
      this.windows(-w / 2, wy, 0, d * 0.6, 3, Math.max(1, Math.round(d / 2)));
    }
    if (o.door) this.door(0, 0, d / 2, Math.min(1.6, w * 0.3), Math.min(2.1, h * 0.45));
    if (roof === 'flat') {
      this.m(C.hull2, { rough: 0.55 }); b.cbox(0, h, 0, w - 0.3, 0.12, d - 0.3, Math.min(w, d) * 0.1);
      this.m(C.trim, { metal: 0.7 }); b.box(-w * 0.2, h + 0.12, -d * 0.15, w * 0.22, 0.5, d * 0.25);
      b.box(w * 0.22, h + 0.12, d * 0.1, w * 0.16, 0.35, d * 0.2);
      this.teal(0.25); b.box(-w * 0.2, h + 0.63, -d * 0.15, w * 0.18, 0.04, d * 0.2);
    } else if (roof === 'arch') {
      const r = d / 2 + 0.05;
      this.m(o.navy ?? C.navy, { rough: 0.3, metal: 0.55 }); b.arch(-w / 2, w / 2, h, 0, r, 14, { ys: 0.62 });
      this.m(C.hull, { rough: 0.35, metal: 0.45 });
      const ribs = Math.max(2, Math.round(w / 1.8));
      for (let i = 0; i <= ribs; i++) { const px = -w / 2 + (w * i) / ribs; b.arch(px - 0.12, px + 0.12, h, 0, r + 0.08, 14, { ys: 0.62 }); }
      this.teal(0.3); b.box(0, h + r * 0.62 + 0.02, 0, w * 0.9, 0.06, 0.2);
    } else {
      this.m(o.navy ?? C.navy, { rough: 0.3, metal: 0.55 });
      b.push().scale(w / 2, 1, d / 2).sphere(0, h, 0, 1, 18, 6, { hemi: true, ys: 0.9 }).pop();
    }
    b.pop();
  }

  /** Round tower: floors with window bands, a cap ('cone', 'dome', 'glass' or 'flat'). Returns the top height. */
  tower(x: number, z: number, y0: number, r: number, floors: number, cap: 'cone' | 'dome' | 'glass' | 'flat' = 'dome', fh = 1.6) {
    const b = this.b, seg = 18;
    for (let f = 0; f < floors; f++) {
      const y = y0 + f * fh;
      this.hull(); b.cyl(x, z, y, y + fh, r, r, seg, { top: false });
      this.glow(0.45); b.cyl(x, z, y + fh * 0.4, y + fh * 0.78, r + 0.03, r + 0.03, seg, { top: false });
      this.m(C.dark, { metal: 0.6 });
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; b.box(x + Math.sin(a) * (r + 0.04), y + fh * 0.38, z + Math.cos(a) * (r + 0.04), 0.14, fh * 0.42, 0.14); }
      this.m(C.navy, { metal: 0.5 }); b.cyl(x, z, y + fh - 0.12, y + fh, r + 0.12, r + 0.12, seg);
    }
    const top = y0 + floors * fh;
    if (cap === 'cone') { this.m(C.navy, { metal: 0.5 }); b.cyl(x, z, top, top + r * 1.4, r + 0.15, 0.05, seg); }
    else if (cap === 'dome') { this.m(C.navy, { metal: 0.5 }); b.sphere(x, top, z, r + 0.1, seg, 6, { hemi: true, ys: 0.75 }); }
    else if (cap === 'glass') { this.trimM(); b.cyl(x, z, top, top + 0.2, r + 0.15, r + 0.15, seg); this.g.set({ color: [0.65, 0.95, 1], rough: 0.25 }).sphere(x, top + 0.2, z, r, seg, 7, { hemi: true }); this.accent(0.5, ANIM.pulse); b.sphere(x, top + 0.2, z, r * 0.4, 10, 5); }
    else { this.m(C.hull2); b.cyl(x, z, top, top + 0.15, r + 0.1, r + 0.1, seg); }
    return top;
  }

  /** Storage tank with a domed top, bands and a light. */
  tank(x: number, z: number, y: number, r: number, h: number, col: V3 = C.hull) {
    const b = this.b;
    this.m(col, { rough: 0.4, metal: 0.5 }); b.cyl(x, z, y, y + h, r, r, 16, { top: false }); b.sphere(x, y + h, z, r, 16, 5, { hemi: true, ys: 0.45 });
    this.m(C.navy, { metal: 0.6 }); b.cyl(x, z, y + h * 0.25, y + h * 0.33, r + 0.05, r + 0.05, 16, { top: false }); b.cyl(x, z, y + h * 0.75, y + h * 0.83, r + 0.05, r + 0.05, 16, { top: false });
    this.accent(0.45, ANIM.blink); b.sphere(x, y + h + r * 0.45, z, 0.12, 6, 3);
  }

  /** A bent pipe between two points via a riser. */
  pipe(a: V3, c: V3, r = 0.16) {
    const b = this.b, mid: V3 = [a[0], c[1], a[2]];
    this.m(C.trim, { rough: 0.35, metal: 0.8 }); b.tube([a, mid, c], r, 8);
    b.sphere(mid[0], mid[1], mid[2], r * 1.25, 8, 4);
    this.m(C.dark); b.cyl(a[0], a[2], a[1] + 0.3, a[1] + 0.45, r * 1.5, r * 1.5, 8);
  }

  /** Glass dome on a metal ring with ribs. */
  glassDome(x: number, y: number, z: number, r: number, ribs = 6, ys = 0.9) {
    const b = this.b;
    this.trimM(); b.cyl(x, z, y, y + 0.3, r + 0.2, r + 0.2, 24);
    this.teal(0.35); b.cyl(x, z, y + 0.3, y + 0.36, r + 0.08, r + 0.08, 24, { top: false });
    this.trimM();
    for (let i = 0; i < ribs; i++) {
      const a = (i / ribs) * Math.PI * 2, path: V3[] = [];
      for (let k = 0; k <= 8; k++) { const t = (k / 8) * Math.PI / 2; path.push([x + Math.sin(a) * Math.cos(t) * (r + 0.03), y + 0.3 + Math.sin(t) * r * ys, z + Math.cos(a) * Math.cos(t) * (r + 0.03)]); }
      b.tube(path, 0.07, 5);
    }
    this.g.set({ color: [0.62, 0.92, 1], rough: 0.25 }).sphere(x, y + 0.3, z, r, 24, 9, { hemi: true, ys });
  }

  /** A pole with a navy pennant and a glowing emblem. */
  pennant(x: number, z: number, y: number, h = 4.2, face = 0) {
    const b = this.b;
    this.m(C.trim, { metal: 0.8 }); b.cyl(x, z, y, y + h, 0.07, 0.06, 6); b.sphere(x, y + h, z, 0.12, 6, 3);
    b.push().translate(x, y, z).rotY(face);
    this.m(C.navy, { rough: 0.7, metal: 0 }); b.box(0.45, h - 2.1, 0, 0.8, 1.9, 0.04);
    this.m(C.white, { rough: 0.6, metal: 0 }); b.box(0.45, h - 2.2, 0.01, 0.82, 0.1, 0.05).box(0.45, h - 0.3, 0.01, 0.82, 0.1, 0.05);
    this.accent(0.5); b.box(0.45, h - 1.3, 0.03, 0.34, 0.34, 0.03);
    b.pop();
  }

  /** Antenna mast with a blinking tip. */
  antenna(x: number, z: number, y: number, h: number) {
    const b = this.b;
    this.m(C.trim, { metal: 0.8 }); b.cyl(x, z, y, y + h, 0.08, 0.03, 6);
    b.segment([x, y + h * 0.6, z], [x + 0.5, y + h * 0.6, z], 0.03, 4).segment([x, y + h * 0.8, z], [x - 0.4, y + h * 0.8, z], 0.03, 4);
    this.b.set({ color: C.red, emis: 0.8, anim: ANIM.blink }); b.sphere(x, y + h, z, 0.1, 6, 3);
  }

  /** A dish on a pivot, tilted toward the open sea. */
  dish(x: number, z: number, y: number, r: number, yaw = 0.6, tilt = 0.7) {
    const b = this.b;
    this.m(C.trim, { metal: 0.8 }); b.cyl(x, z, y, y + 0.9, 0.25, 0.18, 8);
    b.push().translate(x, y + 1.2, z).rotY(yaw).rotX(-tilt);
    this.hull(); b.lathe(0, 0, [[0, 0], [r * 0.3, 0.05], [r * 0.7, 0.22], [r, 0.5], [r * 0.96, 0.52], [r * 0.66, 0.3], [0, 0.18]], 18);
    this.m(C.trim); b.segment([0, 0.1, 0], [0, r * 0.9, 0], 0.05, 4);
    this.accent(0.7, ANIM.pulse); b.sphere(0, r * 0.9, 0, 0.14, 6, 3);
    b.pop();
  }

  /** A hologram: a lit disc and a rotating-looking cone of light above it. */
  holo(x: number, y: number, z: number, r: number, h: number) {
    const b = this.b;
    this.trimM(); b.cyl(x, z, y, y + 0.25, r, r * 1.05, 20);
    this.accent(0.6, ANIM.pulse); b.ring(x, y + 0.27, z, r * 0.4, r * 0.85, 20);
    this.g.set({ color: this.L.accent, emis: 0.12, rough: 0.6 }).cyl(x, z, y + 0.3, y + h, r * 0.8, r * 0.25, 16, { top: false });
  }

  /** Planters with coral and kelp, and a sea-tree or two on bigger lots. */
  greenery(spots: [number, number][], y = 0) {
    const R = rng(this.L.seed);
    for (const [x, z] of spots) {
      this.m(C.trim, { metal: 0.6 }); this.b.cyl(x, z, y, y + 0.45, 0.75, 0.8, 10);
      this.m([0.18, 0.15, 0.14], { rough: 1, metal: 0 }); this.b.disc(x, y + 0.43, z, 0.7, 10);
      plants(this.b, x, z, 0.6, Math.floor(R() * 1e6), { y: y + 0.43, count: 4 });
    }
  }

  /** Scaffolding and a crane over a site being built (level 0 with work under way). */
  scaffold(w: number, d: number, h: number) {
    const b = this.b, y = this.base(w, d);
    this.m(C.hull2); b.cbox(0, y, 0, w * 0.7, h * 0.35, d * 0.7, 0.6);
    this.b.set({ color: [0.95, 0.68, 0.2], rough: 0.5, metal: 0.4 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl(sx * w * 0.38, sz * d * 0.38, y, y + h, 0.07, 0.07, 5);
    for (let k = 1; k <= 3; k++) { const yy = y + (h * k) / 3; b.box(0, yy, d * 0.38, w * 0.78, 0.08, 0.08).box(0, yy, -d * 0.38, w * 0.78, 0.08, 0.08).box(w * 0.38, yy, 0, 0.08, 0.08, d * 0.78).box(-w * 0.38, yy, 0, 0.08, 0.08, d * 0.78); }
    // crane
    b.cyl(w * 0.42, -d * 0.42, y, y + h + 3, 0.15, 0.15, 6);
    b.segment([w * 0.42, y + h + 3, -d * 0.42], [-w * 0.3, y + h + 3, d * 0.1], 0.1, 4);
    this.m(C.dark); b.segment([-w * 0.1, y + h + 3, -d * 0.05], [-w * 0.1, y + h * 0.5, -d * 0.05], 0.02, 3);
    this.accent(0.6, ANIM.blink); b.sphere(w * 0.42, y + h + 3.2, -d * 0.42, 0.14, 6, 3);
  }
}

type Recipe = (k: Kit, s: number) => void;

/** Lv band → a little extra height or count. */
const by = (band: number, ...v: number[]) => v[Math.min(v.length - 1, Math.max(0, band - 1))];

const R: Record<BuildingId, Recipe> = {
  // ---------------- Central Core & Crew
  magmacore: (k, s) => {
    // The Abyssal Heart: a stepped round foundation with four grand stairs, a domed pavilion ringed with lit arches,
    // and the crystal cluster crowning it. It grows a second ring, gold trim and a floating halo with the level.
    const b = k.b, band = k.band, R0 = s / 2 - 1;
    const steps = [[R0, 0.9], [R0 - 2.2, 0.9], [R0 - 4.2, 0.9]];
    let y = 0;
    for (const [r, h] of steps) {
      k.m([0.46, 0.5, 0.56], { rough: 0.6, metal: 0.25, anim: ANIM.ground }); b.cyl(0, 0, y, y + h, r, r, 48);
      k.m(C.navy, { metal: 0.6 }); b.cyl(0, 0, y + h * 0.15, y + h * 0.45, r + 0.04, r + 0.04, 48, { top: false });
      k.teal(0.2); b.cyl(0, 0, y + h - 0.1, y + h - 0.05, r + 0.03, r + 0.03, 48, { top: false });
      y += h;
    }
    // four grand stairs on the axes
    for (let q = 0; q < 4; q++) {
      b.push().rotY(q * Math.PI / 2);
      k.m(C.hull, { rough: 0.5 }); b.stairs(0, 0, R0 + 0.6, 4.2, 4.8, y, 10);
      k.m(C.navy, { metal: 0.6 }); b.box(-2.4, 0, R0 - 1.8, 0.5, y + 0.4, 5.2).box(2.4, 0, R0 - 1.8, 0.5, y + 0.4, 5.2);
      k.teal(0.4); b.box(-2.4, y + 0.4, R0 - 1.8, 0.3, 0.06, 5).box(2.4, y + 0.4, R0 - 1.8, 0.3, 0.06, 5);
      b.pop();
    }
    // the pavilion: a ring of lit arched bays under a ribbed cupola
    const pr = R0 - 6, ph = 3.2 + band * 0.4;
    k.hull(); b.cyl(0, 0, y, y + ph, pr, pr, 32, { top: false });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      b.push().rotY(a);
      k.trimM(); b.box(0, y, pr - 0.1, 2.2, ph * 0.82, 0.3);
      k.glow(0.7); b.box(0, y + 0.2, pr + 0.08, 1.6, ph * 0.7, 0.05);
      k.m(C.navy); b.box(1.45, y, pr - 0.05, 0.5, ph, 0.5);
      b.pop();
    }
    k.m(C.navy, { metal: 0.55, rough: 0.3 }); b.sphere(0, y + ph, 0, pr + 0.3, 32, 7, { hemi: true, ys: 0.42 });
    k.trimM();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, path: V3[] = [];
      for (let j = 0; j <= 6; j++) { const t = (j / 6) * Math.PI / 2; path.push([Math.sin(a) * Math.cos(t) * (pr + 0.35), y + ph + Math.sin(t) * (pr + 0.3) * 0.42, Math.cos(a) * Math.cos(t) * (pr + 0.35)]); }
      b.tube(path, 0.09, 4);
    }
    const top = y + ph + (pr + 0.3) * 0.42;
    // crystal socket and cluster
    k.trimM(); b.cyl(0, 0, top - 0.3, top + 0.4, 3.8, 3.4, 20);
    k.teal(0.5); b.ring(0, top + 0.42, 0, 2.8, 3.3, 28);
    const crystal = (x: number, z: number, y0: number, r: number, h: number, lean: number, yaw: number, bright: number) => {
      b.push().translate(x, y0, z).rotY(yaw).rotZ(lean);
      b.set({ color: [0.16, 0.42, 0.95], emis: 0.17 * bright, rough: 0.08, metal: 0.35, anim: ANIM.pulse });
      b.lathe(0, 0, [[0, -0.2], [r * 0.85, 0], [r, h * 0.7], [0, h]], 6, { flat: true });
      b.set({ color: [0.5, 0.85, 1.0], emis: 0.42 * bright, rough: 0.08, anim: ANIM.pulse });
      b.lathe(0, 0, [[r * 0.3, h * 0.55], [r * 0.42, h * 0.72], [0, h * 1.01]], 6, { flat: true });
      b.pop();
    };
    const H = 6.5 + band * 1.6;
    crystal(0, 0, top + 0.2, 1.6 + band * 0.15, H, 0, 0.3, 1.2);
    const n = 4 + band * 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.4, d = 2.2 + (i % 2) * 0.7;
      crystal(Math.sin(a) * d, Math.cos(a) * d, top + 0.1, 0.6 + (i % 3) * 0.15, H * (0.38 + (i % 3) * 0.12), 0.35 + (i % 2) * 0.15, -a + Math.PI / 2, 1);
    }
    // a floating halo from band 3, and pillar lamps on the lowest step from band 2
    if (band >= 3) {
      const path: V3[] = []; for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2; path.push([Math.sin(a) * 5.2, top + H * 0.6, Math.cos(a) * 5.2]); }
      b.set({ color: [0.55, 0.9, 1], emis: 0.45, rough: 0.2, anim: ANIM.pulse }); b.tube(path, 0.14, 6);
      k.trimM(); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; b.box(Math.sin(a) * 5.2, top + H * 0.6 - 0.25, Math.cos(a) * 5.2, 0.5, 0.5, 0.5); }
    }
    if (band >= 2) for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8, r = R0 - 1.1;
      k.trimM(); b.cyl(Math.sin(a) * r, Math.cos(a) * r, 0.9, 3.4, 0.22, 0.18, 8);
      b.set({ color: C.amber, emis: 0.8, anim: ANIM.flicker }); b.sphere(Math.sin(a) * r, 3.5, Math.cos(a) * r, 0.28, 8, 4);
    }
    if (band >= 4) for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2 + Math.PI / 4; k.trimM(); b.cyl(Math.sin(a) * (pr - 0.6), Math.cos(a) * (pr - 0.6), y + ph, y + ph + 4.5, 0.4, 0.05, 8); }
  },

  exchanger: (k, s) => {
    const b = k.b, band = k.band, y = k.base(s - 3, s - 3);
    k.module(-2.2, y, 1.2, 6.2, 3.2 + band * 0.3, 5, 'flat', { door: true });
    // heat exchanger stack: finned cylinder with an orange core
    const ty = y, th = 5 + band * 1.2;
    k.hull(); b.cyl(3.2, -1.5, ty, ty + th, 1.5, 1.5, 18);
    k.m(C.navy, { metal: 0.6 });
    for (let i = 0; i < 6 + band * 2; i++) b.cyl(3.2, -1.5, ty + 0.6 + i * (th - 1) / (6 + band * 2), ty + 0.75 + i * (th - 1) / (6 + band * 2), 1.85, 1.85, 18);
    b.set({ color: [1, 0.55, 0.25], emis: 0.7, anim: ANIM.pulse }); b.cyl(3.2, -1.5, ty + th, ty + th + 0.25, 0.9, 0.9, 14);
    k.tank(3.6, 3.2, y, 1.0, 2.2 + band * 0.4, C.hull2);
    k.pipe([1.0, y + 0.4, 2.4], [3.2, y + 2.2, -0.2]);
    if (band >= 3) k.tank(-4.6, -3.6, y, 1.1, 3, C.hull);
    if (band >= 2) k.antenna(-3.8, -1, y + 3.5 + band * 0.3, 2.5);
    k.greenery([[-5.8, 5.6], [5.6, 5.8]]);
  },

  messhall: (k, s) => {
    const b = k.b, band = k.band, y = k.base(s - 2.5, s - 3);
    k.module(0, y, -0.8, 9 + band * 0.6, 3 + band * 0.25, 6.4, 'arch', { door: true, win: 5 });
    // terrace with tables and parasols
    k.m(C.hull2, { rough: 0.6 }); b.box(0, y, 4.3, 10, 0.15, 3);
    for (const tx of [-3.2, 0, 3.2]) {
      k.m(C.trim); b.cyl(tx, 4.3, y + 0.15, y + 0.85, 0.06, 0.06, 6); k.m(C.white, { metal: 0 }); b.cyl(tx, 4.3, y + 0.85, y + 0.92, 0.55, 0.55, 12);
      k.m(C.trim); b.cyl(tx, 4.3, y + 0.92, y + 2.3, 0.04, 0.04, 5);
      b.set({ color: band >= 3 ? C.blue : C.teal, rough: 0.7 }); b.cyl(tx, 4.3, y + 2.1, y + 2.55, 1.3, 0.05, 10, { bottom: true });
    }
    if (band >= 2) k.tower(5.3, -3.6, y, 1.1, by(band, 1, 2, 2, 3), 'dome');
    if (band >= 4) k.glassDome(-4.6, y + 3.2, -2.5, 1.5);
    k.greenery([[-6, 5.5], [6, 5.6]]);
  },

  quarters: (k, s) => {
    const b = k.b, band = k.band, y = k.base(s - 2.5, s - 2.5);
    const floors = by(band, 1, 2, 2, 3);
    for (let f = 0; f < floors; f++) {
      const w = 8.5 - f * 1.4, d = 6.5 - f * 1;
      k.module(-0.5, y + f * 2.6, -0.5, w, 2.6, d, f === floors - 1 ? (band >= 3 ? 'arch' : 'flat') : 'flat', { door: f === 0 });
      // balconies with railings
      k.m(C.hull2); b.box(-0.5, y + f * 2.6 + 0.9, d / 2 - 0.5 + 0.9, w * 0.7, 0.12, 0.9);
      k.teal(0.3); b.box(-0.5, y + f * 2.6 + 1.5, d / 2 - 0.5 + 1.3, w * 0.7, 0.05, 0.05);
    }
    if (band >= 2) k.tower(4.6, -2.8, y, 1, floors + 1, band >= 4 ? 'glass' : 'cone');
    k.pennant(-5.6, 3.8, y, 3.6 + floors * 0.6);
    k.greenery([[5.4, 5.2], [-5.4, -5]]);
    seaTree(b, 5.2, 1.5, 0.7, k.L.seed, y);
  },

  sickbay: (k, s) => {
    const b = k.b, band = k.band, y = k.base(s - 3, s - 3);
    k.module(0, y, 0, 8, 3 + band * 0.3, 6.5, 'flat', { door: true, navy: [0.2, 0.55, 0.55] });
    // glowing cross on the roof
    const ry = y + 3 + band * 0.3 + 0.15;
    k.m(C.white, { metal: 0.1 }); b.box(1.5, ry, 0.5, 3, 0.12, 3);
    b.set({ color: [0.3, 1, 0.75], emis: 0.6, anim: ANIM.pulse }); b.box(1.5, ry + 0.12, 0.5, 2.2, 0.06, 0.6).box(1.5, ry + 0.12, 0.5, 0.6, 0.06, 2.2);
    k.glassDome(-2.4, ry - 0.1, -1.3, 1.3 + band * 0.15);
    if (band >= 3) k.module(-1.8, y, -5.2, 4.5, 2.4, 2.4, 'dome');
    k.greenery([[-5.4, 5.2], [5.4, 5.2]]);
  },

  mirror: (k, s) => {
    const b = k.b, band = k.band, y = k.base(s - 3, s - 3);
    // receiver tower in the middle, mirrors tilted at it
    const top = k.tower(0, -0.5, y, 1.2, by(band, 2, 3, 3, 4), 'flat', 1.5);
    b.set({ color: [1, 0.85, 0.4], emis: 0.9, anim: ANIM.pulse }); b.sphere(0, top + 0.9, -0.5, 0.9, 14, 7);
    k.trimM(); b.cyl(0, -0.5, top, top + 0.5, 0.6, 0.3, 10);
    const n = 6 + band * 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, r = 4.6 + (i % 2) * 0.9, x = Math.sin(a) * r, z = -0.5 + Math.cos(a) * r;
      k.m(C.trim); b.cyl(x, z, y, y + 0.9, 0.12, 0.1, 6);
      b.push().translate(x, y + 1.1, z).rotY(a + Math.PI).rotX(0.55);
      b.set({ color: [0.75, 0.85, 0.95], rough: 0.05, metal: 1 }); b.box(0, -0.5, 0, 1.4, 1.0, 0.06);
      k.trimM(); b.box(0, -0.55, -0.05, 1.5, 1.1, 0.04);
      b.pop();
    }
    k.greenery([[-5.8, 5.8]]);
  },

  // ---------------- Command, Research & Intel
  hall: (k, s) => {
    // Covenant Hall: a grand colonnaded hall under a glass-and-brass dome, with pennants
    const b = k.b, band = k.band, y = k.base(s - 2, s - 2.5, 0.8);
    const w = 10, d = 7, h = 3.4 + band * 0.3;
    k.hull(); b.cbox(0, y, -0.8, w, h, d, 1);
    k.m(C.navy); b.cbox(0, y + h - 0.6, -0.8, w + 0.2, 0.6, d + 0.2, 1);
    // portico of columns
    for (let i = 0; i < 6; i++) { const x = -4 + i * 1.6; k.m(C.white, { rough: 0.4, metal: 0.2 }); b.cyl(x, 3.3, y, y + h, 0.3, 0.26, 10); k.trimM(); b.cyl(x, 3.3, y + h - 0.25, y + h, 0.4, 0.4, 10); }
    k.m(C.hull2); b.box(0, y + h, 2.6, w, 0.4, 2.2);
    k.m(C.navy); b.cbox(0, y + h + 0.4, 2.6, 7, 0.6, 2, 0.3);
    k.windows(0, y + h * 0.55, d / 2 - 0.8, w * 0.8, 0, 6, 0.6, 1.3, 0.6);
    k.door(0, y, d / 2 - 0.75, 1.8, 2.4);
    k.m(C.hull, { rough: 0.5 }); b.stairs(0, 0, 6.7, 6, 2.4, y, 4);
    k.glassDome(0, y + h, -1.2, 2.6 + band * 0.25, 8);
    if (band >= 3) for (const sx of [-1, 1]) k.tower(sx * 4.3, -3.6, y, 0.9, by(band, 1, 2, 2, 3), band >= 4 ? 'cone' : 'dome');
    k.pennant(-6.2, 4.2, y, 5); k.pennant(6.2, 4.2, y, 5, Math.PI);
    k.greenery([[-6.2, -5.5], [6.2, -5.5]]);
  },

  archive: (k, s) => {
    // Naval Academy: lab wings round a big glass dome with a glowing specimen
    const b = k.b, band = k.band, y = k.base(s - 2.5, s - 2.5);
    k.module(-3.3, y, 0.8, 4, 2.8 + band * 0.25, 7, 'flat', { door: true });
    k.module(3.6, y, 1.4, 3.6, 2.4, 5.6, 'arch');
    k.glassDome(0.2, y, -2.2, 3.1 + band * 0.2, 8, 1);
    b.set({ color: [0.4, 1, 0.85], emis: 0.5, anim: ANIM.pulse }); b.sphere(0.2, y + 1.6, -2.2, 0.9, 12, 6);
    k.m(C.trim); b.cyl(0.2, -2.2, y + 0.3, y + 0.9, 0.9, 0.6, 12);
    plants(b, 0.2, -2.2, 2.2, k.L.seed + 3, { y: y + 0.32, count: 6 });
    k.tank(5.4, -4.6, y, 0.8, 2 + band * 0.3, C.white);
    if (band >= 2) k.dish(-4.6, -4.2, y, 1.4, 0.4, 0.8);
    if (band >= 4) k.tower(-5.2, 4.8, y, 0.7, 3, 'glass');
    k.greenery([[5.6, 5.6]]);
  },

  relicbeacon: (k, s) => {
    // Sonar Array: a lattice mast with a big dish, sonar rings on a hologram plinth
    const b = k.b, band = k.band, y = k.base(s - 3, s - 3);
    k.module(-2.5, y, 2.3, 5.5, 2.5, 4, 'flat', { door: true });
    const mh = 6 + band * 1.5;
    k.trimM();
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) b.segment([2.8 + sx * 1.3, y, -2 + sz * 1.3], [2.8 + sx * 0.3, y + mh, -2 + sz * 0.3], 0.1, 5);
    for (let i = 1; i < 5; i++) { const t = i / 5, r = 1.3 - t * 1, yy = y + mh * t; b.box(2.8, yy, -2, r * 2 + 0.2, 0.08, r * 2 + 0.2); }
    k.dish(2.8, -2, y + mh - 0.6, 1.8 + band * 0.25, -0.5, 0.75);
    k.holo(-3.8, y, -3.2, 1.5, 2.2 + band * 0.4);
    if (band >= 3) k.dish(-5, 0, y + 2.6, 1, 1.2, 0.5);
    k.antenna(-1, 1, y + 2.5, 3);
    k.greenery([[5.6, 5.6]]);
  },

  subdock: (k, s) => {
    // Tactical Bridge: a stepped command tower with a glass bridge deck on top
    const b = k.b, band = k.band, y = k.base(s - 2.5, s - 2.5);
    k.module(0, y, 1.2, 9, 2.6, 6, 'flat', { door: true });
    const floors = by(band, 2, 3, 3, 4);
    const top = k.tower(-1, -2.2, y, 2.2, floors, 'flat', 1.7);
    // the bridge: a wide band of glass with a lit console ring and a roof disc
    k.trimM(); b.cyl(-1, -2.2, top, top + 0.3, 3, 3, 24);
    k.g.set({ color: [0.6, 0.92, 1], rough: 0.2 }).cyl(-1, -2.2, top + 0.3, top + 1.6, 2.9, 3.05, 24, { top: false });
    k.accent(0.5, ANIM.pulse); b.cyl(-1, -2.2, top + 0.3, top + 1.0, 1.4, 1.4, 16);
    k.m(C.navy); b.cyl(-1, -2.2, top + 1.6, top + 1.9, 3.3, 3.1, 24);
    k.antenna(0, -2.2, top + 1.9, 3 + band * 0.4); k.antenna(-2.2, -1.4, top + 1.9, 2);
    if (band >= 3) k.dish(3.5, -3.2, y, 1.3, -0.4, 0.8);
    k.pennant(5, 4.6, y, 4.4, Math.PI);
    k.greenery([[-5.8, 5.4]]);
  },

  temple: (k, s) => {
    // Ancient Temple Arch: weathered stone ruins of the fallen empire, glowing runes, moss and coral
    const b = k.b, band = k.band;
    b.set({ color: [0.5, 0.52, 0.48], rough: 0.95 }); b.cbox(0, 0, 0, s - 3, 0.6, s - 3, 1.5);
    b.set({ color: C.stone, rough: 0.9 }); b.cbox(0, 0.6, -0.5, s - 6, 0.5, s - 7, 1);
    const y = 1.1;
    const stone: Mat = { color: [0.62, 0.58, 0.5], rough: 0.92, metal: 0 };
    // the great arch: two pylons and a lintel stepped like a ziggurat
    for (const sx of [-1, 1]) {
      b.set(stone); b.cbox(sx * 3, y, -1, 1.8, 6 + band * 0.4, 1.8, 0.3);
      b.set({ color: [0.3, 0.95, 0.85], emis: 0.45, anim: ANIM.pulse }); for (let i = 0; i < 4; i++) b.box(sx * 3, y + 1 + i * 1.2, -0.08, 0.7, 0.25, 0.04);
    }
    b.set(stone); b.cbox(0, y + 6 + band * 0.4, -1, 8.2, 1.2, 2.2, 0.3); b.cbox(0, y + 7.2 + band * 0.4, -1, 5.6, 0.8, 1.8, 0.3);
    b.set({ color: [0.85, 0.45, 1], emis: 0.6, anim: ANIM.pulse }); b.sphere(0, y + 3.2, -1, 0.8 + band * 0.1, 12, 6);
    k.trimM(); b.ring(0, y + 3.2, -1, 1.1, 1.3, 20);
    // broken columns and fallen blocks
    const R = rng(k.L.seed);
    for (let i = 0; i < 6; i++) { const x = (R() - 0.5) * 10, z = 1.5 + R() * 3; b.set(stone); b.cyl(x, z, y, y + 0.6 + R() * 2.2, 0.35, 0.32, 8); }
    b.set(stone); b.cbox(-4.5, y, 4.5, 1.4, 0.7, 1, 0.2);
    k.m(C.hull, { rough: 0.6 }); b.stairs(0, 0, 6.5, 4, 2, y, 5);
    plants(b, -5, -4.5, 1.6, k.L.seed + 1, { y: 0.6, count: 7 }); plants(b, 5, -4, 1.6, k.L.seed + 2, { y: 0.6, count: 7 });
    if (band >= 3) { k.holo(4.6, y, 3.6, 1, 2); }
    seaTree(b, -5.2, 2.6, 0.8, k.L.seed + 4, 0.6);
  },

  // ---------------- Resource & Vault Wing
  kelpfarm: (k, s) => {
    const b = k.b, band = k.band, y = k.base(s - 2, s - 2);
    const rows = by(band, 2, 2, 3, 3);
    for (let r = 0; r < rows; r++) {
      const z = -3.2 + r * (6.4 / Math.max(1, rows - 1)) * (rows > 1 ? 1 : 0);
      k.m(C.trim); b.box(0, y, z, 9, 0.35, 2.2);
      b.set({ color: [0.2, 0.9, 0.65], emis: 0.35, anim: ANIM.pulse }); b.box(0, y + 0.35, z, 8.6, 0.05, 1.9);
      plants(b, 0, z, 3.6, k.L.seed + r, { y: y + 0.38, count: 10, tall: 0.7 });
      k.trimM(); for (let i = 0; i <= 4; i++) b.arch(-4.5 + i * 2.25 - 0.05, -4.5 + i * 2.25 + 0.05, y + 0.35, z, 1.15, 10);
      k.g.set({ color: [0.6, 1, 0.85], rough: 0.2 }).arch(-4.5, 4.5, y + 0.35, z, 1.1, 12);
    }
    if (band >= 2) k.tank(-4.8, 4.6, y, 0.6, 1.6, C.white);
    if (band >= 3) k.module(4.1, y, 4.4, 2.6, 2, 2.2, 'flat');
  },

  quarry: (k, s) => {
    const b = k.b, band = k.band, y = k.base(s - 2, s - 2);
    // crusher house, conveyor and an ore pile glowing with violet seams
    k.module(-2, y, -1.5, 5, 3 + band * 0.3, 4.4, 'flat', { navy: [0.42, 0.32, 0.2] });
    k.m(C.trim, { metal: 0.7 }); b.segment([0.5, y + 2.5, -1.5], [4.2, y + 0.8, 3], 0.4, 4);
    k.m(C.dark); b.box(2.4, y, 0.8, 0.3, 1.8, 0.3);
    b.set({ color: [0.32, 0.3, 0.34], rough: 1 }); b.sphere(4, y, 3.4, 1.6 + band * 0.15, 8, 4, { hemi: true, ys: 0.6 });
    b.set({ color: [0.75, 0.45, 1], emis: 0.35, anim: ANIM.pulse }); for (let i = 0; i < 5; i++) b.box(3.4 + (i % 3) * 0.5, y + 0.4 + (i % 2) * 0.3, 2.8 + i * 0.3, 0.25, 0.2, 0.25);
    // drill rig
    const dh = 4 + band;
    k.trimM(); for (const [sx, sz] of [[-1, -1], [1, -1], [0, 1]] as const) b.segment([-4 + sx * 1, y, 3 + sz * 1], [-4, y + dh, 3], 0.1, 4);
    b.set({ color: [1, 0.65, 0.25], emis: 0.6, anim: ANIM.blink }); b.sphere(-4, y + dh, 3, 0.18, 6, 3);
    if (band >= 3) k.tank(4.2, -3.8, y, 0.9, 2.2, C.hull2);
  },

  ventrig: (k, s) => {
    const b = k.b, band = k.band, y = k.base(s - 2, s - 2);
    // a vent well capped by a derrick, gas tanks and a violet flare
    k.m(C.dark); b.cyl(0, 0, y, y + 0.6, 2, 2.2, 16);
    b.set({ color: [0.7, 0.45, 1], emis: 0.6, anim: ANIM.pulse }); b.disc(0, y + 0.62, 0, 1.6, 16);
    const dh = 5 + band * 0.9;
    k.trimM(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; b.segment([Math.sin(a) * 2, y, Math.cos(a) * 2], [0, y + dh, 0], 0.1, 4); }
    for (let i = 1; i < 4; i++) { const t = i / 4; b.ring(0, y + dh * t, 0, 2 * (1 - t) - 0.08, 2 * (1 - t) + 0.08, 4, { from: Math.PI / 4, to: Math.PI * 2 + Math.PI / 4 }); }
    b.set({ color: [0.8, 0.55, 1], emis: 0.8, anim: ANIM.pulse }); b.sphere(0, y + dh + 0.3, 0, 0.35, 8, 4);
    k.tank(-3.8, 3.4, y, 1, 2 + band * 0.3, C.white); k.tank(3.8, 3.4, y, 1, 2 + band * 0.3, C.white);
    k.pipe([-2.8, y + 0.5, 3.4], [-1.2, y + 0.4, 0.8]);
    if (band >= 3) k.module(3.6, y, -3.6, 3, 2.2, 2.6, 'flat');
  },

  smeltery: (k, s) => {
    const b = k.b, band = k.band, y = k.base(s - 2, s - 2);
    k.module(-1.2, y, -0.5, 6, 3.2 + band * 0.3, 5, 'arch', { navy: [0.35, 0.25, 0.2] });
    // smelting mouth and crucible glow
    b.set({ color: [1, 0.45, 0.15], emis: 0.85, anim: ANIM.pulse }); b.box(-1.2, y + 0.4, 2.05, 2.2, 1.6, 0.06);
    k.trimM(); b.box(-1.2, y + 0.3, 2.0, 2.6, 2.0, 0.05);
    k.m(C.dark); b.cyl(3.6, -1.8, y, y + 1.2, 1.2, 1.4, 14);
    b.set({ color: [1, 0.5, 0.15], emis: 0.8, anim: ANIM.pulse }); b.disc(3.6, y + 1.22, -1.8, 1, 14);
    // one modest flue
    k.m(C.hull2); b.cyl(-3.4, -2.2, y + 3.2, y + 5 + band * 0.4, 0.45, 0.4, 10);
    k.m(C.dark); b.cyl(-3.4, -2.2, y + 5 + band * 0.4, y + 5.2 + band * 0.4, 0.55, 0.55, 10);
    // ingots stacked by the door
    k.m(C.brass, { metal: 0.9, rough: 0.25 }); for (let i = 0; i < 3 + band; i++) b.box(3 + (i % 3) * 0.7, y + Math.floor(i / 3) * 0.3, 3.4, 0.6, 0.28, 1);
  },

  vault: (k, s) => {
    // Pressure Vault: a heavy bunker with a round vault door and brass bands
    const b = k.b, band = k.band, y = k.base(s - 2, s - 2);
    const h = 3.2 + band * 0.35;
    k.m(C.hull2, { rough: 0.5, metal: 0.45 }); b.cbox(0, y, -0.6, 9, h, 7, 1.6, { inset: 0.12 });
    k.m(C.navy); b.cbox(0, y + h * 0.15, -0.6, 9.15, 0.5, 7.15, 1.6);
    k.trimM(); b.push().translate(0, y + 1.55, 2.9).rotX(Math.PI / 2).cyl(0, 0, 0, 0.45, 1.5, 1.5, 24).pop();
    k.m(C.brass, { metal: 0.95, rough: 0.2 }); b.push().translate(0, y + 1.55, 3.36).rotX(Math.PI / 2).ring(0, 0, 0, 0.9, 1.3, 24).pop();
    k.accent(0.55, ANIM.pulse); b.push().translate(0, y + 1.55, 3.38).rotX(Math.PI / 2).ring(0, 0, 0, 0.25, 0.4, 16).pop();
    for (const sx of [-1, 1]) { k.glow(0.5); b.box(sx * 3.2, y + 1.7, 2.92, 1.2, 0.5, 0.05); }
    // crates
    const R = rng(k.L.seed);
    for (let i = 0; i < 2 + band; i++) { k.m(R() < 0.5 ? C.navy : [0.55, 0.42, 0.24], { rough: 0.7, metal: 0.2 }); b.box(-4.6 + i * 1.1, y, 4.6, 1, 0.9, 1); }
    if (band >= 3) k.antenna(3.5, -3, y + h, 2.5);
  },

  // ---------------- Naval & Military Wing
  barracks: (k, s) => {
    // Submarine Drydock: a long ribbed hangar open to a lit slipway with a submarine in it, and a gantry crane
    const b = k.b, band = k.band, y = k.base(s - 1.5, s - 1.5);
    k.module(-1.5, y, -1.6, 12, 3.6 + band * 0.3, 8.5, 'arch', { win: 6 });
    // slipway pool in front
    k.m(C.dark); b.box(1.2, y - 0.2, 5.0, 11, 0.2, 4.2);
    k.b.set({ color: [0.1, 0.5, 0.6], emis: 0.12, rough: 0.05, metal: 0.6 }); b.box(1.2, y - 0.05, 5.0, 10.4, 0.02, 3.6);
    // submarine
    b.push().translate(1.5, y + 0.3, 5.0);
    b.set({ color: [0.32, 0.36, 0.42], rough: 0.4, metal: 0.6 }); b.push().rotZ(-Math.PI / 2).scale(1, 1, 0.9).lathe(0, 0, [[0, -4], [0.6, -3.4], [0.9, -2], [0.95, 1.5], [0.6, 3.4], [0, 4]], 14).pop();
    b.set({ color: [0.36, 0.4, 0.46], rough: 0.4, metal: 0.6 }); b.cbox(0.6, 0.6, 0, 1.6, 1.1, 0.7, 0.2);
    b.set({ color: C.amber, emis: 0.6 }); b.box(0.6, 1.2, 0.36, 1, 0.2, 0.02);
    b.pop();
    // gantry crane over the slipway
    k.m([0.95, 0.7, 0.2], { rough: 0.5, metal: 0.5 });
    for (const sx of [-4, 6]) { b.box(sx, y, 2.9, 0.35, 5.5, 0.35).box(sx, y, 7.2, 0.35, 5.5, 0.35); b.box(sx, y + 5.5, 5.0, 0.4, 0.4, 4.8); }
    b.box(1, y + 5.9, 5.0, 10.4, 0.4, 0.5);
    k.accent(0.6, ANIM.blink); b.sphere(6, y + 6.2, 2.9, 0.15, 6, 3);
    if (band >= 3) k.tower(-6.5, -5, y, 1.1, 2, 'dome');
    if (band >= 2) k.pennant(-7.6, 3.6, y, 5);
  },

  hullbay: (k, s) => {
    const b = k.b, band = k.band, y = k.base(s - 2.5, s - 2.5);
    k.module(0, y, -1, 9, 3.4 + band * 0.25, 6.5, 'arch', { door: true, navy: [0.2, 0.32, 0.6] });
    // shield emblem on a plinth
    k.m(C.trim); b.cbox(-4, y, 4, 1.4, 1, 1.4, 0.3);
    b.push().translate(-4, y + 1, 4).scale(1, 1.2, 0.2);
    k.accent(0.5); b.lathe(0, 0, [[0, 0], [0.7, 0.4], [0.8, 1.4], [0, 1.6]], 4, { flat: true });
    b.pop();
    k.tank(4.6, 4.2, y, 0.9, 1.8, C.hull2);
    if (band >= 3) k.tower(4.8, -3.8, y, 1, 2, 'cone');
    k.greenery([[0.5, 5.4]]);
  },

  spearbay: (k, s) => {
    const b = k.b, band = k.band, y = k.base(s - 2.5, s - 2.5);
    k.module(-1, y, -1.2, 8.5, 3.2 + band * 0.25, 6, 'arch', { door: true, navy: [0.28, 0.4, 0.22] });
    // harpoon launcher rack
    k.m(C.trim); b.cbox(3.8, y, 3.6, 3, 0.8, 2.4, 0.4);
    for (let i = 0; i < 3 + Math.min(2, band); i++) {
      b.push().translate(2.7 + i * 0.6, y + 0.9, 3.6).rotX(-0.5);
      k.m(C.hull2, { metal: 0.7 }); b.cyl(0, 0, 0, 2.4, 0.15, 0.15, 8);
      b.set({ color: [0.7, 1, 0.3], emis: 0.5 }); b.cyl(0, 0, 2.4, 2.9, 0.15, 0.02, 8);
      b.pop();
    }
    if (band >= 3) k.antenna(-4.8, -4, y + 3.6, 2.6);
    k.greenery([[-5.4, 5.2]]);
  },

  diverbay: (k, s) => {
    const b = k.b, band = k.band, y = k.base(s - 2.5, s - 2.5);
    k.module(-2.6, y, -1.8, 5.8, 3 + band * 0.25, 5.4, 'dome', { door: true });
    // dive pool with a ladder and a glass diving bell
    k.m(C.hull2); b.cyl(3, 2.2, y, y + 0.5, 2.6, 2.6, 24);
    b.set({ color: [0.1, 0.55, 0.65], emis: 0.15, rough: 0.05, metal: 0.6 }); b.disc(3, y + 0.46, 2.2, 2.3, 24);
    k.teal(0.4); b.ring(3, y + 0.5, 2.2, 2.3, 2.45, 24);
    k.m(C.trim); b.segment([3, y + 0.5, 0], [3, y + 4.2, 0], 0.12, 6).segment([3, y + 4.2, 0], [3, y + 4.2, 2.2], 0.1, 6);
    k.glassDome(3, y + 2.2, 2.2, 0.8, 4, 1.4);
    if (band >= 2) k.tank(-5.2, 4.4, y, 0.6, 1.8, C.white);
    if (band >= 3) k.tower(5.3, -4, y, 0.9, 2, 'glass');
  },

  goliathbay: (k, s) => {
    // Goliath Hangar: a tall bay with a giant pressure-suit frame standing in it
    const b = k.b, band = k.band, y = k.base(s - 2, s - 2);
    const h = 5.5 + band * 0.4;
    k.hull(); b.cbox(-3.4, y, -1, 2.2, h, 7.5, 0.5); b.cbox(3.4, y, -1, 2.2, h, 7.5, 0.5);
    k.m(C.navy); b.cbox(0, y + h, -1, 9, 1, 7.5, 0.6);
    k.teal(0.4); b.box(0, y + h - 0.1, 2.8, 4.6, 0.08, 0.1);
    k.windows(-3.4, y + h * 0.6, 2.75, 1.4, 0, 1); k.windows(3.4, y + h * 0.6, 2.75, 1.4, 0, 1);
    // the suit: legs, torso, helmet with a lit visor
    const sx = 0, sz = 0.8, sy = y;
    k.m([0.62, 0.66, 0.72], { metal: 0.75, rough: 0.3 });
    b.cbox(sx - 0.7, sy, sz, 0.8, 2, 0.9, 0.2).cbox(sx + 0.7, sy, sz, 0.8, 2, 0.9, 0.2);
    b.cbox(sx, sy + 2, sz, 2.6, 1.9, 1.5, 0.4);
    b.segment([sx - 1.4, sy + 3.6, sz], [sx - 1.7, sy + 1.9, sz + 0.2], 0.32, 6).segment([sx + 1.4, sy + 3.6, sz], [sx + 1.7, sy + 1.9, sz + 0.2], 0.32, 6);
    b.sphere(sx, sy + 4.4, sz, 0.75, 12, 6);
    b.set({ color: [0.35, 0.9, 1], emis: 0.7 }); b.box(sx, sy + 4.35, sz + 0.55, 0.8, 0.25, 0.2);
    k.accent(0.5, ANIM.pulse); b.box(sx, sy + 2.9, sz + 0.76, 0.6, 0.6, 0.05);
    k.m([0.95, 0.7, 0.2]); b.box(0, sy, 3.6, 4.4, 0.05, 0.4);
    if (band >= 3) k.antenna(3.4, -3.5, y + h + 1, 3);
  },

  dome: (k, s) => {
    // Trench Medbay: a rounded clinic under a glass dome with a soft red cross
    const b = k.b, band = k.band, y = k.base(s - 2.5, s - 2.5);
    k.hull(); b.cyl(0, -0.8, y, y + 2.6 + band * 0.2, 4.4, 4.4, 28);
    k.m([0.55, 0.2, 0.3]); b.cyl(0, -0.8, y + 0.5, y + 0.9, 4.48, 4.48, 28, { top: false });
    k.glow(0.55); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; b.push().translate(Math.sin(a) * 4.42, 0, -0.8 + Math.cos(a) * 4.42).rotY(a).box(0, y + 1.3, 0, 1.1, 0.9, 0.05).pop(); }
    k.glassDome(0, y + 2.6 + band * 0.2, -0.8, 3.4, 8, 0.75);
    b.set({ color: [1, 0.4, 0.5], emis: 0.55, anim: ANIM.pulse }); b.box(0, y + 3.4 + band * 0.2, -0.8, 1.6, 0.4, 0.45).box(0, y + 3.4 + band * 0.2, -0.8, 0.45, 0.4, 1.6);
    k.door(0, y, 3.55, 1.6, 2);
    if (band >= 3) k.module(4.6, y, -4.2, 3, 2.2, 3, 'flat');
    k.greenery([[-5.4, 4.8], [5.4, 4.8]]);
  },

  bulkhead: (k, s) => {
    // Perimeter Bulkhead: an armoured wall section with a turret and searchlight
    const b = k.b, band = k.band, y = k.base(s - 2, s - 3);
    k.m(C.hull2, { metal: 0.55, rough: 0.4 }); b.cbox(0, y, -1.5, 12, 2.6 + band * 0.3, 2.4, 0.5, { inset: 0.05 });
    k.m(C.navy); for (let i = 0; i < 5; i++) b.box(-4.8 + i * 2.4, y + 0.6, -0.28, 1.6, 1.2, 0.1);
    k.teal(0.35); b.box(0, y + 2.6 + band * 0.3, -0.25, 12, 0.08, 0.1);
    // turret
    k.m(C.trim); b.cyl(3.4, 2.6, y, y + 1.2, 1.4, 1.2, 14);
    k.hull(); b.sphere(3.4, y + 1.2, 2.6, 1.15, 14, 6, { hemi: true });
    k.m(C.dark); b.segment([3.4, y + 1.8, 2.6], [3.4, y + 2.1, 5], 0.15, 6).segment([3.0, y + 1.8, 2.6], [3.0, y + 2.1, 5], 0.15, 6);
    k.accent(0.6, ANIM.blink); b.sphere(3.4, y + 2.4, 2.6, 0.12, 6, 3);
    // searchlight
    k.m(C.trim); b.cyl(-4, 2.6, y, y + 2.4, 0.15, 0.12, 6);
    b.set({ color: [0.9, 0.97, 1], emis: 0.8 }); b.sphere(-4, y + 2.5, 2.7, 0.3, 8, 4);
    if (band >= 3) k.tower(-4.8, -4.2, y, 1, 2, 'cone');
    k.greenery([[0, 5]]);
  },
};

/**
 * What every building gains with rank, on top of its own growth: an accent-lit skirt from Lv 5, pennants in its
 * accent colour and brass trim from Lv 10, and from Lv 20 a crowned spire with a beacon on its highest roof.
 */
function prestige(k: Kit, bb: { min: V3; max: V3 }, s: number) {
  const b = k.b, band = k.band, G = 1.22;
  // bounds are in scaled space; parts are placed in the recipe's space
  const top = bb.max[1] / G, half = s / 2 - 1.4;
  if (band >= 2) { k.accent(0.3, ANIM.strip); b.prism(MeshBuilder.rrect(s - 2.6, s - 2.6, 1.2, 3), 0.02, 0.08, { top: false }); }
  if (band >= 3) { k.pennant(-half + 0.2, half - 0.2, 0, 3.4); k.pennant(half - 0.2, half - 0.2, 0, 3.4, Math.PI); }
  if (band >= 4) {
    // the spire stands on the highest part of the roof, near the middle
    const cx = (bb.min[0] + bb.max[0]) / 2 / G, cz = (bb.min[2] + bb.max[2]) / 2 / G;
    k.m(C.brass, { metal: 0.95, rough: 0.2 }); b.cyl(cx, cz, top - 0.2, top + 0.4, 0.55, 0.45, 10);
    b.cyl(cx, cz, top + 0.4, top + 3.2, 0.16, 0.03, 8);
    k.accent(0.9, ANIM.beacon); b.sphere(cx, top + 2.2, cz, 0.24, 8, 4);
    k.m(C.brass, { metal: 0.95, rough: 0.2 }); b.ring(cx, top + 1.2, cz, 0.45, 0.6, 16);
  }
}

/** Model for a building at a level on a lot of `size`. Returns solid and glass geometry. */
export function buildingModel(id: BuildingId, level: number, size: number, accentHex: string, seed: number, building = false): { solid: MeshData; glass: MeshData | null } {
  const b = new MeshBuilder(), g = new MeshBuilder();
  g.aoHeight = 0;
  const band = level <= 0 ? 0 : level < 5 ? 1 : level < 10 ? 2 : level < 20 ? 3 : 4;
  const k = new Kit(b, g, { accent: hex(accentHex), band: Math.max(1, band), seed, size });
  // the kit models with generous margins; scale everything but the plaza up so buildings fill their lots
  const G = id === 'magmacore' ? 1 : 1.22;
  b.push().scale(G); g.push().scale(G);
  if (band === 0 && id !== 'magmacore') k.scaffold(size / G - 4, size / G - 4, building ? 4 : 2.5);
  else { R[id](k, size / G); if (id !== 'magmacore') prestige(k, b.bounds(), size / G); }
  b.pop(); g.pop();
  return { solid: b.build(), glass: g.vertexCount ? g.build() : null };
}

/** An open plot: an empty pad with a hologram "+" marker, or a locked pad with a dim lock ring. */
export function plotMarker(size: number, locked: boolean): MeshData {
  const b = new MeshBuilder(); b.aoHeight = 0;
  const r = size * 0.28;
  b.set({ color: locked ? [0.5, 0.55, 0.62] : [0.35, 0.92, 1], emis: locked ? 0.08 : 0.35, rough: 0.3, anim: locked ? ANIM.none : ANIM.holo });
  b.ring(0, 0.03, 0, r, r + 0.25, 40);
  if (locked) {
    b.set({ color: [0.4, 0.45, 0.52], rough: 0.4, metal: 0.6 }).cbox(0, 0, 0, 1.4, 1.1, 0.5, 0.15);
    b.set({ color: [0.55, 0.6, 0.68], rough: 0.3, metal: 0.8 }).arch(-0.15, 0.15, 1.1, 0, 0.45, 8);
    b.push().rotY(Math.PI / 2).arch(-0.15, 0.15, 1.1, 0, 0.45, 8).pop();
  } else {
    b.set({ color: [0.35, 0.92, 1], emis: 0.45, rough: 0.3, anim: ANIM.holo });
    b.box(0, 0.4, 0, 2.6, 0.5, 0.5).box(0, 0.4, 0, 0.5, 0.5, 2.6);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; b.box(Math.sin(a) * (r + 1.2), 0.02, Math.cos(a) * (r + 1.2), 0.9, 0.05, 0.9); }
  }
  return b.build();
}
