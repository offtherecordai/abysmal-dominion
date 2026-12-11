import { ANIM, MeshBuilder, type Mat, type MeshData } from './mesh';
import { hex, rng, type V3 } from './math';
import { DECK_R, DOME_H, DOME_R, GARDENS, PLAZA_R, PLOT_LOT, RING_R0, RING_R1, STREETS, type Lot } from './layout';

/**
 * The environment of the 3D Dominion: the deck, its streets and lots, lamps and planting, the dome's frame and glass,
 * the seabed outside, the sea life, the citizens and the particles. All static parts are merged into a few meshes so
 * the whole environment costs a handful of draw calls.
 */

export const M = {
  deck: { color: [0.21, 0.28, 0.35], rough: 0.72, metal: 0.2, anim: ANIM.ground } as Mat,
  road: { color: [0.2, 0.23, 0.28], rough: 0.5, metal: 0.4, anim: ANIM.ground } as Mat,
  pad: { color: [0.31, 0.37, 0.44], rough: 0.65, metal: 0.15, anim: ANIM.ground } as Mat,
  plaza: { color: [0.42, 0.44, 0.48], rough: 0.6, metal: 0.1, anim: ANIM.ground } as Mat,
  curb: { color: [0.4, 0.44, 0.5], rough: 0.45, metal: 0.5 } as Mat,
  darkMetal: { color: [0.18, 0.21, 0.26], rough: 0.4, metal: 0.75 } as Mat,
  midMetal: { color: [0.42, 0.47, 0.54], rough: 0.4, metal: 0.7 } as Mat,
  strip: { color: [0.2, 0.85, 1.0], emis: 0.09, rough: 0.3, anim: ANIM.strip } as Mat,
  stripStatic: { color: [0.35, 0.92, 1.0], emis: 0.3, rough: 0.3 } as Mat,
  amber: { color: [1.0, 0.72, 0.38], emis: 0.6, rough: 0.3, anim: ANIM.flicker } as Mat,
  amberDim: { color: [1.0, 0.66, 0.32], emis: 0.28, rough: 0.3 } as Mat,
  moss: { color: [0.16, 0.42, 0.36], rough: 0.95, anim: ANIM.none } as Mat,
  soil: { color: [0.18, 0.16, 0.15], rough: 1 } as Mat,
  sand: { color: [0.36, 0.40, 0.42], rough: 1, anim: ANIM.none } as Mat,
  rock: { color: [0.22, 0.26, 0.30], rough: 0.95 } as Mat,
  water: { color: [0.10, 0.45, 0.55], emis: 0.06, rough: 0.05, metal: 0.6 } as Mat,
};

const CORAL: V3[] = [[0.95, 0.3, 0.62], [0.72, 0.36, 0.95], [1.0, 0.52, 0.36], [0.98, 0.42, 0.78], [0.35, 0.85, 0.82], [0.55, 0.4, 0.98], [0.98, 0.72, 0.35]];

// ---------------------------------------------------------------- plants and props

/** A cluster of coral and kelp in a small radius: branching coral, fan coral, tube sponges and swaying kelp. */
export function plants(b: MeshBuilder, x: number, z: number, r: number, seed: number, o: { y?: number; tall?: number; count?: number; s?: number } = {}) {
  const R = rng(seed), y = o.y ?? 0, n = o.count ?? Math.max(3, Math.round(r * 2.2));
  const S = o.s ?? 1.5;
  b.push().translate(x, y, z).scale(S).translate(-x, -y, -z);
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    const c = CORAL[Math.floor(R() * CORAL.length)], k = R();
    const glow = R() < 0.35 ? 0.12 : 0;
    if (k < 0.3) {
      // branching coral
      b.set({ color: c, rough: 0.8, emis: glow, sway: 0 });
      const h = 0.6 + R() * 0.9 * (o.tall ?? 1);
      for (let j = 0; j < 4; j++) {
        const t = R() * Math.PI * 2, l = 0.25 + R() * 0.35;
        const top: V3 = [px + Math.cos(t) * l, y + h * (0.7 + R() * 0.4), pz + Math.sin(t) * l];
        b.segment([px, y, pz], top, 0.09, 4, 0.05);
        b.sphere(top[0], top[1], top[2], 0.11, 4, 2);
      }
    } else if (k < 0.5) {
      // fan coral
      b.set({ color: c, rough: 0.85, emis: glow * 0.6, sway: 0.25 });
      const h = 0.7 + R() * 0.8, w = 0.5 + R() * 0.4;
      b.push().translate(px, y, pz).rotY(R() * Math.PI).scale(w, h, 0.12).sphere(0, 0.5, 0, 0.6, 6, 3, { hemi: true }).pop();
    } else if (k < 0.7) {
      // tube sponges
      b.set({ color: c, rough: 0.9, emis: glow * 0.5 });
      for (let j = 0; j < 3; j++) {
        const ox = (R() - 0.5) * 0.5, oz = (R() - 0.5) * 0.5, h = 0.35 + R() * 0.7;
        b.cyl(px + ox, pz + oz, y, y + h, 0.12, 0.14, 7, { top: false });
        b.set({ color: [c[0] * 0.4, c[1] * 0.4, c[2] * 0.4], rough: 1 }).disc(px + ox, y + h - 0.05, pz + oz, 0.12, 7).set({ color: c, rough: 0.9, emis: glow * 0.5 });
      }
    } else if (k < 0.88) {
      // kelp ribbon
      b.set({ color: R() < 0.5 ? [0.2, 0.55, 0.35] : [0.32, 0.62, 0.3], rough: 0.8, emis: 0, sway: 1 });
      const h = (1.6 + R() * 2.4) * (o.tall ?? 1);
      const seg = 5; let prev: V3 = [px, y, pz];
      for (let j = 1; j <= seg; j++) {
        const t = j / seg, cur: V3 = [px + Math.sin(t * 3 + a) * 0.25, y + h * t, pz + Math.cos(t * 2.5 + a) * 0.25];
        b.set({ color: R() < 0.5 ? [0.2, 0.55, 0.35] : [0.32, 0.62, 0.3], rough: 0.8, sway: t * 0.9 });
        b.segment(prev, cur, 0.1 * (1 - t * 0.6), 4, 0.1 * (1 - (t + 1 / seg) * 0.6));
        prev = cur;
      }
    } else {
      // glowing anemone puff
      b.set({ color: c, rough: 0.6, emis: 0.18, anim: ANIM.pulse });
      b.sphere(px, y + 0.2, pz, 0.28 + R() * 0.15, 6, 3, { hemi: true, ys: 1.2 });
    }
  }
  b.pop();
  b.set({ color: [1, 1, 1] });
}

