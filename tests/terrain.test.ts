import { describe, expect, it } from 'vitest';
import meta from '../public/terrain/terrain.json';
import { TERRAIN, seabedHtml, cellsInView } from '../src/ui/terrain';
import { fromCoord, tilePos, worldSize } from '../src/core/mapgeo';
import { createWorld, homeTile } from '../src/core/world';
import { newGame } from '../src/core/state';
import { deadZoneSvg, seaMapHtml } from '../src/ui/seamap';

/** Every terrain image in public/terrain, by file name. */
const files = new Set(Object.keys(import.meta.glob('../public/terrain/*.webp')).map((p) => p.split('/').pop()));

describe('Trench Map terrain', () => {
  it('uses the geometry the builder wrote', () => {
    for (const k of ['unitsPerPixel', 'x0', 'y0'] as const) expect(TERRAIN[k]).toBeCloseTo(meta[k], 9);
    for (const k of ['size', 'tile', 'stride', 'count', 'loTile', 'loStride', 'loCount'] as const) expect(TERRAIN[k]).toBe(meta[k]);
    expect(TERRAIN.deep).toBe(meta.deep);
    expect(TERRAIN.stride * (TERRAIN.count - 1) + TERRAIN.tile).toBe(TERRAIN.size);
    expect((TERRAIN.loStride * (TERRAIN.loCount - 1) + TERRAIN.loTile) * 2).toBe(TERRAIN.size);
  });

  it('ships every tile and quarter', () => {
    for (let j = 0; j < TERRAIN.count; j++) for (let i = 0; i < TERRAIN.count; i++) expect(files.has(`t${i}_${j}.webp`), `t${i}_${j}`).toBe(true);
    for (let j = 0; j < TERRAIN.loCount; j++) for (let i = 0; i < TERRAIN.loCount; i++) expect(files.has(`lo${i}_${j}.webp`), `lo${i}_${j}`).toBe(true);
    expect(files.size).toBe(TERRAIN.count ** 2 + TERRAIN.loCount ** 2 + 1); // the cells, the quarters and the rim
  });

  it('covers the whole 300 x 300 grid with room to spare, anchored in world units', () => {
    const w = createWorld(1), size = worldSize(w), span = TERRAIN.size * TERRAIN.unitsPerPixel;
    expect(size).toBe(3000);
    expect(TERRAIN.x0).toBeLessThan(-300); expect(TERRAIN.y0).toBeLessThan(-300);
    expect(TERRAIN.x0 + span).toBeGreaterThan(size + 300); expect(TERRAIN.y0 + span).toBeGreaterThan(size + 300);
    // neighbouring cells overlap, so no gap can open between them
    expect(TERRAIN.tile).toBeGreaterThan(TERRAIN.stride);
  });

  it('puts the approved view where the game shows it: X 51, Y 244 is the starting dome', () => {
    const h = tilePos(homeTile(createWorld(7)));
    expect(Math.floor(h.x / 10)).toBe(51); expect(Math.floor(h.y / 10)).toBe(244);
    // The reference camera (412 px wide, zoom 0.5) had its left edge at world x 107.2: that is reference column 0.
    const refLeft = TERRAIN.x0 + 514 * TERRAIN.unitsPerPixel;
    expect(refLeft).toBeCloseTo(53.601 * 2, 3);
    expect(fromCoord(51, 244).x).toBeGreaterThan(refLeft);
  });

  it('asks only for the cells a camera can see, and for none on the zoomed-out World Map', () => {
    const home = { x: -53.601, y: -853.871, z: 0.5 };
    const need = cellsInView(home, 412, 734);
    expect(need.length).toBeGreaterThan(5); expect(need.length).toBeLessThan(TERRAIN.count * TERRAIN.count / 2);
    // the tile under the starting dome is among them
    const u = TERRAIN.unitsPerPixel, hi = Math.floor((519 - TERRAIN.x0) / (TERRAIN.stride * u)), hj = Math.floor((2442 - TERRAIN.y0) / (TERRAIN.stride * u));
    expect(need).toContain(`t${hi}_${hj}`);
    expect(cellsInView({ x: 0, y: 0, z: 0.2 }, 412, 734)).toEqual([]);
    // far corner of the map: other cells
    const far = cellsInView({ x: -1300, y: -100, z: 0.5 }, 412, 734);
    expect(far).not.toContain(`t${hi}_${hj}`);
  });

  it('paints the seabed into one canvas under the world layer, and leaves the old scenery out', () => {
    expect(seabedHtml()).toContain('class="sea-bed"');
    const s = newGame(3);
    const map = seaMapHtml(s, { selectedTile: null, homeColor: '#19d3ff', ownerColor: () => undefined, ownerTag: () => '' });
    // One screen-sized canvas, outside the zoomed world layer: no terrain pictures inside it.
    expect(map.indexOf('class="sea-bed"')).toBeGreaterThan(-1);
    expect(map.indexOf('class="sea-bed"')).toBeLessThan(map.indexOf('class="sea-world"'));
    for (const gone of ['sea-terrain', 'sea-rim', 'sea-floor', '/terrain/', 'sb-kelp', 'sb-leaf', 'sbCry', 'sb-cry', 'sea-plume', 'sbRidge', 'sbKelpGlow']) expect(map, gone).not.toContain(gone);
    // The Dead Zone's markings are game furniture, not scenery: they stay, drawn over the seabed from a standalone picture.
    const dz = deadZoneSvg(3000);
    expect(dz.svg).toContain('dz-rim'); expect(dz.svg).toContain('<style>'); expect(dz.svg).toContain('xmlns=');
    expect(dz.x).toBeLessThan(1500); expect(dz.x + dz.w).toBeGreaterThan(1500);
  });
});
