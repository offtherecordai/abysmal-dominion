/**
 * Where things sit on the open-ocean Trench Map, in world units. Shared by the map UI and the game core
 * (monster placement runs in the core so the game server agrees on it).
 */
import type { ResourceNode } from './fresh';
import type { IntelContact } from './intel';
import { tileById, type Tile, type WorldState } from './world';

/**
 * How much larger the Trench Map is than it was (300 × 300 until Dec 2026, 600 × 600 now). The whole layout grew
 * about the Citadel: cells, rings, reaches and ranges are all MAP_SCALE times wider, while the pictures kept their
 * size, so there is far more open water between things. Sailing time is measured in cells, so no trip got longer.
 */
export const MAP_SCALE = 2;
/** The grid before it grew: saves and the server's dome list from then are scaled up on load. */
export const OLD_GRID = 300;
/** World units between neighbouring map cells (cells only place things; they are never drawn). */
export const CELL = 290 * MAP_SCALE;
export const PAD = 195 * MAP_SCALE;
/** The Trench World Map is a 600 × 600 coordinate grid; one coordinate is 10 world units. */
export const GRID = OLD_GRID * MAP_SCALE;
export const UNIT = 10;
export const worldSize = (w: WorldState) => w.size * CELL + PAD * 2;
/** The Sunken Citadel sits dead centre, at (300, 300). */
export const CENTER = (GRID * UNIT) / 2;
export const CITADEL_COORD = { X: GRID / 2, Y: GRID / 2 } as const;

// ---- Concentric depth rings (world units from the Citadel) ----
/** The Citadel's own plate: no dome may teleport inside this ring. */
export const R_CITADEL_CORE = 290 * MAP_SCALE;
/** The Dead Zone: wide, flat, barren seabed round the Citadel where domes teleport in to stage sieges. */
export const R_DEAD = 540 * MAP_SCALE;
/** Abysmal Core Zone out to here, then the Mid-Trench Zone, then the Outer Shelf to the map's edge. */
export const R_CORE = 950 * MAP_SCALE;
export const R_MID = 1200 * MAP_SCALE;
export type Zone = 'core' | 'mid' | 'outer';
export const ZONE_NAME: Record<Zone, string> = { core: 'Abysmal Core', mid: 'Mid-Trench', outer: 'Outer Shelf' };
export const ZONE_BLURB: Record<Zone, string> = {
  core: 'High-yield thermal vents, top-tier bosses and the Dead Zone round The Sunken Citadel.',
  mid: 'Mid-level resources, elite monster packs and Covenant territory.',
  outer: 'Lower-level monsters, starter Strata Pockets and new-commander territory.',
};
export const centerDist = (x: number, y: number) => Math.hypot(x - CENTER, y - CENTER);
export const zoneAt = (x: number, y: number): Zone => { const r = centerDist(x, y); return r < R_CORE ? 'core' : r < R_MID ? 'mid' : 'outer'; };
export const inDeadZone = (x: number, y: number) => centerDist(x, y) < R_DEAD;
/** World units -> map coordinates (0-599), and the centre of a coordinate back in world units. */
export const toCoord = (x: number, y: number) => ({ X: Math.max(0, Math.min(GRID - 1, Math.floor(x / UNIT))), Y: Math.max(0, Math.min(GRID - 1, Math.floor(y / UNIT))) });
export const fromCoord = (X: number, Y: number) => ({ x: (X + 0.5) * UNIT, y: (Y + 0.5) * UNIT });
/** Plain-language place name for a spot: its ring, or the Dead Zone / Citadel core inside it. */
export const placeName = (x: number, y: number) => { const r = centerDist(x, y); return r < R_CITADEL_CORE ? 'Citadel Core Ring' : r < R_DEAD ? 'Dead Zone' : ZONE_NAME[zoneAt(x, y)]; };

/** Stable 0..1 pseudo-random number from a string, so placement never changes between renders. */
export function hash01(key: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

/** Locations are pushed outward from the centre by this much, so nothing but the Citadel stands in the Dead Zone. */
const R_PUSH = 640 * MAP_SCALE, R_SPAN = 1640 * MAP_SCALE;
/**
 * Where a tile sits on the seafloor: its cell centre, nudged so locations don't line up in rows, then moved
 * radially outward so the Dead Zone stays empty. The Citadel is dead centre; a teleported dome sits where it landed.
 */
export function tilePos(t: Tile): { x: number; y: number } {
  if (t.at) return { x: t.at.x, y: t.at.y };
  if (t.kind === 'citadel') return { x: CENTER, y: CENTER };
  const j = CELL * 0.22;
  const dx = PAD + (t.x + 0.5) * CELL + (hash01(t.id, 1) - 0.5) * 2 * j - CENTER;
  const dy = PAD + (t.y + 0.5) * CELL + (hash01(t.id, 2) - 0.5) * 2 * j - CENTER;
  const r = Math.hypot(dx, dy) || 1, k = (R_PUSH + r * (1 - R_PUSH / R_SPAN)) / r;
  return { x: CENTER + dx * k, y: CENTER + dy * k };
}

/** Where an Intel contact sits: beside its open-trench tile. */
export function intelPos(w: WorldState, c: IntelContact): { x: number; y: number } | null {
  const t = tileById(w, c.tileId); if (!t) return null;
  const p = tilePos(t), a = hash01(c.id, 31) * Math.PI * 2;
  return { x: p.x + Math.cos(a) * CELL * 0.36, y: p.y + Math.sin(a) * CELL * 0.3 };
}

/** A stream of stable 0..1 numbers from a string key: placement that must come out the same on every device. */
export function seededStream(key: string): () => number {
  let a = 2166136261;
  for (let i = 0; i < key.length; i++) a = Math.imul(a ^ key.charCodeAt(i), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Layouts before version 5: a Strata Pocket with this id sat beside its trench cell. */
export function nodeSpot(t: Tile, id: string): { x: number; y: number } {
  const p = tilePos(t), a = hash01(id, 41) * Math.PI * 2;
  return { x: p.x + Math.cos(a) * CELL * 0.3, y: p.y + Math.sin(a) * CELL * 0.26 };
}
/** Where a Strata Pocket sits on the seabed. */
export function nodePos(w: WorldState, n: ResourceNode): { x: number; y: number } | null {
  if (n.at) return { x: n.at.x, y: n.at.y };
  const t = tileById(w, n.tileId);
  return t ? nodeSpot(t, n.id) : null;
}

/** Drawn width of each map location's picture, in world units. */
export const TILE_WIDTH: Partial<Record<Tile['kind'], number>> = { vent: 96, ruin: 128, citadel: 520, home: 160, rival: 160 };
