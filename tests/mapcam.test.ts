import { describe, expect, it } from 'vitest';
import { TERRAIN } from '../src/ui/terrain';
import { newGame } from '../src/core/state';
import { worldSize } from '../src/core/mapgeo';
import { createWorld } from '../src/core/world';
import { MAP_HINT, camTransform, camera, clampCam, seaMapHtml } from '../src/ui/seamap';

const opts = { selectedTile: null, homeColor: '#19d3ff', ownerColor: () => undefined, ownerTag: () => '' };
describe('Trench Map camera: one layer, no seams', () => {
  it('moves the whole world with a single GPU transform', () => {
    expect(camTransform(-53.6, -853.9, 0.5, 1)).toBe('translate3d(-54px, -854px, 0) scale(0.5)');
    // the translation lands on whole device pixels, whatever the screen density
    const m = camTransform(-53.601, 12.345, 0.8, 2.625).match(/translate3d\((-?[\d.]+)px, (-?[\d.]+)px, 0\)/)!;
    for (const v of [m[1], m[2]]) expect(Math.abs(Number(v) * 2.625 - Math.round(Number(v) * 2.625))).toBeLessThan(1e-6);
    const map = seaMapHtml(newGame(3), opts);
    expect(map).toMatch(/class="sea-world"[^>]*transform:translate3d\(/);
    // seabed, rings and their labels, domes, pins, fog and routes all sit inside that one container
    const world = map.slice(map.indexOf('class="sea-world"'), map.indexOf('class="sea-mist"'));
    for (const part of ['sea-terrain', 'sea-floor', 'sea-rings', 'sea-obj', 'sea-dark', 'sea-light', 'sea-routes']) expect(world, part).toContain(part);
  });

  it('never shows water past the painted seabed, at any zoom or corner', () => {
    const size = worldSize(createWorld(1)), vw = 412, vh = 734;
    const x0 = TERRAIN.x0, x1 = TERRAIN.x0 + TERRAIN.size * TERRAIN.unitsPerPixel;
    for (const z of [0.2, 0.3, 0.5, 0.8, 1.2, 1.8]) for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      camera.z = z; camera.x = dx * 1e6; camera.y = dy * 1e6;
      clampCam(vw, vh, size);
      const left = -camera.x / z, right = (vw - camera.x) / z, top = -camera.y / z, bottom = (vh - camera.y) / z;
      if (size * z > vw) { expect(left).toBeGreaterThanOrEqual(x0); expect(right).toBeLessThanOrEqual(x1); }
      if (size * z > vh) { expect(top).toBeGreaterThanOrEqual(x0 - 1); expect(bottom).toBeLessThanOrEqual(x1); }
    }
    // zoomed right out, the whole grid is centred in the view
    camera.z = 0.01; camera.x = 999; camera.y = -999; clampCam(vw, vh, size);
    expect(camera.x).toBeCloseTo((vw - size * camera.z) / 2, 6); expect(camera.y).toBeCloseTo((vh - size * camera.z) / 2, 6);
  });

  it('shows a guide that can be closed and names the real zoom controls', () => {
    const map = seaMapHtml(newGame(3), opts);
    expect(map).toContain('class="sea-hint'); expect(map).toContain('data-sea="hint"');
    expect(map).toContain('Targets lurk unseen in the murk.');
    expect(map).toContain(MAP_HINT.zoom); expect(MAP_HINT.zoom).toBe('Pinch to zoom, or use － / ＋.');
    expect(map).not.toContain('zoom out to the world map');
  });
});
