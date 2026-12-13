/**
 * The Hadal War battlefield: a separate seabed where two Covenants fight for 40 minutes. Two Home Trenches, three
 * Control Points, two Power Stations, two junctions, and two Supply Tunnels (fast flank routes). Coordinates are in a
 * 0–100 box for drawing; `secs` is how long a squadron takes to sail an edge.
 */
export type HadalSide = 'a' | 'b';
export type HadalKind = 'base' | 'point' | 'station' | 'junction';
export interface HadalNode { id: string; name: string; kind: HadalKind; x: number; y: number; side?: HadalSide }
export interface HadalEdge { a: string; b: string; secs: number; tunnel?: boolean }

export const HADAL_NODES: readonly HadalNode[] = [
  { id: 'baseA', name: 'West Home Trench', kind: 'base', x: 8, y: 50, side: 'a' },
  { id: 'baseB', name: 'East Home Trench', kind: 'base', x: 92, y: 50, side: 'b' },
  { id: 'north', name: 'Northern Spire', kind: 'point', x: 50, y: 14 },
  { id: 'core', name: 'Hadal Core', kind: 'point', x: 50, y: 50 },
  { id: 'south', name: 'Southern Rift', kind: 'point', x: 50, y: 86 },
  { id: 'ventW', name: 'West Power Station', kind: 'station', x: 28, y: 72 },
  { id: 'ventE', name: 'East Power Station', kind: 'station', x: 72, y: 28 },
  { id: 'nw', name: 'Kelp Junction', kind: 'junction', x: 28, y: 28 },
  { id: 'se', name: 'Brine Junction', kind: 'junction', x: 72, y: 72 },
];
export const HADAL_EDGES: readonly HadalEdge[] = [
  { a: 'baseA', b: 'nw', secs: 10 }, { a: 'baseA', b: 'ventW', secs: 10 }, { a: 'baseA', b: 'core', secs: 18 },
  { a: 'baseB', b: 'ventE', secs: 10 }, { a: 'baseB', b: 'se', secs: 10 }, { a: 'baseB', b: 'core', secs: 18 },
  { a: 'nw', b: 'north', secs: 10 }, { a: 'nw', b: 'core', secs: 10 }, { a: 'ventW', b: 'core', secs: 10 }, { a: 'ventW', b: 'south', secs: 10 },
  { a: 'ventE', b: 'north', secs: 10 }, { a: 'ventE', b: 'core', secs: 10 }, { a: 'se', b: 'core', secs: 10 }, { a: 'se', b: 'south', secs: 10 },
  { a: 'baseA', b: 'north', secs: 16, tunnel: true }, { a: 'baseB', b: 'south', secs: 16, tunnel: true },
];
export const HADAL_NODE: Record<string, HadalNode> = Object.fromEntries(HADAL_NODES.map((n) => [n.id, n]));

export const HADAL = {
  /** Match length (ms) and the score that ends it early. */
  lengthMs: 40 * 60_000, winScore: 5000,
  /** Score per second for each Control Point and Power Station held, and per enemy squadron sunk. */
  pointScore: 1, stationScore: 0.5, killScore: 5,
  /** Capture: progress per second for one squadron alone on a node (more squadrons capture faster, as √n). */
  capRate: 10,
  /** Each Power Station held: +20% damage for the whole side. Supply Tunnels are 40% faster for a side holding one. */
  stationDmg: 0.2, tunnelFast: 0.6,
  /** A sunk squadron returns to its Home Trench this long later; Home Trenches repair 5% hull a second. */
  respawnMs: 20_000, baseRepair: 0.05,
  /** Fleet power becomes squadron strength as √power, so numbers still matter but no single fleet decides a war. */
  hpPerStrength: 20, dpsPerStrength: 0.6, minPower: 1000,
  /** Registration expires if no other Covenant registers within this long. */
  queueMs: 2 * 3_600_000,
  /** War Night: every Wednesday 18:00–24:00 UTC most Covenants register together; a war started then pays ×1.5. */
  nightDay: 3, nightFrom: 18, nightTo: 24, nightBonus: 1.5,
} as const;
