import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { buildCheck, builderSlots, startBuild, startResearch, startTraining, useSpeedup, finishWithGems } from '../src/core/actions';
import { advance } from '../src/core/tick';
import { buildingCost, productionPerHour, storageCap } from '../src/core/economy';

const T0 = 1_700_000_000_000;

describe('economy & timers', () => {
  it('produces resources over time, capped by storage', () => {
    const s = newGame(T0);
    const before = s.resources.obsidian;
    advance(s, T0 + 3600_000);
    expect(s.resources.obsidian).toBeGreaterThan(before);
    advance(s, T0 + 3600_000 * 500);
    expect(s.resources.obsidian).toBeLessThanOrEqual(storageCap(s));
  });

  it('rations are net of troop upkeep', () => {
    const s = newGame(T0);
    const gross = productionPerHour({ ...s, troops: { ironclad: 0, rifleman: 0, sapper: 0 } }).rations;
    expect(productionPerHour(s).rations).toBeLessThan(gross);
  });

  it('builds complete after their timer and respect the Obelisk gate', () => {
    const s = newGame(T0);
    s.buildings.obelisk = 1;
    expect(buildCheck(s, 'quarry').ok).toBe(false); // quarry Lv2 > obelisk Lv1
    const cost = buildingCost('obelisk', 2);
    const r = startBuild(s, 'obelisk');
    expect(r.ok).toBe(true);
    expect(s.resources.obsidian).toBe(2500 - cost.obsidian);
    advance(s, s.queues.build[0].endAt);
    expect(s.buildings.obelisk).toBe(2);
    expect(startBuild(s, 'quarry').ok).toBe(true);
  });

  it('only one builder without the second-builder unlock', () => {
    const s = newGame(T0);
    s.resources = { obsidian: 1e6, ventgas: 1e6, rations: 1e6, orichalcum: 1e6 };
    s.buildings.obelisk = 5;
    expect(builderSlots(s)).toBe(1);
    expect(startBuild(s, 'quarry').ok).toBe(true);
    expect(startBuild(s, 'ventrig')).toEqual({ ok: false, reason: 'All builders busy' });
    s.secondBuilderUntil = s.now + 86_400_000;
    expect(startBuild(s, 'ventrig').ok).toBe(true);
  });

  it('speed-ups and gem finishes shorten queues', () => {
    const s = newGame(T0);
    s.resources = { obsidian: 1e6, ventgas: 1e6, rations: 1e6, orichalcum: 1e6 };
    s.buildings.obelisk = 10;
    startBuild(s, 'obelisk');
    const q = s.queues.build[0];
    const end = q.endAt;
    useSpeedup(s, q.id, 15);
    expect(q.endAt).toBe(end - 15 * 60_000);
    expect(finishWithGems(s, q.id).ok).toBe(true);
    advance(s, s.now + 1);
    expect(s.buildings.obelisk).toBe(11);
  });

  it('research requires the archive and trains troops', () => {
    const s = newGame(T0);
    expect(startResearch(s, 'thermal_tapping').ok).toBe(false);
    s.buildings.archive = 1;
    expect(startResearch(s, 'thermal_tapping').ok).toBe(true);
    advance(s, s.queues.research!.endAt);
    expect(s.research.thermal_tapping).toBe(1);
    const n = s.troops.rifleman;
    expect(startTraining(s, 'rifleman', 10).ok).toBe(true);
    advance(s, s.queues.train!.endAt);
    expect(s.troops.rifleman).toBe(n + 10);
  });
});