/** A sea-tree: a twisted trunk and a crown of soft round canopies (the green trees of the reference). */
export function seaTree(b: MeshBuilder, x: number, z: number, s: number, seed: number, y = 0) {
  const R = rng(seed);
  b.set({ color: [0.32, 0.24, 0.2], rough: 0.9 });
  b.segment([x, y, z], [x + 0.2 * s, y + 2.2 * s, z - 0.1 * s], 0.22 * s, 6, 0.14 * s);
  const greens: V3[] = [[0.2, 0.5, 0.36], [0.26, 0.58, 0.38], [0.16, 0.44, 0.4]];
  for (let i = 0; i < 5; i++) {
    const a = R() * Math.PI * 2, d = R() * 0.7 * s;
    b.set({ color: greens[i % 3], rough: 0.9, sway: 0.15 });
    b.sphere(x + Math.cos(a) * d + 0.2 * s, y + (2.2 + R() * 1.1) * s, z + Math.sin(a) * d, (0.7 + R() * 0.4) * s, 8, 5, { ys: 0.8 });
  }
  b.set({ color: [1, 1, 1], sway: 0 });
}

/** Street lamp: slim pole, a curved arm and a warm glowing head. */
export function lamp(b: MeshBuilder, x: number, z: number, h = 3.6, face = 0) {
  b.set(M.darkMetal).cyl(x, z, 0, 0.25, 0.22, 0.18, 8).cyl(x, z, 0.25, h, 0.08, 0.07, 6);
  const ax = x + Math.sin(face) * 0.5, az = z + Math.cos(face) * 0.5;
  b.segment([x, h, z], [ax, h + 0.15, az], 0.06, 5);
  b.set(M.darkMetal).cyl(ax, az, h - 0.05, h + 0.25, 0.22, 0.12, 8);
  b.set({ color: [1.0, 0.76, 0.42], emis: 0.42, rough: 0.2 }).sphere(ax, h - 0.12, az, 0.17, 8, 4);
}

/** A bench. */
function bench(b: MeshBuilder, x: number, z: number, rot: number) {
  b.push().translate(x, 0, z).rotY(rot);
  b.set(M.midMetal).box(-0.6, 0, 0, 0.1, 0.4, 0.4).box(0.6, 0, 0, 0.1, 0.4, 0.4);
  b.set({ color: [0.5, 0.36, 0.26], rough: 0.8 }).box(0, 0.4, 0, 1.5, 0.08, 0.45).box(0, 0.45, -0.2, 1.5, 0.4, 0.06);
  b.pop();
}

// ---------------------------------------------------------------- the deck

function streetMesh(b: MeshBuilder, x0: number, z0: number, x1: number, z1: number, w: number, lamps: [number, number, number][]) {
  const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), a = Math.atan2(dx, dz);
  b.push().translate(x0, 0, z0).rotY(a);
  b.set(M.road).box(0, 0, L / 2, w, 0.06, L, {});
  // curbs with a teal light strip on each side
  for (const s of [-1, 1]) {
    b.set(M.curb).box(s * (w / 2 + 0.15), 0, L / 2, 0.3, 0.16, L);
    b.set(M.strip).box(s * (w / 2 - 0.1), 0.06, L / 2, 0.07, 0.02, L);
  }
  // amber cat's-eyes down the middle of the wide avenues
  if (w > 5) { b.set(M.amberDim); for (let t = 3; t < L - 2; t += 6) b.box(0, 0.06, t, 0.16, 0.03, 1.4); }
  b.pop();
  if (w > 5) for (let t = 6; t < L - 3; t += 14) {
    const px = x0 + (dx / L) * t, pz = z0 + (dz / L) * t, nx = dz / L, nz = -dx / L;
    lamps.push([px + nx * (w / 2 + 0.7), pz + nz * (w / 2 + 0.7), a - Math.PI / 2], [px - nx * (w / 2 + 0.7), pz - nz * (w / 2 + 0.7), a + Math.PI / 2]);
  }
}

