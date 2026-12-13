import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { GRID, fromCoord, toCoord, worldSize } from '../src/core/mapgeo';
import { createWorld } from '../src/core/world';
import { MAP_HINT, OVERSCROLL, camTransform, camera, clampCam, seaMapHtml } from '../src/ui/seamap';

const opts = { selectedTile: null, homeColor: '#19d3ff', ownerColor: () => undefined, ownerTag: () => '' };
describe('Trench Map camera: one layer, no seams', () => {
  it('moves the whole world with a single GPU transform', () => {
    expect(camTransform(-53.6, -853.9, 0.5, 1)).toBe('translate3d(-54px, -854px, 0) scale(0.5)');
    // the translation lands on whole device pixels, whatever the screen density
    const m = camTransform(-53.601, 12.345, 0.8, 2.625).match(/translate3d\((-?[\d.]+)px, (-?[\d.]+)px, 0\)/)!;
    for (const v of [m[1], m[2]]) expect(Math.abs(Number(v) * 2.625 - Math.round(Number(v) * 2.625))).toBeLessThan(1e-6);
    const map = seaMapHtml(newGame(3), opts);
    expect(map).toMatch(/class="sea-world"[^>]*transform:translate3d\(/);
    // rings and their labels, domes and pins all sit inside that one container
    const world = map.slice(map.indexOf('class="sea-world"'));
    // the pins sit inside that one container; the depth rings are painted on the seabed canvas, not as SVG in it
    expect(world).toContain('sea-obj');
    // the Strata Pockets are drawn on their own canvas, not built as elements in the world layer
    expect(map).toContain('class="sea-pk"');
    expect(world).not.toContain('sea-obj node');
    for (const svg of ['sea-rings', 'sea-terr', 'sea-routes', 'sea-tethers']) expect(map, svg).not.toContain(svg);
    // Layers cost a phone graphics memory. Under the world: the floor canvas (slid by the camera, repainted rarely) and
    // one half-resolution light canvas (caustics, darkness, haze). Nothing of them sits inside the world layer, and
    // with no fleet out the routes layer is left out.
    expect(map.match(/<canvas class="sea-(bg|fx)"/g)).toHaveLength(2);
    expect(map.indexOf('class="sea-fx"')).toBeLessThan(map.indexOf('class="sea-world"'));
    for (const gone of ['sea-bed', 'sea-dark', 'sea-haze', 'sea-caus', 'sea-light', 'sea-edge', 'sea-topfade']) expect(map, gone).not.toContain(gone);
  });

  it('keeps the view centred when the zoom is pushed past its limits', () => {
    const size = worldSize(createWorld(1)), vw = 412, vh = 734, p = fromCoord(160, 105);
    for (const z of [0.01, 0.05, 50]) {
      camera.z = 0.6; camera.x = vw / 2 - p.x * 0.6; camera.y = vh / 2 - p.y * 0.6; clampCam(vw, vh, size);
      // ask for a zoom outside the range, centred on the same spot, many times over (a long pinch)
      for (let i = 0; i < 40; i++) { camera.z = z; camera.x = vw / 2 - p.x * z; camera.y = vh / 2 - p.y * z; clampCam(vw, vh, size); }
      expect(toCoord((vw / 2 - camera.x) / camera.z, (vh / 2 - camera.y) / camera.z), `z${z}`).toEqual({ X: 160, Y: 105 });
    }
  });

  it('lets the centre of the view reach every coordinate from 0 to 299, with overscroll, at any zoom', () => {
    const size = worldSize(createWorld(1));
    const centre = (vw: number, vh: number) => toCoord((vw / 2 - camera.x) / camera.z, (vh / 2 - camera.y) / camera.z);
    for (const [vw, vh] of [[412, 734], [1280, 720]]) for (const z of [0.1, 0.2, 0.3, 0.55, 1, 1.4]) {
      for (const [X, Y] of [[0, 0], [GRID - 1, 0], [0, GRID - 1], [GRID - 1, GRID - 1], [150, 150], [51, 244]]) {
        const p = fromCoord(X, Y);
        // the zoom has a floor (the whole grid fits the short side): settle it first, then aim
        camera.z = z; clampCam(vw, vh, size); const zz = camera.z;
        camera.x = vw / 2 - p.x * zz; camera.y = vh / 2 - p.y * zz;
        clampCam(vw, vh, size);
        expect(centre(vw, vh), `${vw} z${z} ${X},${Y}`).toEqual({ X, Y });
        // and the edge tile can be lifted clear of the bottom controls / dropped below the header
        camera.y += (Y === 0 ? 1 : -1) * vh * 0.2; const want = camera.y; clampCam(vw, vh, size);
        if (Y === 0 || Y === GRID - 1) expect(camera.y).toBeCloseTo(want, 6);
      }
      // but never off into the void: thrown far away, the centre stays within the overscroll margin of the grid
      for (const [dx, dy] of [[1, 1], [-1, -1]]) {
        camera.z = z; camera.x = dx * 1e7; camera.y = dy * 1e7; clampCam(vw, vh, size);
        const cx = (vw / 2 - camera.x) / camera.z, cy = (vh / 2 - camera.y) / camera.z;
        expect(Math.abs(cx - GRID * 5)).toBeLessThanOrEqual(GRID * 5 + (vw * OVERSCROLL.x) / camera.z + 1e-6);
        expect(Math.abs(cy - GRID * 5)).toBeLessThanOrEqual(GRID * 5 + (vh * OVERSCROLL.y) / camera.z + 1e-6);
      }
    }
  });

  it('shows a guide that can be closed and names the real zoom controls', () => {
    const map = seaMapHtml(newGame(3), opts);
    expect(map).toContain('class="sea-hint'); expect(map).toContain('data-sea="hint"');
    expect(map).toContain('Targets lurk unseen in the murk.');
    expect(map).toContain(MAP_HINT.zoom); expect(MAP_HINT.zoom).toBe('Pinch to zoom; the globe shows the whole trench.');
    expect(map).not.toContain('zoom out to the world map');
  });
});
