import type { District } from '../../data/buildings';

/**
 * Where everything stands in the 3D Dominion, in world units (about a metre each; x east, z south, y up).
 *
 * The Magma Core crystal stands on its stepped foundation in the middle of a round plaza. Two avenues cross the dome
 * through the plaza and split the deck into four districts, one per quadrant:
 *
 *   Command, Research & Intel   north-west      Central Core & Crew     north-east
 *   Resource & Vault Wing       south-west      Naval & Military Wing   south-east
 *
 * Each building has a lot of its own (a raised, lit pad on a 22-unit grid; the resource plots use a tighter 18-unit
 * grid), with streets between the lots. Lots no plot uses become gardens, so the districts read as lived-in places.
 */
export const DOME_R = 118;          // glass radius at its base
export const DOME_H = 74;           // height at the crown
export const DECK_R = 112;          // the deck inside the base ring
export const PLAZA_R = 17;          // round plaza with the crystal
export const RING_R0 = 17, RING_R1 = 23; // ring road round the plaza
export const AVENUE_W = 7;

export interface Lot { x: number; z: number; size: number }

/** Each plot's lot: centre and side length. Lots sit on a 20-unit grid (the resource plots on a 16-unit grid). */
export const PLOT_LOT: Record<string, Lot> = {
  // Central Core & Crew, north-east
  p_exchanger: { x: 40, z: -20, size: 17 }, p_messhall: { x: 20, z: -40, size: 17 }, p_sickbay: { x: 60, z: -20, size: 17 },
  p_quarters: { x: 40, z: -40, size: 17 }, p_mirror: { x: 20, z: -60, size: 17 },
  // Command, Research & Intel, north-west
  p_hall: { x: -40, z: -20, size: 17 }, p_archive: { x: -20, z: -40, size: 17 }, p_beacon: { x: -60, z: -20, size: 17 },
  p_subdock: { x: -40, z: -40, size: 17 }, p_temple: { x: -20, z: -60, size: 17 },
  // Naval & Military Wing, south-east
  p_barracks: { x: 40, z: 40, size: 17 }, p_diverbay: { x: 20, z: 40, size: 17 }, p_spearbay: { x: 40, z: 20, size: 17 },
  p_hullbay: { x: 60, z: 20, size: 17 }, p_dome: { x: 20, z: 60, size: 17 }, p_goliathbay: { x: 60, z: 40, size: 17 }, p_bulkhead: { x: 40, z: 60, size: 17 },
  // Resource & Vault Wing, south-west
  o1: { x: -34, z: 18, size: 13.5 }, o2: { x: -18, z: 34, size: 13.5 }, o3: { x: -50, z: 18, size: 13.5 }, o4: { x: -18, z: 50, size: 13.5 },
  p_vault: { x: -34, z: 34, size: 13.5 }, o5: { x: -50, z: 34, size: 13.5 }, o6: { x: -34, z: 50, size: 13.5 },
  o7: { x: -66, z: 18, size: 13.5 }, o8: { x: -18, z: 66, size: 13.5 }, o9: { x: -50, z: 50, size: 13.5 }, o10: { x: -66, z: 34, size: 13.5 },
  // The plaza
  p_magmacore: { x: 0, z: 0, size: 32 },
};

/** Lots with no plot: gardens, fountains, greenhouses and small squares round the edge of each district. */
export const GARDENS: (Lot & { kind: 'garden' | 'square' | 'greenhouse' })[] = [
  { x: 60, z: -40, size: 17, kind: 'garden' }, { x: 40, z: -60, size: 17, kind: 'square' }, { x: 80, z: -20, size: 17, kind: 'garden' }, { x: 20, z: -80, size: 17, kind: 'greenhouse' },
  { x: 60, z: -60, size: 17, kind: 'greenhouse' }, { x: 80, z: -40, size: 15, kind: 'garden' }, { x: 40, z: -80, size: 15, kind: 'garden' },
  { x: -60, z: -40, size: 17, kind: 'square' }, { x: -40, z: -60, size: 17, kind: 'garden' }, { x: -80, z: -20, size: 17, kind: 'greenhouse' }, { x: -20, z: -80, size: 17, kind: 'garden' },
  { x: -60, z: -60, size: 17, kind: 'garden' }, { x: -80, z: -40, size: 15, kind: 'garden' }, { x: -40, z: -80, size: 15, kind: 'square' },
  { x: 80, z: 20, size: 17, kind: 'garden' }, { x: 20, z: 80, size: 17, kind: 'square' }, { x: 60, z: 60, size: 17, kind: 'greenhouse' },
  { x: 80, z: 40, size: 15, kind: 'garden' }, { x: 40, z: 80, size: 15, kind: 'garden' },
  { x: -34, z: 66, size: 13.5, kind: 'garden' }, { x: -66, z: 50, size: 13.5, kind: 'greenhouse' }, { x: -50, z: 66, size: 13.5, kind: 'garden' },
  { x: -82, z: 18, size: 13.5, kind: 'garden' }, { x: -18, z: 82, size: 13.5, kind: 'garden' },
];

/** District each quadrant belongs to, and its light colour on the floor. */
export const DISTRICT_LIGHT: Record<District, [number, number, number]> = {
  core: [0.35, 0.85, 1.0], command: [0.75, 0.55, 1.0], resource: [1.0, 0.75, 0.35], naval: [0.35, 0.7, 1.0],
};

/** Streets as segments [x0, z0, x1, z1, width]: avenues, the plaza ring is separate, and lanes between lots. */
export const STREETS: [number, number, number, number, number][] = (() => {
  const out: [number, number, number, number, number][] = [];
  const R = DECK_R - 6;
  // the two avenues, from the ring road to the base ring
  out.push([0, -RING_R1, 0, -R, AVENUE_W], [0, RING_R1, 0, R, AVENUE_W], [-RING_R1, 0, -R, 0, AVENUE_W], [RING_R1, 0, R, 0, AVENUE_W]);
  // lanes between the 20-grid lots in the three districts that use it
  for (const [sx, sz] of [[1, -1], [-1, -1], [1, 1]] as const) {
    for (const k of [30, 50, 70]) {
      const lim = Math.sqrt(Math.max(0, (R - 6) ** 2 - k * k));
      out.push([sx * k, sz * 8, sx * k, sz * Math.min(lim, 92), 3]);
      out.push([sx * 8, sz * k, sx * Math.min(lim, 92), sz * k, 3]);
    }
  }
  // the resource wing's tighter lanes
  for (const k of [26, 42, 58, 74]) {
    const lim = Math.sqrt(Math.max(0, (R - 6) ** 2 - k * k));
    out.push([-k, 8, -k, Math.min(lim, 90), 2.5]);
    out.push([-8, k, -Math.min(lim, 90), k, 2.5]);
  }
  return out;
})();