/** A raised lot: rounded slab with a lit edge, a curb and planters in two corners. */
function lotMesh(b: MeshBuilder, props: MeshBuilder, l: Lot, seed: number, lamps: [number, number, number][]) {
  const s = l.size, r = 1.6;
  b.push().translate(l.x, 0, l.z);
  b.set(M.curb).prism(MeshBuilder.rrect(s, s, r, 4), 0, 0.42);
  b.set(M.strip).prism(MeshBuilder.rrect(s - 0.3, s - 0.3, r, 4), 0.42, 0.45);
  b.set(M.curb).prism(MeshBuilder.rrect(s - 0.55, s - 0.55, r - 0.2, 4), 0.42, 0.455);
  b.set(M.pad).prism(MeshBuilder.rrect(s - 0.9, s - 0.9, r - 0.4, 4), 0.46, 0.48);
  b.pop();
  const R = rng(seed);
  for (const [cx, cz] of [[-1, 1], [1, 1]] as const) {
    if (R() < 0.3) continue;
    const px = l.x + cx * (s / 2 - 1.6), pz = l.z + cz * (s / 2 - 1.6);
    props.set(M.midMetal).cyl(px, pz, 0.46, 0.95, 1.0, 1.05, 10);
    props.set(M.soil).disc(px, 0.93, pz, 0.95, 10);
    plants(props, px, pz, 0.8, seed * 7 + cx * 3 + cz, { y: 0.93, count: 4 });
  }
  lamps.push([l.x - s / 2 + 1, l.z + s / 2 - 1, Math.PI * 0.25]);
  if (R() < 0.7) lamps.push([l.x + s / 2 - 1, l.z - s / 2 + 1, -Math.PI * 0.75]);
  // a little life on every lot: crates, barrels and bollards at the entrance
  const cx = l.x + (R() < 0.5 ? -1 : 1) * (s / 2 - 1.3), cz = l.z - s / 2 + 1.6;
  for (let i = 0; i < 2 + Math.floor(R() * 3); i++) {
    props.set({ color: R() < 0.5 ? [0.2, 0.32, 0.58] : [0.55, 0.42, 0.26], rough: 0.7, metal: 0.2 });
    props.box(cx + (R() - 0.5) * 1.6, 0.46 + (i > 2 ? 0.8 : 0), cz + (R() - 0.5) * 1.2, 0.8, 0.8, 0.8);
  }
  for (let i = 0; i < 2; i++) { props.set({ color: [0.6, 0.62, 0.66], rough: 0.4, metal: 0.6 }).cyl(l.x - cx + l.x + (i - 0.5) * 0.9, l.z - s / 2 + 1.4, 0.46, 1.4, 0.3, 0.3, 10); props.set({ color: [0.2, 0.85, 1], emis: 0.3 }).cyl(l.x - cx + l.x + (i - 0.5) * 0.9, l.z - s / 2 + 1.4, 1.0, 1.08, 0.31, 0.31, 10, { top: false }); }
  for (const sx of [-1.6, 1.6]) { props.set(M.darkMetal).cyl(l.x + sx, l.z + s / 2 - 0.4, 0.42, 1.1, 0.13, 0.13, 6); props.set({ color: [1, 0.72, 0.4], emis: 0.6 }).cyl(l.x + sx, l.z + s / 2 - 0.4, 0.95, 1.05, 0.14, 0.14, 6); }
}

function gardenMesh(b: MeshBuilder, props: MeshBuilder, glass: MeshBuilder, g: (typeof GARDENS)[number], seed: number, lamps: [number, number, number][]) {
  const s = g.size, R = rng(seed);
  b.push().translate(g.x, 0, g.z);
  b.set(M.curb).prism(MeshBuilder.rrect(s, s, 2, 4), 0, 0.35);
  if (g.kind === 'square') {
    b.set(M.plaza).prism(MeshBuilder.rrect(s - 0.6, s - 0.6, 1.8, 4), 0.35, 0.4);
    b.pop();
    // fountain
    props.set(M.curb).cyl(g.x, g.z, 0.4, 1.0, 3.2, 3.2, 20).set(M.water).disc(g.x, 0.92, g.z, 2.9, 20);
    props.set(M.midMetal).cyl(g.x, g.z, 0.9, 2.2, 0.35, 0.22, 10).cyl(g.x, g.z, 2.2, 2.35, 1.1, 1.1, 14);
    props.set({ color: [0.4, 0.95, 1.0], emis: 0.3, rough: 0.1, anim: ANIM.pulse }).cyl(g.x, g.z, 2.35, 3.4, 0.12, 0.02, 8);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; bench(props, g.x + Math.cos(a) * 5.4, g.z + Math.sin(a) * 5.4, -a + Math.PI / 2); }
    plants(props, g.x - s / 2 + 2, g.z - s / 2 + 2, 1.4, seed + 1, { y: 0.4 });
    plants(props, g.x + s / 2 - 2, g.z + s / 2 - 2, 1.4, seed + 2, { y: 0.4 });
    lamps.push([g.x - s / 2 + 1.2, g.z + s / 2 - 1.2, 0.8], [g.x + s / 2 - 1.2, g.z - s / 2 + 1.2, -2.3]);
    return;
  }
  b.set(M.moss).prism(MeshBuilder.rrect(s - 0.6, s - 0.6, 1.8, 4), 0.35, 0.55);
  b.pop();
  // a winding path of stepping stones
  props.set(M.plaza);
  for (let t = -s / 2 + 1.5; t < s / 2 - 1; t += 1.6) props.cyl(g.x + Math.sin(t * 0.4) * 2, g.z + t, 0.5, 0.62, 0.55, 0.55, 8);
  if (g.kind === 'greenhouse') {
    props.set(M.midMetal).cyl(g.x, g.z, 0.55, 1.1, 5.2, 5.2, 24);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; props.segment([g.x + Math.sin(a) * 5, 1.1, g.z + Math.cos(a) * 5], [g.x, 5.6, g.z], 0.08, 5); }
    glass.set({ color: [0.6, 0.95, 0.9], rough: 0.12 }).sphere(g.x, 1.1, g.z, 5.1, 20, 8, { hemi: true, ys: 0.88 });
    plants(props, g.x, g.z, 3.6, seed + 4, { y: 1.1, count: 14 });
    seaTree(props, g.x + 1, g.z - 1, 0.8, seed + 5, 1.1);
  } else {
    seaTree(props, g.x - s * 0.22, g.z - s * 0.2, 1.1 + R() * 0.3, seed + 6, 0.55);
    seaTree(props, g.x + s * 0.24, g.z + s * 0.1, 0.9 + R() * 0.3, seed + 7, 0.55);
    plants(props, g.x + s * 0.2, g.z - s * 0.25, 2, seed + 8, { y: 0.55, count: 8 });
    plants(props, g.x - s * 0.25, g.z + s * 0.25, 2, seed + 9, { y: 0.55, count: 8 });
    bench(props, g.x, g.z + s * 0.32, 0);
  }
  lamps.push([g.x + s / 2 - 1.2, g.z + s / 2 - 1.2, -0.8]);
}

