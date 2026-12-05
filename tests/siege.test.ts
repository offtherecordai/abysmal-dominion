import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { domeSiege } from '../src/core/siege';
import { sceneOf } from '../src/ui/battle';

const MIN = 60_000;

describe('DOME SIEGE thermal-breach intensity', () => {
  const g = newGame(1_000_000);
  const rival = g.world.tiles.find((t) => t.kind === 'rival')!;
  const vent = g.world.tiles.find((t) => t.kind === 'vent')!;

  it('vents hardest right after a breach, then dies down to repairs', () => {
    const at = g.now;
    g.sieges = { [rival.id]: { at, breached: true } };
    const lv = (mins: number) => { g.now = at + mins * MIN; return domeSiege(g, rival); };
    // Rival-war sieges can only raise the level, so each stage is a floor.
    expect(lv(1)).toEqual({ level: 3, label: 'BREACHED' });
    expect(lv(15).level).toBeGreaterThanOrEqual(2);
    expect(lv(40).level).toBeGreaterThanOrEqual(1);
    g.now = at;
  });
  it('a dome your fleet is marching on reads as DOME SIEGE at full intensity', () => {
    g.marches.push({ id: 'm_t', target: { type: 'tile', id: rival.id }, squad: { ironclad: 1, rifleman: 0, sapper: 0, rally: 0 }, heroId: null, departAt: g.now - 1, arriveAt: g.now + MIN, returnAt: g.now + 2 * MIN, resolved: false } as never);
    expect(domeSiege(g, rival)).toEqual({ level: 3, label: 'DOME SIEGE' });
    g.marches.pop();
  });
  it('only rival domes are ever besieged', () => {
    expect(domeSiege(g, vent).level).toBe(0);
  });
  it('the intensity tracks the rival-war windows over a day, mostly quiet', () => {
    const g2 = newGame(5_000_000); const t = g2.world.tiles.find((x) => x.kind === 'rival')!;
    let quiet = 0, n = 0;
    for (let m = 0; m < 24 * 60; m += 5) { g2.now = 5_000_000 + m * MIN; n++; if (domeSiege(g2, t).level === 0) quiet++; }
    expect(quiet / n).toBeGreaterThan(0.5);
    expect(quiet).toBeLessThan(n);
  });
});

describe('battle scene modes', () => {
  it('older reports without a scene still pick a sensible mode', () => {
    const base = { title: 'Rally: Abyssal Sentinel', battle: { rounds: [] } } as never;
    expect(sceneOf({ ...(base as object), kind: 'rally' } as never)).toMatchObject({ mode: 'boss', name: 'Abyssal Sentinel' });
    expect(sceneOf({ ...(base as object), kind: 'raid', title: 'Raid: Ash Hold' } as never).mode).toBe('siege');
    expect(sceneOf({ ...(base as object), kind: 'expedition' } as never).mode).toBe('expedition');
  });
});
