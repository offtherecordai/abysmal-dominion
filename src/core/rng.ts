/** Deterministic, serializable PRNG (mulberry32). State lives in GameState so saves replay identically. */
export function nextRandom(seedHolder: { rngSeed: number }): number {
  let t = (seedHolder.rngSeed = (seedHolder.rngSeed + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randRange = (h: { rngSeed: number }, lo: number, hi: number) => lo + (hi - lo) * nextRandom(h);