export interface DeckOut { deck: MeshData; props: MeshData[]; glass: MeshData; lamps: [number, number, number][] }

/** The deck inside the dome: floor, plaza, ring road, avenues and lanes, lots, gardens, lamps and planting. */
export function buildDeck(): DeckOut {
  const b = new MeshBuilder(), glass = new MeshBuilder();
  // props go into one mesh per quadrant, so the quadrants off screen are culled
  const quads = [new MeshBuilder(), new MeshBuilder(), new MeshBuilder(), new MeshBuilder()];
  const P = (x: number, z: number) => quads[(x >= 0 ? 1 : 0) + (z >= 0 ? 2 : 0)];
  b.aoHeight = 0;
  const lamps: [number, number, number][] = [];
  // floor
  b.set(M.deck).prism(Array.from({ length: 96 }, (_, i) => { const t = i / 96 * Math.PI * 2; return [Math.sin(t) * DECK_R, Math.cos(t) * DECK_R] as [number, number]; }), -0.4, 0);
  // the plaza's own paving inside the ring road, then the ring road
  b.set({ color: [0.46, 0.5, 0.56], rough: 0.55, metal: 0.15, anim: ANIM.plaza }).ring(0, 0.03, 0, 0, RING_R0, 72);
  b.set(M.road).ring(0, 0.05, 0, RING_R0, RING_R1, 72);
  b.set(M.strip).ring(0, 0.07, 0, RING_R1 - 0.35, RING_R1 - 0.15, 72).ring(0, 0.07, 0, RING_R0 + 0.15, RING_R0 + 0.35, 72);
  b.set(M.curb).cyl(0, 0, 0, 0.16, RING_R1 + 0.35, RING_R1 + 0.35, 72, { top: false });
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2 + Math.PI / 16; lamps.push([Math.sin(a) * (RING_R1 + 1), Math.cos(a) * (RING_R1 + 1), a + Math.PI]); }
  // streets
  for (const [x0, z0, x1, z1, w] of STREETS) streetMesh(b, x0, z0, x1, z1, w, lamps);
  // lots for every plot except the plaza
  let seed = 11;
  for (const [id, l] of Object.entries(PLOT_LOT)) if (id !== 'p_magmacore') lotMesh(b, P(l.x, l.z), l, seed++, lamps);
  for (const g of GARDENS) gardenMesh(b, P(g.x, g.z), glass, g, seed++ * 13, lamps);
  // planting round the plaza edge, between the avenues: planters, sea-trees and coral
  for (let q = 0; q < 4; q++) for (const off of [0.22, 0.5, 0.78]) {
    const a = (q + off) * Math.PI / 2, r = RING_R1 + 3.4, x = Math.sin(a) * r, z = Math.cos(a) * r, pb = P(x, z);
    pb.set(M.curb).cyl(x, z, 0, 0.55, 2, 2.1, 16);
    pb.set(M.moss).disc(x, 0.55, z, 1.85, 16);
    if (off === 0.5) seaTree(pb, x, z, 1.15, 700 + q, 0.55);
    plants(pb, x, z, 1.4, 500 + q * 10 + off * 100, { count: 5, y: 0.55 });
  }
  // inner edge of the dome: a planted verge with kelp and coral
  for (let i = 0; i < 64; i++) {
    const a = i / 64 * Math.PI * 2;
    if (Math.abs(Math.sin(a)) < 0.05 || Math.abs(Math.cos(a)) < 0.05) continue;
    const vx = Math.sin(a) * (DECK_R - 3), vz = Math.cos(a) * (DECK_R - 3);
    plants(P(vx, vz), vx, vz, 1.8, 900 + i, { count: 4, tall: 1.4 });
    if (i % 4 === 0) seaTree(P(vx, vz), Math.sin(a) * (DECK_R - 6), Math.cos(a) * (DECK_R - 6), 1 + (i % 3) * 0.2, 990 + i);
  }
  for (const [x, z, f] of lamps) lamp(P(x, z), x, z, 3.6, f);
  return { deck: b.build(), props: quads.map((q) => q.build()), glass: glass.build(), lamps };
}

// ---------------------------------------------------------------- the dome

export interface DomeLook { frame: V3; frameHi: V3; glass: V3; light: V3; tier: number }

/** Point on the dome's glass at azimuth a and elevation t (0 = base, 1 = crown). */
const domePt = (a: number, t: number, inset = 0): V3 => {
  const e = t * Math.PI / 2;
  return [Math.sin(a) * Math.cos(e) * (DOME_R - inset), 4 + Math.sin(e) * (DOME_H - 4) - inset * Math.sin(e), Math.cos(a) * Math.cos(e) * (DOME_R - inset)];
};

