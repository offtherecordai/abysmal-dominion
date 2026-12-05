/**
 * Impassable seabed. The terrain art shows the plateau falling away into the abyss along its south-west edge; the
 * mask in data/trenchMask.ts (built from that art by tools/trench-mask.py) marks those cells. A dome cannot be
 * teleported onto them. Shared by the client preview and the server, so both refuse the same spots.
 */
import { TRENCH_MASK_B64, TRENCH_MASK_GRID } from '../data/trenchMask';

let bits: Uint8Array | null = null;
function mask(): Uint8Array {
  if (bits) return bits;
  // atob exists in browsers, in Node (tests) and in Nakama's JavaScript runtime is absent: decode by hand.
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const out = new Uint8Array(Math.ceil((TRENCH_MASK_GRID * TRENCH_MASK_GRID) / 8));
  let acc = 0, n = 0, o = 0;
  for (let i = 0; i < TRENCH_MASK_B64.length && o < out.length; i++) {
    const v = A.indexOf(TRENCH_MASK_B64[i]);
    if (v < 0) continue;
    acc = (acc << 6) | v; n += 6;
    if (n >= 8) { n -= 8; out[o++] = (acc >> n) & 255; }
  }
  return (bits = out);
}
/** Is cell (X, Y) the abyss drop-off (or off the grid)? */
export function abyssAt(X: number, Y: number): boolean {
  if (X < 0 || Y < 0 || X >= TRENCH_MASK_GRID || Y >= TRENCH_MASK_GRID) return true;
  const i = Y * TRENCH_MASK_GRID + X;
  return ((mask()[i >> 3] >> (7 - (i & 7))) & 1) === 1;
}
/** Half-size of a dome's footprint on the seabed, in cells (the dome is 160 x 62 map units). */
export const FOOT_X = 8, FOOT_Y = 3;
/** Does any part of a dome standing on (X, Y) hang over the abyss? */
export function footprintOverAbyss(X: number, Y: number): boolean {
  for (let dy = -FOOT_Y; dy <= FOOT_Y; dy++) for (let dx = -FOOT_X; dx <= FOOT_X; dx++) {
    if ((dx * dx) / (FOOT_X * FOOT_X) + (dy * dy) / (FOOT_Y * FOOT_Y) > 1) continue;
    const x = X + dx, y = Y + dy;
    // Off-grid cells are the map border's business (its own rule and message), not the abyss.
    if (x >= 0 && y >= 0 && x < TRENCH_MASK_GRID && y < TRENCH_MASK_GRID && abyssAt(x, y)) return true;
  }
  return false;
}
