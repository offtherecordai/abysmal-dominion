/**
 * Trench Outposts: six named strongholds ringing the Sunken Citadel on the 600 × 600 Trench Map (data/territory.ts).
 * Each one is the Ruin or Vent nearest its anchor coordinate, so the world, its garrisons and the capture rules stay
 * exactly as they were: take that stronghold the usual way and, while you hold it, its Covenant-wide buff is on.
 */
import { OUTPOSTS, type OutpostBuff, type OutpostDef } from '../data/territory';
import { tilePos, toCoord } from './mapgeo';
import type { GameState } from './state';
import type { Tile, WorldState } from './world';

const memo = new WeakMap<Tile[], Map<string, OutpostDef>>();
/** Tile id → the outpost it stands for. Worked out once per world. */
export function outpostCells(w: WorldState): Map<string, OutpostDef> {
  const hit = memo.get(w.cells);
  if (hit) return hit;
  const out = new Map<string, OutpostDef>();
  const pool = w.cells.filter((t) => t.kind === 'ruin' || t.kind === 'vent').map((t) => { const p = tilePos(t); return { t, c: toCoord(p.x, p.y) }; });
  for (const def of OUTPOSTS) {
    let best: Tile | null = null, bd = Infinity;
    for (const { t, c } of pool) {
      if (out.has(t.id)) continue;
      const d = Math.hypot(c.X - def.X, c.Y - def.Y);
      if (d < bd) { bd = d; best = t; }
    }
    if (best) out.set(best.id, def);
  }
  memo.set(w.cells, out);
  return out;
}
export const outpostOf = (s: GameState, t: Tile | null | undefined) => (t ? outpostCells(s.world).get(t.id) ?? null : null);
/** Outposts held by you (and so by your Covenant). */
export function heldOutposts(s: GameState): { def: OutpostDef; tile: Tile }[] {
  const out: { def: OutpostDef; tile: Tile }[] = [];
  for (const [id, def] of outpostCells(s.world)) { const tile = s.world.cells.find((t) => t.id === id); if (tile && tile.owner === 'player') out.push({ def, tile }); }
  return out;
}
/** The total buff of one kind from held outposts (percent). */
export const outpostPct = (s: GameState, k: OutpostBuff) => (s.world?.cells ? heldOutposts(s).reduce((a, x) => a + (x.def.buff === k ? x.def.pct : 0), 0) : 0);
/** Every outpost with its tile and holder, for the map and the Events hub. */
export function outpostList(s: GameState): { def: OutpostDef; tile: Tile }[] {
  const out: { def: OutpostDef; tile: Tile }[] = [];
  for (const [id, def] of outpostCells(s.world)) { const tile = s.world.cells.find((t) => t.id === id); if (tile) out.push({ def, tile }); }
  return out.sort((a, b) => OUTPOSTS.indexOf(a.def) - OUTPOSTS.indexOf(b.def));
}