/** The dome's frame: the base ring with its windows and gates, the meridian ribs and the latitude rings. */
export function buildDomeFrame(look: DomeLook): MeshData {
  const b = new MeshBuilder();
  const frame: Mat = { color: look.frame, rough: 0.35, metal: 0.8 }, hi: Mat = { color: look.frameHi, rough: 0.3, metal: 0.85 };
  const ribs = 16 + (look.tier >= 3 ? 8 : 0), rings = look.tier >= 4 ? 5 : 4;
  // base ring wall: a thick band round the deck (inner face, flat top, outer face) with a teal strip along its top
  b.set(frame).lathe(0, 0, [[DOME_R + 4.6, -0.4], [DOME_R + 4.6, 5.2], [DOME_R + 2.4, 6.2], [DECK_R + 0.6, 6.2], [DECK_R + 0.6, 4.6], [DECK_R + 0.6, 0]], 128, { flat: true });
  b.set(hi).cyl(0, 0, 5.2, 5.6, DOME_R + 4.7, DOME_R + 4.7, 128, { top: false });
  b.set({ color: look.light, emis: 0.35, rough: 0.3, anim: ANIM.strip }).cyl(0, 0, 4.2, 4.5, DECK_R + 0.5, DECK_R + 0.5, 128, { top: false });
  // windows on the outside of the ring and amber light panels on the inside
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * Math.PI * 2;
    b.push().rotY(a);
    b.set({ color: [1, 0.7, 0.35], emis: 0.45, rough: 0.3, anim: ANIM.flicker }).box(0, 1.4, DOME_R + 4.65, 2.4, 1.4, 0.1);
    if (i % 2 === 0) b.set({ color: [1, 0.74, 0.4], emis: 0.3, rough: 0.3 }).box(0, 1.6, DECK_R + 0.55, 1.6, 0.8, 0.1);
    b.pop();
  }
  // four gates where the avenues meet the ring
  for (let q = 0; q < 4; q++) {
    b.push().rotY(q * Math.PI / 2);
    b.set(hi).box(-5, 0, DECK_R + 1.5, 1.6, 9, 4).box(5, 0, DECK_R + 1.5, 1.6, 9, 4).box(0, 7.5, DECK_R + 1.5, 11.6, 1.8, 4);
    b.set({ color: look.light, emis: 0.4, anim: ANIM.strip }).box(0, 7.2, DECK_R - 0.55, 8.4, 0.25, 0.1);
    b.set({ color: [0.25, 0.5, 0.7], emis: 0.12, rough: 0.2, metal: 0.5 }).box(0, 0, DECK_R + 2.2, 8.4, 7.4, 0.3);
    b.pop();
  }
  // meridian ribs
  const seg = 20;
  for (let i = 0; i < ribs; i++) {
    const a = i / ribs * Math.PI * 2 + Math.PI / ribs;
    const path: V3[] = []; for (let k = 0; k <= seg; k++) path.push(domePt(a, k / seg * 0.985));
    b.set(i % 2 ? frame : hi).tube(path, i % 2 ? 0.55 : 0.75, 6);
  }
  // latitude rings
  for (let k = 1; k <= rings; k++) {
    const t = k / (rings + 1) * 0.95, path: V3[] = [];
    for (let i = 0; i <= 96; i++) path.push(domePt(i / 96 * Math.PI * 2, t));
    b.set(hi).tube(path, 0.45, 6);
  }
  // crown: a hub with a light, and spires from tier 5
  b.set(hi).sphere(0, DOME_H - 0.5, 0, 4, 16, 8, { hemi: true });
  b.set({ color: look.light, emis: 0.7, anim: ANIM.pulse }).ring(0, DOME_H + 0.1, 0, 2.4, 3.2, 24);
  if (look.tier >= 5) for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, p = domePt(a, 0.55); b.set(hi).cyl(p[0], p[2], p[1], p[1] + 16, 1.2, 0.1, 8); }
  return b.build();
}

/** The glass shell, tinted by the tier or skin. */
export function buildDomeGlass(look: DomeLook): MeshData {
  const b = new MeshBuilder(); b.aoHeight = 0;
  b.set({ color: look.glass, rough: 0.35 });
  const rows = 14, seg = 64, base = b.vertexCount;
  for (let k = 0; k <= rows; k++) for (let i = 0; i <= seg; i++) {
    const a = i / seg * Math.PI * 2, t = k / rows, p = domePt(a, t);
    const n: V3 = [p[0] / DOME_R, (p[1] - 4) / (DOME_H - 4), p[2] / DOME_R];
    b.v(p, n);
  }
  for (let k = 0; k < rows; k++) for (let i = 0; i < seg; i++) {
    const r0 = base + k * (seg + 1), r1 = base + (k + 1) * (seg + 1);
    b.tri(r0 + i, r1 + i + 1, r0 + i + 1).tri(r0 + i, r1 + i, r1 + i + 1);
  }
  return b.build();
}

// ---------------------------------------------------------------- outside

