import { describe, expect, it } from 'vitest';
import { PLOTS } from '../src/data/dome';
import { BUILDINGS, type BuildingId } from '../src/data/buildings';
import { DECK_R, GARDENS, PLOT_LOT, RING_R1, STREETS } from '../src/ui/dome3d/layout';
import { buildingModel, plotMarker } from '../src/ui/dome3d/buildings';

/** Square of a lot as [x0, z0, x1, z1]. */
const box = (l: { x: number; z: number; size: number }) => [l.x - l.size / 2, l.z - l.size / 2, l.x + l.size / 2, l.z + l.size / 2];
const overlap = (a: number[], b: number[]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

describe('3D Dominion layout', () => {
  it('gives every plot a lot', () => {
    for (const p of PLOTS) expect(PLOT_LOT[p.id], p.id).toBeTruthy();
  });

  it('keeps every lot and garden on the deck, off the plaza and apart from each other', () => {
    const lots = [...Object.entries(PLOT_LOT).filter(([id]) => id !== 'p_magmacore').map(([id, l]) => ({ id, ...l })), ...GARDENS.map((g, i) => ({ id: `garden${i}`, ...g }))];
    for (const l of lots) {
      const far = Math.hypot(Math.abs(l.x) + l.size / 2, Math.abs(l.z) + l.size / 2);
      expect(far, `${l.id} inside the dome`).toBeLessThan(DECK_R - 4);
      const near = Math.hypot(Math.max(0, Math.abs(l.x) - l.size / 2), Math.max(0, Math.abs(l.z) - l.size / 2));
      expect(near, `${l.id} clear of the ring road`).toBeGreaterThan(RING_R1);
    }
    for (let i = 0; i < lots.length; i++) for (let j = i + 1; j < lots.length; j++) expect(overlap(box(lots[i]), box(lots[j])), `${lots[i].id} / ${lots[j].id}`).toBe(false);
  });

  it('runs no street through a lot', () => {
    const lots = [...Object.entries(PLOT_LOT).filter(([id]) => id !== 'p_magmacore').map(([id, l]) => ({ id, ...l })), ...GARDENS.map((g, i) => ({ id: `garden${i}`, ...g }))];
    for (const [x0, z0, x1, z1, w] of STREETS) {
      const s = [Math.min(x0, x1) - w / 2, Math.min(z0, z1) - w / 2, Math.max(x0, x1) + w / 2, Math.max(z0, z1) + w / 2];
      for (const l of lots) expect(overlap(s, box(l)), `street ${[x0, z0, x1, z1]} through ${l.id}`).toBe(false);
    }
  });

  it('models every building at every level band, and they fit their lot', () => {
    for (const id of Object.keys(BUILDINGS) as BuildingId[]) for (const lv of [0, 1, 5, 10, 20, 30]) {
      const size = id === 'magmacore' ? 32 : 17;
      const m = buildingModel(id, lv, size, '#7dd3fc', 1);
      expect(m.solid.count, `${id} Lv ${lv}`).toBeGreaterThan(0);
      // the view scales a model by up to ±15% to fill its lot (dome3d/index.ts); it must still fit
      const w = Math.max(m.solid.max[0] - m.solid.min[0], m.solid.max[2] - m.solid.min[2]);
      const fit = id === 'magmacore' ? 1 : Math.min(1.12, Math.max(0.85, (size - 0.5) / w));
      expect(w * fit, `${id} Lv ${lv} width`).toBeLessThan(size + 0.01);
    }
    expect(plotMarker(17, true).count).toBeGreaterThan(0);
    expect(plotMarker(17, false).count).toBeGreaterThan(0);
  });

  it('grows a building as it levels up', () => {
    for (const id of Object.keys(BUILDINGS) as BuildingId[]) {
      const lo = buildingModel(id, 1, 17, '#7dd3fc', 1).solid.count, hi = buildingModel(id, 25, 17, '#7dd3fc', 1).solid.count;
      expect(hi, id).toBeGreaterThan(lo);
    }
  });
});
