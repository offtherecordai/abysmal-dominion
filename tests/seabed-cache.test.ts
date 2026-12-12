import { describe, expect, it } from 'vitest';
import { BED_MARGIN, BED_STRETCH, bedFits } from '../src/ui/terrain';
import { CHUNK, CHUNK_MARGIN, chunkOf, chunksInView } from '../src/ui/seamap';

// The Trench Map's floor is painted once, a margin larger than the view, and slid with the camera.
describe('Trench Map floor cache', () => {
  const vw = 412, vh = 800, z = 1;
  const painted = { z, wx0: 1000 - BED_MARGIN * vw, wy0: 1000 - BED_MARGIN * vh, ww: vw * (1 + 2 * BED_MARGIN), wh: vh * (1 + 2 * BED_MARGIN) };
  it('pans inside its margin without repainting', () => {
    expect(bedFits(painted, { x: -1000, y: -1000, z }, vw, vh)).toBe(true);
    expect(bedFits(painted, { x: -1000 + BED_MARGIN * vw * 0.9, y: -1000, z }, vw, vh)).toBe(true);
  });
  it('repaints once the view runs past the margin', () => {
    expect(bedFits(painted, { x: -1000 + BED_MARGIN * vw * 1.1, y: -1000, z }, vw, vh)).toBe(false);
  });
  it('stretches mid-zoom, and repaints past the stretch it allows', () => {
    // zooming in a little about the view's centre: still inside, stretched
    const zi = 1.2, cx = 1000 + vw / 2, cy = 1000 + vh / 2;
    expect(bedFits(painted, { x: vw / 2 - cx * zi, y: vh / 2 - cy * zi, z: zi }, vw, vh)).toBe(true);
    const zo = BED_STRETCH[1] + 0.05;
    expect(bedFits(painted, { x: vw / 2 - cx * zo, y: vh / 2 - cy * zo, z: zo }, vw, vh)).toBe(false);
    expect(bedFits(null, { x: 0, y: 0, z }, vw, vh)).toBe(false);
  });
});

describe('Trench Map chunks', () => {
  it('files a spot by its 20 × 20-coordinate chunk', () => {
    expect(CHUNK).toBe(200);
    expect(chunkOf(0, 0)).toEqual({ cx: 0, cy: 0 });
    expect(chunkOf(199, 401)).toEqual({ cx: 0, cy: 2 });
  });
  it('asks only for the chunks in view plus the margin', () => {
    const v = chunksInView({ x: -2000, y: -3000, z: 1 }, 400, 800);
    expect(v).toEqual({ cx0: 10 - CHUNK_MARGIN, cy0: 15 - CHUNK_MARGIN, cx1: 12 + CHUNK_MARGIN, cy1: 19 + CHUNK_MARGIN });
    const n = (v.cx1 - v.cx0 + 1) * (v.cy1 - v.cy0 + 1);
    expect(n).toBeLessThan(80); // a few dozen chunks, however large the map
  });
});