/** The seabed round the dome: sand, rock outcrops, coral reefs and kelp, fading into the deep. */
export function buildSeabed(): MeshData {
  const b = new MeshBuilder(); b.aoHeight = 1.5;
  const R = rng(77);
  // a ring of sand that dips away from the dome
  const rings: number[] = [DOME_R + 4, 140, 170, 210, 270, 360, 480];
  const seg = 72, base = b.vertexCount;
  for (let k = 0; k < rings.length; k++) for (let i = 0; i <= seg; i++) {
    const a = i / seg * Math.PI * 2, r = rings[k];
    const y = -0.3 - (k ? Math.pow(k / rings.length, 1.6) * 30 : 0) + (k ? (R() - 0.5) * 3 * k : 0);
    const c = (0.85 + R() * 0.25) * (k ? 0.75 : 1);
    b.set({ color: [M.sand.color[0] * c, M.sand.color[1] * c, M.sand.color[2] * c], rough: 1, anim: ANIM.ground });
    b.v([Math.sin(a) * r, y, Math.cos(a) * r], [0, 1, 0]);
  }
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < seg; i++) {
    const r0 = base + k * (seg + 1), r1 = base + (k + 1) * (seg + 1);
    b.tri(r0 + i, r1 + i + 1, r0 + i + 1).tri(r0 + i, r1 + i, r1 + i + 1);
  }
  // rock outcrops
  for (let i = 0; i < 46; i++) {
    const a = R() * Math.PI * 2, r = DOME_R + 12 + R() * 120, x = Math.sin(a) * r, z = Math.cos(a) * r;
    const s = 3 + R() * 10 * (r > 170 ? 1.8 : 1);
    b.set({ color: [0.14 + R() * 0.05, 0.18 + R() * 0.04, 0.22 + R() * 0.04], rough: 0.95 });
    b.push().translate(x, -1 - (r - DOME_R) * 0.08, z).rotY(R() * 6).scale(s, s * (0.6 + R() * 0.9), s * (0.7 + R() * 0.5));
    b.lathe(0, 0, [[1, 0], [1.08, 0.25], [0.95, 0.6], [0.7, 0.9], [0.35, 1.08], [0, 1.15]], 11, { flat: true });
    b.pop();
    if (r < 170) plants(b, x, z, s * 0.9, 300 + i, { y: -1 - (r - DOME_R) * 0.08 + s * 0.6, count: 4, tall: 1.6 });
  }
  // dense reefs hugging the dome's base
  for (let i = 0; i < 72; i++) {
    const a = i / 72 * Math.PI * 2 + R() * 0.05, r = DOME_R + 7 + R() * 9;
    plants(b, Math.sin(a) * r, Math.cos(a) * r, 3.2, 600 + i, { y: -0.4, count: 5, tall: 2.4 });
  }
  return b.build();
}

// ---------------------------------------------------------------- sea life

/** A fish facing +x, about one unit long: body of revolution, tail fin, dorsal fin, eye spots. */
export function fishMesh(kind: 'fish' | 'shark' | 'whale' | 'manta' | 'turtle'): MeshData {
  const b = new MeshBuilder(); b.aoHeight = 0;
  if (kind === 'manta') {
    b.set({ color: [0.32, 0.38, 0.46], rough: 0.7 });
    b.push().scale(0.6, 0.12, 1.2).sphere(0, 0, 0, 0.8, 10, 6).pop();
    b.quad([0.2, 0, 0], [-0.5, 0, 1.4], [-0.5, 0.02, 1.4], [0.2, 0.02, 0]);
    b.quad([0.2, 0.02, 0], [-0.5, 0.02, -1.4], [-0.5, 0, -1.4], [0.2, 0, 0]);
    b.segment([-0.4, 0, 0], [-2, 0, 0], 0.04, 4, 0.01);
    return b.build();
  }
  if (kind === 'turtle') {
    b.set({ color: [0.35, 0.45, 0.3], rough: 0.8 }).push().scale(1, 0.45, 0.85).sphere(0, 0, 0, 0.6, 10, 6).pop();
    b.set({ color: [0.45, 0.55, 0.4] }).sphere(0.7, 0, 0, 0.2, 8, 5);
    for (const s of [-1, 1]) { b.quad([0.3, 0, 0.4 * s], [0, 0, 1.1 * s], [-0.1, 0, 1 * s], [0.1, 0, 0.45 * s]); }
    return b.build();
  }
  const col: V3 = kind === 'whale' ? [0.28, 0.34, 0.42] : kind === 'shark' ? [0.42, 0.48, 0.55] : [1, 1, 1];
  b.set({ color: col, rough: 0.5, metal: kind === 'fish' ? 0.4 : 0 });
  const prof: [number, number][] = kind === 'whale'
    ? [[0, -1], [0.18, -0.85], [0.24, -0.4], [0.22, 0.1], [0.16, 0.55], [0.08, 0.85], [0, 1]]
    : kind === 'shark' ? [[0, -1], [0.1, -0.8], [0.16, -0.3], [0.14, 0.2], [0.08, 0.6], [0, 1]]
      : [[0, -0.5], [0.12, -0.35], [0.2, -0.05], [0.16, 0.25], [0.05, 0.45], [0, 0.55]];
  // lathe round y, then lay it along x (head toward +x)
  b.push().rotZ(-Math.PI / 2).scale(1, 1, kind === 'fish' ? 0.55 : 0.8).lathe(0, 0, prof, 10).pop();
  const tail = kind === 'whale' ? -1 : kind === 'shark' ? -1 : -0.5, tw = kind === 'whale' ? 0.45 : 0.3;
  if (kind === 'whale') { b.quad([tail, 0, 0], [tail - 0.3, 0, tw], [tail - 0.25, 0.02, tw], [tail, 0.02, 0]); b.quad([tail, 0.02, 0], [tail - 0.25, 0.02, -tw], [tail - 0.3, 0, -tw], [tail, 0, 0]); }
  else { b.quad([tail, 0, 0], [tail - 0.3, tw, 0], [tail - 0.2, 0, 0.01], [tail - 0.3, -tw, 0]); }
  if (kind !== 'whale') b.quad([0.05, 0.12, 0], [-0.25, 0.12, 0], [-0.3, kind === 'shark' ? 0.45 : 0.28, 0], [0.0, 0.14, 0]);
  if (kind === 'fish') b.set({ color: [0.2, 0.9, 1], emis: 0.25 }).box(0.1, -0.02, 0, 0.5, 0.04, 0.22);
  return b.build();
}

