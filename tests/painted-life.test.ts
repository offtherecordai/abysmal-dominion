import { describe, expect, it } from 'vitest';
import { PLOTS } from '../src/data/dome';
import { BUILDINGS, type BuildingId } from '../src/data/buildings';
import { SLOTS, STAGE_ART, paintedStage, stageOf, buildingPicture } from '../src/ui/painted';
import { DECK_EDGE, DeckGraph, ROLE_OF, STRIDE, doorsteps, faceLeft, onBase, stepPhase, walkPose, walkable, type CrewRole, type LifePlot } from '../src/ui/paintedlife';
import FOOT from '../src/ui/paintedfoot.json';

const allPlots = (): LifePlot[] => PLOTS.map((p) => ({ id: p.id, x: SLOTS[p.id][0], y: SLOTS[p.id][1], w: SLOTS[p.id][2], b: (p.fixed ?? null) as BuildingId | null, built: true }));
/** A full dome with every painting standing (the open plots built up too), at one upgrade stage. */
const OPEN: BuildingId[] = ['kelpfarm', 'quarry', 'ventrig', 'smeltery', 'kelpfarm', 'quarry', 'exchanger', 'ventrig', 'smeltery', 'kelpfarm'];
const paintedPlots = (stage: 1 | 2 | 3): LifePlot[] => PLOTS.map((p) => {
  const b = (p.fixed ?? OPEN[Number(p.id.slice(1)) - 1]) as BuildingId;
  return { id: p.id, x: SLOTS[p.id][0], y: SLOTS[p.id][1], w: SLOTS[p.id][2], b, built: true, art: stage > 1 ? `${b}-s${stage}` : b };
});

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
      // o7 stands on the bottom-left planter, off the paving: its crew wait at the nearest paving instead
      expect(Math.hypot(x - dx, y - dy), p.id).toBeLessThan(p.id === 'o7' ? 180 : 90);
    }
  });

  it('has a measured footprint for every building painting and stage', () => {
    for (const b of Object.keys(BUILDINGS)) for (const k of [b, `${b}-s2`, `${b}-s3`]) {
      const prof = (FOOT as Record<string, number[]>)[k];
      expect(prof, k).toHaveLength(24);
      expect(Math.max(...prof), k).toBeGreaterThan(0.1);
    }
  });

  it('keeps walkers off every building base (with a margin) and on the paved deck, at every stage', () => {
    for (const stage of [1, 2, 3] as const) {
      const plots = paintedPlots(stage), g = new DeckGraph(plots);
      for (const [x, y] of g.pts) for (const p of plots) expect(onBase(x, y, p), `${p.art} at ${x},${y}`).toBe(false);
      // the deck's own edge: nothing outside it
      const xs = DECK_EDGE.map((q) => q[0]), ys = DECK_EDGE.map((q) => q[1]);
      for (const [x, y] of g.pts) { expect(x).toBeGreaterThanOrEqual(Math.min(...xs)); expect(y).toBeLessThanOrEqual(Math.max(...ys)); }
      // in front of the Magma Core's base, just clear of it, is open; just behind its front edge is not
      const core = plots.find((p) => p.id === 'p_magmacore')!;
      expect(walkable(core.x, core.y + core.w * 0.2, plots), `core front, stage ${stage}`).toBe(false);
      expect(walkable(core.x, core.y + core.w * 0.3, plots), `core plaza, stage ${stage}`).toBe(true);
      // and every doorstep still reaches every other
      const steps = plots.flatMap((p) => doorsteps(p).map(([x, y]) => g.nearest(x, y)));
      for (const to of steps) expect(g.path(steps[0], to).length, `stage ${stage}`).toBeGreaterThan(0);
    }
  });

  it('faces the way it walks: mirrored walking left, seen from behind walking up, every back frame turned alike', () => {
    const roles: CrewRole[] = ['engineer', 'medic', 'diver', 'guard', 'scientist', 'worker'];
    for (const role of roles) for (let ph = 0; ph < 1; ph += 0.125) {
      const right = walkPose(role, { phase: ph, k: 1, flip: false, away: false, walking: true, t: 0 });
      const left = walkPose(role, { phase: ph, k: 1, flip: true, away: false, walking: true, t: 0 });
      expect([1, 2, 3, 4]).toContain(right.frame);
      expect(right.mirror).toBe(false); expect(left.mirror).toBe(true);
      const upR = walkPose(role, { phase: ph, k: 1, flip: false, away: true, walking: true, t: 0 });
      const upL = walkPose(role, { phase: ph, k: 1, flip: true, away: true, walking: true, t: 0 });
      expect([6, 7, 8]).toContain(upR.frame);
      expect(upL.mirror).toBe(!upR.mirror);
    }
    // the sheets turn frame 7 the other way from 6 and 8 (most roles): it is the one mirrored
    expect(walkPose('engineer', { phase: 0.3, k: 1, flip: false, away: true, walking: true, t: 0 })).toMatchObject({ frame: 7, mirror: true });
  });

  it('plants the feet: a 1.8 px step-bob and a ±0.03 rad stride lean while walking, none standing (frame 0, level)', () => {
    const stand = walkPose('medic', { phase: 0.4, k: 0, flip: false, away: false, walking: false, t: 3 });
    expect(stand).toMatchObject({ frame: 0, bob: 0, lean: 0, sx: 1, sy: 1 });
    expect(walkPose('medic', { phase: 0.4, k: 0, flip: false, away: true, walking: false, t: 3 }).frame).toBe(0);
    const plant = walkPose('medic', { phase: 0, k: 1, flip: false, away: false, walking: true, t: 0 });
    const mid = walkPose('medic', { phase: 0.25, k: 1, flip: false, away: false, walking: true, t: 0 });
    expect(plant.bob).toBeCloseTo(0, 5);
    expect(mid.bob).toBeCloseTo(1.8, 5);
    expect(plant.sy).toBeLessThan(1); expect(mid.sy).toBeGreaterThan(1);
    for (let ph = 0; ph < 1; ph += 0.05) expect(Math.abs(walkPose('medic', { phase: ph, k: 1, flip: false, away: false, walking: true, t: 0 }).lean)).toBeLessThanOrEqual(0.03 * 180 / Math.PI + 1e-9);
  });
});

describe('crew feet stay planted and face the way they walk', () => {
  it('one walk frame per STRIDE (8-12) px moved on screen, whichever way they go', () => {
    expect(STRIDE).toBeGreaterThanOrEqual(8); expect(STRIDE).toBeLessThanOrEqual(12);
    expect(stepPhase(0, STRIDE, 0)).toBeCloseTo(0.25, 6);  // across
    expect(stepPhase(0, 0, STRIDE)).toBeCloseTo(0.25, 6);  // straight down the screen: the same, not faster
    expect(stepPhase(0, 0.5, 0.5)).toBeLessThan(0.02);     // barely moving: the legs barely move
  });
  it('mirrors when moving left, un-mirrors when moving right, keeps facing when going straight up or down', () => {
    expect(faceLeft(false, -0.06)).toBe(true);
    expect(faceLeft(true, 0.06)).toBe(false);
    expect(faceLeft(true, 0.01)).toBe(true);
    expect(faceLeft(false, -0.01)).toBe(false);
  });
});
