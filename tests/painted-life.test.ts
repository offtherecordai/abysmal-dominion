import { describe, expect, it } from 'vitest';
import { PLOTS } from '../src/data/dome';
import { BUILDINGS, type BuildingId } from '../src/data/buildings';
import { SLOTS, STAGE_ART, paintedStage, stageOf, buildingPicture } from '../src/ui/painted';
import { ROLE_OF, type LifePlot } from '../src/ui/paintedlife';
import { NavGrid, door, ground, inspectSpots, onBase, walkable } from '../src/ui/crewnav';
import { CYCLE, WALK, advance, facing, pose } from '../src/ui/residents';
import { DECK_EDGE } from '../src/ui/domeart';
import CREW_FILES from '../src/ui/crewfiles.json';
import FOOT from '../src/ui/paintedfoot.json';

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

describe('the residents find their way', () => {
  it('gives every building a crew role', () => {
    for (const b of Object.keys(BUILDINGS)) expect(ROLE_OF[b as BuildingId], b).toBeTruthy();
  });

  it('has a measured footprint for every building painting and stage', () => {
    for (const b of Object.keys(BUILDINGS)) for (const k of [b, `${b}-s2`, `${b}-s3`]) {
      const prof = (FOOT as Record<string, number[]>)[k];
      expect(prof, k).toHaveLength(24);
      expect(Math.max(...prof), k).toBeGreaterThan(0.1);
    }
  });

  it('keeps every grid point off every base (at every stage), off the pads and inside the railing', () => {
    for (const stage of [1, 2, 3] as const) {
      const plots = paintedPlots(stage), nav = new NavGrid(plots);
      let n = 0;
      for (let i = 0; i < nav.cost.length; i++) {
        if (!nav.cost[i]) continue;
        n++;
        const [x, y] = nav.pt(i);
        for (const p of plots) expect(onBase(x, y, p), `${p.art} at ${x},${y}`).toBe(false);
        expect(walkable(x, y, plots)).toBe(true);
      }
      expect(n, `stage ${stage}`).toBeGreaterThan(800);
      for (const p of plots) expect(walkable(p.x, p.y, plots), p.id).toBe(false);
      const ys = DECK_EDGE.map((q) => q[1]);
      for (let i = 0; i < nav.cost.length; i++) if (nav.cost[i]) expect(nav.pt(i)[1]).toBeLessThanOrEqual(Math.max(...ys));
    }
  });

  it('reaches every building entrance from every other, every leg a clear straight walk, at every stage', () => {
    for (const stage of [1, 2, 3] as const) {
      const plots = paintedPlots(stage), nav = new NavGrid(plots);
      const starts = plots.map((p) => door(p).from[0]).filter(([x, y]) => nav.ok(x, y));
      // nearly every approach point is on open floor (a few corner pads sit tight against the railing)
      expect(starts.length, `stage ${stage}`).toBeGreaterThanOrEqual(plots.length - 3);
      for (const to of starts) {
        const path = nav.path(starts[0], to);
        expect(path.length, `stage ${stage} to ${to}`).toBeGreaterThan(1);
        for (let k = 1; k < path.length; k++) expect(nav.clear(path[k - 1], path[k]), `stage ${stage} leg ${k}`).toBe(true);
      }
    }
  });

  it('puts each entrance at the front of its building, and the places to stand in front of it', () => {
    for (const p of paintedPlots(2)) {
      const d = door(p);
      expect(d.at[1], p.id).toBeGreaterThan(p.y);
      expect(Math.abs(d.at[0] - p.x)).toBeLessThan(1);
      for (const [, y] of [...d.from, ...inspectSpots(p)]) expect(y, p.id).toBeGreaterThan(d.at[1] - 2);
    }
  });

  it('prefers the lanes: a walk between two buildings is no more than 40% longer than straight', () => {
    const plots = paintedPlots(1), nav = new NavGrid(plots);
    const a = door(plots.find((p) => p.id === 'o5')!).from[0], b = door(plots.find((p) => p.id === 'o6')!).from[1];
    const path = nav.path(a, b);
    let len = 0; for (let k = 1; k < path.length; k++) len += ground(path[k - 1][0], path[k - 1][1], path[k][0], path[k][1]);
    expect(len).toBeLessThan(ground(a[0], a[1], b[0], b[1]) * 1.4);
  });

  it('walks round someone standing in the way', () => {
    const plots = paintedPlots(1), nav = new NavGrid(plots);
    const a: [number, number] = [520, 1000], b: [number, number] = [680, 1000];
    if (!nav.ok(...a) || !nav.ok(...b)) return;
    const path = nav.path(a, b, [[600, 1000]]);
    expect(path.length).toBeGreaterThan(2);
    for (let k = 1; k < path.length; k++) for (let t = 0; t <= 1; t += 0.05) {
      const x = path[k - 1][0] + (path[k][0] - path[k - 1][0]) * t, y = path[k - 1][1] + (path[k][1] - path[k - 1][1]) * t;
      expect(ground(x, y, 600, 1000)).toBeGreaterThan(8);
    }
  });
});

describe('the residents walk naturally', () => {
  it('moves the legs by the floor covered, at a natural pace: no legs pedalling on the spot, no skating', () => {
    expect(advance(0, CYCLE / 4)).toBeCloseTo(0.25, 6);
    expect(advance(0.3, 0)).toBe(0.3);
    // an easy walk: about one stride (two steps) a second
    expect(WALK / CYCLE).toBeGreaterThan(0.8); expect(WALK / CYCLE).toBeLessThan(1.4);
  });
  it('shows the back walking away, the front three-quarter otherwise, mirrored for the left, standing as painted', () => {
    expect(pose({ walking: false, phase: 0.6, away: false, left: false })).toEqual({ frame: 0, mirror: false });
    expect(pose({ walking: false, phase: 0.6, away: true, left: true })).toEqual({ frame: 5, mirror: true });
    for (let ph = 0; ph < 1; ph += 0.125) {
      expect([1, 2, 3, 4]).toContain(pose({ walking: true, phase: ph, away: false, left: false }).frame);
      expect([6, 7, 8]).toContain(pose({ walking: true, phase: ph, away: true, left: true }).frame);
    }
  });
  it('turns to face the way it goes, without flickering on a boundary', () => {
    const up = facing(-Math.PI / 2, { away: false, left: false }), down = facing(Math.PI / 2, { away: true, left: false });
    expect(up.away).toBe(true); expect(down.away).toBe(false);
    expect(facing(Math.PI, { away: false, left: false }).left).toBe(true);
    expect(facing(0, { away: false, left: true }).left).toBe(false);
    // just either side of straight down: keeps the facing it had
    expect(facing(Math.PI / 2 + 0.05, { away: false, left: false }).left).toBe(false);
    expect(facing(Math.PI / 2 - 0.05, { away: false, left: true }).left).toBe(true);
  });
  it('has a cleaned sheet for every role, named after its contents', async () => {
    const { existsSync } = await import('node:fs');
    for (const [role, f] of Object.entries(CREW_FILES)) { expect(f, role).toMatch(/crew-\w+\.[0-9a-f]{10}\.webp$/); expect(existsSync(`public/sprites/${f}`), f).toBe(true); }
  });
});