/** Instance data for the swimmers: schools of small fish, sharks, mantas, turtles and the occasional whale. */
export function swimmers(): { fish: Float32Array; shark: Float32Array; whale: Float32Array; manta: Float32Array; turtle: Float32Array } {
  const R = rng(5);
  const pack = (n: number, f: (i: number) => number[]) => { const a = new Float32Array(n * 12); for (let i = 0; i < n; i++) a.set(f(i), i * 12); return a; };
  const schools = 9, per = 18;
  const fishCols: V3[] = [[0.75, 0.85, 0.95], [1, 0.78, 0.35], [0.6, 0.75, 1], [1, 0.55, 0.75], [0.55, 1, 0.85]];
  const fish = pack(schools * per, (i) => {
    const s = Math.floor(i / per), sr = rng(100 + s), rad = 135 + sr() * 90, hgt = 12 + sr() * 60, sp = (0.03 + sr() * 0.04) * (sr() < 0.5 ? -1 : 1), ph = sr() * 6.28;
    const c = fishCols[s % fishCols.length];
    return [rad + (R() - 0.5) * 8, hgt + (R() - 0.5) * 6, sp, ph + (R() - 0.5) * 0.12, c[0], c[1], c[2], 1.2 + R() * 0.8, (R() - 0.5) * 4, (R() - 0.5) * 4, 2, R() < 0.3 ? 1 : 0];
  });
  const shark = pack(4, (i) => [150 + i * 22, 20 + R() * 30, (0.025 + R() * 0.01) * (i % 2 ? -1 : 1), R() * 6.28, 1, 1, 1, 5 + R() * 2, 0, 0, 4, 0]);
  const whale = pack(2, (i) => [230 + i * 40, 55 + i * 15, 0.012 * (i ? -1 : 1), i * 3, 1, 1, 1, 26 + i * 6, 0, 0, 6, 0]);
  const manta = pack(3, (i) => [160 + i * 25, 30 + i * 12, (0.02 + i * 0.004) * (i % 2 ? 1 : -1), i * 2.1, 1, 1, 1, 6 + i, 0, 0, 5, 0]);
  const turtle = pack(3, (i) => [140 + i * 18, 10 + i * 9, 0.018 * (i % 2 ? -1 : 1), i * 1.7 + 1, 1, 1, 1, 3, 0, 0, 2, 0]);
  return { fish, shark, whale, manta, turtle };
}

// ---------------------------------------------------------------- citizens

/** A crew member in a pressure suit, about 1.8 units tall. Uniform parts are mid grey (tinted per instance). */
export function citizenMesh(): MeshData {
  const b = new MeshBuilder(); b.aoHeight = 0;
  const uni: Mat = { color: [0.5, 0.5, 0.5], rough: 0.6 };
  // legs (sway marks left/right)
  b.set({ ...uni, sway: 1 }).box(0, 0, -0.12, 0.18, 0.85, 0.18);
  b.set({ ...uni, sway: 0.5 }).box(0, 0, 0.12, 0.18, 0.85, 0.18);
  b.set({ color: [0.15, 0.16, 0.2], rough: 0.5 }).box(0.03, 0, -0.12, 0.26, 0.1, 0.2).box(0.03, 0, 0.12, 0.26, 0.1, 0.2);
  b.set(uni).cbox(0, 0.8, 0, 0.34, 0.65, 0.5, 0.08);
  b.set({ color: [0.25, 0.85, 1], emis: 0.3 }).box(0.17, 1.15, 0, 0.02, 0.06, 0.3);
  b.set(uni).segment([0, 1.35, -0.29], [0.04, 0.85, -0.32], 0.07, 5).segment([0, 1.35, 0.29], [0.04, 0.85, 0.32], 0.07, 5);
  b.set({ color: [0.85, 0.66, 0.52], rough: 0.7 }).sphere(0, 1.62, 0, 0.17, 8, 5);
  b.set({ color: [0.75, 0.85, 0.9], rough: 0.15, metal: 0.3 }).sphere(0, 1.62, 0, 0.22, 10, 6, { hemi: true, ys: 1.1 });
  return b.build();
}

/** Each walker paces a stretch of street: [ax, az, bx, bz] [speed, phase, uniform, size] [ground y, -, -, -]. */
export function walkerInstances(n: number): Float32Array {
  const R = rng(19), a = new Float32Array(n * 12);
  const streets = STREETS.filter((s) => s[4] >= 2.5);
  for (let i = 0; i < n; i++) {
    let x0: number, z0: number, x1: number, z1: number;
    if (i % 5 === 0) {
      // a stroll round the plaza
      const t0 = R() * Math.PI * 2, t1 = t0 + 0.4 + R() * 0.6, r = (RING_R0 + RING_R1) / 2 + (R() - 0.5) * 3;
      x0 = Math.sin(t0) * r; z0 = Math.cos(t0) * r; x1 = Math.sin(t1) * r; z1 = Math.cos(t1) * r;
    } else {
      const s = streets[Math.floor(R() * streets.length)], side = (R() < 0.5 ? -1 : 1) * (s[4] / 2 - 0.7);
      const L = Math.hypot(s[2] - s[0], s[3] - s[1]), nx = (s[3] - s[1]) / L, nz = -(s[2] - s[0]) / L;
      const u0 = R() * 0.7, u1 = Math.min(1, u0 + 0.15 + R() * 0.3);
      x0 = s[0] + (s[2] - s[0]) * u0 + nx * side; z0 = s[1] + (s[3] - s[1]) * u0 + nz * side;
      x1 = s[0] + (s[2] - s[0]) * u1 + nx * side; z1 = s[1] + (s[3] - s[1]) * u1 + nz * side;
    }
    a.set([x0, z0, x1, z1, 1.1 + R() * 0.5, R() * 10, Math.floor(R() * 4), 0.95 + R() * 0.15, 0.06, 0, 0, 0], i * 12);
  }
  return a;
}

