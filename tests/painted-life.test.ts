import { describe, expect, it } from 'vitest';
import { PLOTS } from '../src/data/dome';
import { BUILDINGS, type BuildingId } from '../src/data/buildings';
import { SLOTS, STAGE_ART, paintedStage, stageOf, buildingPicture } from '../src/ui/painted';
import { DeckGraph, ROLE_OF, doorsteps, walkable, type LifePlot } from '../src/ui/paintedlife';

const allPlots = (): LifePlot[] => PLOTS.map((p) => ({ id: p.id, x: SLOTS[p.id][0], y: SLOTS[p.id][1], w: SLOTS[p.id][2], b: (p.fixed ?? null) as BuildingId | null, built: true }));

describe('painted Dominion upgrade stages', () => {
  it('shows stage 1 below level 10, stage 2 from 10, stage 3 from 20', () => {
    expect([0, 1, 9, 10, 19, 20, 30].map(stageOf)).toEqual([1, 1, 1, 2, 2, 3, 3]);
  });

  it('falls back to the stage below when a stage is not painted yet', () => {
    expect(paintedStage('magmacore', 25)).toBe(3);
    expect(paintedStage('magmacore', 12)).toBe(2);
    const saved = STAGE_ART.exchanger;
    try {
      STAGE_ART.exchanger = { 2: 0.75 };
      expect(paintedStage('exchanger', 25)).toBe(2);
      delete STAGE_ART.exchanger;
      expect(paintedStage('exchanger', 25)).toBe(1);
    } finally { STAGE_ART.exchanger = saved; }
    expect(buildingPicture('dome', 22)).toContain('dome-s3.webp');
    expect(buildingPicture('dome', 3)).toMatch(/painted\/dome\.webp/);
  });

  it('has both upgrade stages painted for every building', () => {
    for (const b of Object.keys(BUILDINGS)) {
      expect(STAGE_ART[b as BuildingId]?.[2], `${b} stage 2`).toBeTruthy();
      expect(STAGE_ART[b as BuildingId]?.[3], `${b} stage 3`).toBeTruthy();
    }
  });

  it('has every stage picture it names in the repository, with a pad inside the picture', async () => {
    const { existsSync } = await import('node:fs');
    for (const [b, stages] of Object.entries(STAGE_ART)) for (const [st, pad] of Object.entries(stages!)) {
      expect(existsSync(`public/sprites/buildings/painted/${b}-s${st}.webp`), `${b}-s${st}.webp`).toBe(true);
      expect(pad!, `${b} stage ${st}`).toBeGreaterThan(0.5);
      expect(pad!, `${b} stage ${st}`).toBeLessThan(0.9);
    }
  });
});

describe('painted Dominion crew walks', () => {
  it('gives every building a crew role', () => {
    for (const b of Object.keys(BUILDINGS)) expect(ROLE_OF[b as BuildingId], b).toBeTruthy();
  });

  it('keeps walkers off the pads', () => {
    const plots = allPlots();
    for (const p of plots) expect(walkable(p.x, p.y, plots), p.id).toBe(false);
  });

  it('can walk from every doorstep to every other on a full dome', () => {
    const plots = allPlots(), g = new DeckGraph(plots);
    expect(g.pts.length).toBeGreaterThan(150);
    const steps = plots.flatMap((p) => doorsteps(p).map(([x, y]) => g.nearest(x, y)));
    for (const [i, s] of steps.entries()) expect(s, `doorstep ${i}`).toBeGreaterThanOrEqual(0);
    const from = steps[0];
    for (const [i, to] of steps.entries()) {
      const path = g.path(from, to);
      expect(path.length, `to doorstep ${i}`).toBeGreaterThan(0);
      for (let k = 1; k < path.length; k++) expect(g.clear(path[k - 1], path[k]), `doorstep ${i} leg ${k}`).toBe(true);
    }
  });

  it('puts each doorstep close to its building', () => {
    const plots = allPlots(), g = new DeckGraph(plots);
    for (const p of plots) for (const [dx, dy] of doorsteps(p)) {
      const [x, y] = g.pts[g.nearest(dx, dy)];
      expect(Math.hypot(x - dx, y - dy), p.id).toBeLessThan(90);
    }
  });
});