// ---------------------------------------------------------------- particles

/** Marine snow outside the glass and glowing motes rising from the crystal. 12 floats each (see PART_VS). */
export function particleData(): Float32Array {
  const R = rng(3), out: number[] = [];
  for (let i = 0; i < 700; i++) {
    const a = R() * Math.PI * 2, r = DOME_R + 8 + R() * 200;
    out.push(Math.sin(a) * r, 130, Math.cos(a) * r, R(), 0.35, 0.55, 0.65, 0.18 + R() * 0.25, 0, 130, 0.4 + R() * 0.8, 0);
  }
  for (let i = 0; i < 90; i++) {
    out.push((R() - 0.5) * 6, 14, (R() - 0.5) * 6, R(), 0.25 + R() * 0.2, 0.7, 1.0, 0.18 + R() * 0.2, 1, 18 + R() * 10, 2 + R() * 2.5, 0);
  }
  for (let i = 0; i < 220; i++) {
    const a = R() * Math.PI * 2, r = Math.sqrt(R()) * (DECK_R - 6);
    out.push(Math.sin(a) * r, 40, Math.cos(a) * r, R(), 0.2, 0.4, 0.5, 0.1 + R() * 0.12, 0, 40, 0.25 + R() * 0.4, 0);
  }
  return new Float32Array(out);
}

// ---------------------------------------------------------------- light map

export interface Light { x: number; z: number; r: number; c: V3; i: number }
export interface Occluder { x: number; z: number; r: number; k: number }

/** Bake the deck's light and contact shading into an RGBA8 map: rgb light (÷4), a occlusion. */
export function bakeLightMap(n: number, x0: number, size: number, lights: Light[], occ: Occluder[]): Uint8Array {
  const L = new Float32Array(n * n * 3), A = new Float32Array(n * n).fill(1), px = size / n;
  for (const l of lights) {
    const cx = (l.x - x0) / px, cz = (l.z - x0) / px, rr = l.r / px, ext = Math.ceil(rr * 2.2);
    for (let j = Math.max(0, Math.floor(cz - ext)); j < Math.min(n, cz + ext); j++) for (let i = Math.max(0, Math.floor(cx - ext)); i < Math.min(n, cx + ext); i++) {
      const d2 = ((i - cx) ** 2 + (j - cz) ** 2) / (rr * rr), f = l.i * Math.exp(-d2 * 1.6);
      if (f < 0.002) continue;
      const k = (j * n + i) * 3; L[k] += l.c[0] * f; L[k + 1] += l.c[1] * f; L[k + 2] += l.c[2] * f;
    }
  }
  for (const o of occ) {
    const cx = (o.x - x0) / px, cz = (o.z - x0) / px, rr = o.r / px, ext = Math.ceil(rr * 1.8);
    for (let j = Math.max(0, Math.floor(cz - ext)); j < Math.min(n, cz + ext); j++) for (let i = Math.max(0, Math.floor(cx - ext)); i < Math.min(n, cx + ext); i++) {
      const d = Math.sqrt((i - cx) ** 2 + (j - cz) ** 2) / rr;
      A[j * n + i] *= 1 - o.k * Math.exp(-(Math.max(0, d - 0.75) ** 2) * 6);
    }
  }
  const out = new Uint8Array(n * n * 4);
  for (let p = 0; p < n * n; p++) {
    for (let k = 0; k < 3; k++) out[p * 4 + k] = Math.min(255, Math.round(Math.sqrt(L[p * 3 + k] / 4) * 255));
    out[p * 4 + 3] = Math.round(Math.max(0, Math.min(1, A[p])) * 255);
  }
  return out;
}

export const lampLights = (lamps: [number, number, number][]): Light[] => lamps.map(([x, z, f]) => ({ x: x + Math.sin(f) * 0.5, z: z + Math.cos(f) * 0.5, r: 4.6, c: [1, 0.55, 0.22], i: 1.5 }));
export const stripLights = (): Light[] => {
  const out: Light[] = [];
  for (const [x0, z0, x1, z1, w] of STREETS) {
    const L = Math.hypot(x1 - x0, z1 - z0), nx = (z1 - z0) / L, nz = -(x1 - x0) / L;
    for (let t = 0; t < L; t += 2) for (const s of [-1, 1]) out.push({ x: x0 + (x1 - x0) * t / L + nx * s * w / 2, z: z0 + (z1 - z0) * t / L + nz * s * w / 2, r: 1.3, c: [0.2, 0.75, 1], i: 0.05 });
  }
  for (let i = 0; i < 90; i++) { const a = i / 90 * Math.PI * 2; for (const r of [RING_R0, RING_R1]) out.push({ x: Math.sin(a) * r, z: Math.cos(a) * r, r: 1.4, c: [0.2, 0.75, 1], i: 0.06 }); }
  for (let i = 0; i < 128; i++) { const a = i / 128 * Math.PI * 2; out.push({ x: Math.sin(a) * (DECK_R - 1), z: Math.cos(a) * (DECK_R - 1), r: 3, c: [0.25, 0.8, 1], i: 0.25 }); }
  return out;
};
export const lightColor = (c: string): V3 => hex(c);
export const PLAZA = PLAZA_R;
