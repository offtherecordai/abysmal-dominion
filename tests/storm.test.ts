import { describe, expect, it } from 'vitest';
import { runCommand } from '../src/core/commands';
import * as E from '../src/core/economy';
import { HOUR, newGame } from '../src/core/state';
import {
  LOW_FUEL, OVERDRIVE, STORM_ACTIVE_MS, STORM_CYCLE_MS, STORM_FORECAST_MS, conservationMult, isSurgeSpawn, lowHeat, overdriveOn, scoreSurge,
  stormDebugSet, stormInfo, stormOf,
} from '../src/core/storm';
import { advance } from '../src/core/tick';
import { liveMonsters } from '../src/core/spawns';
import { CATALOG } from '../src/monetization/catalog';

/** A game whose clock sits exactly at the start of a storm cycle. */
const atStorm = (offset = 0) => { const t = Math.ceil(1_700_000_000_000 / STORM_CYCLE_MS) * STORM_CYCLE_MS + offset; const s = newGame(t - 1000); advance(s, t); return s; };

describe('Abyssal Pressure Storm', () => {
  it('cycles forecast (24h) → active (2h) → recovery on a 72h clock', () => {
    const s = atStorm();
    expect(stormInfo(s)).toMatchObject({ phase: 'active', until: s.now + STORM_ACTIVE_MS });
    expect(stormInfo(s, s.now + STORM_ACTIVE_MS).phase).toBe('cooldown');
    expect(stormInfo(s, s.now + STORM_CYCLE_MS - STORM_FORECAST_MS)).toMatchObject({ phase: 'forecast', until: s.now + STORM_CYCLE_MS });
    expect(stormInfo(s, s.now + STORM_CYCLE_MS).phase).toBe('active');
  });

  it('the playtest switch lands on each phase', () => {
    const s = newGame(1_700_000_000_000);
    for (const p of ['forecast', 'active', 'cooldown', 'active', 'forecast'] as const) { stormDebugSet(s, p); expect(stormInfo(s).phase).toBe(p); }
  });

  it('a forecast issues one free Core Fuel Cell; Overdrive needs a live storm and spends one', () => {
    const s = atStorm(STORM_CYCLE_MS - STORM_FORECAST_MS);
    expect(stormOf(s).fuelCells).toBe(1);
    expect(runCommand(s, { t: 'overdrive', a: [] }).ok).toBe(false); // only a forecast so far
    advance(s, s.now + STORM_FORECAST_MS);
    const travel = E.marchTravel(s, 1000), regen = () => { const c = { ...s, charge: 0 } as typeof s; E.accrue(c, 3000); return c.charge; };
    const slow = regen();
    expect(runCommand(s, { t: 'overdrive', a: [] }).ok).toBe(true);
    expect(stormOf(s).fuelCells).toBe(0);
    expect(overdriveOn(s)).toBe(true);
    expect(E.marchTravel(s, 1000)).toBe(Math.round(travel / (1 + OVERDRIVE.marchPct / 100)));
    expect(regen()).toBeCloseTo(slow * OVERDRIVE.chargeMult, 5);
    expect(runCommand(s, { t: 'overdrive', a: [] }).ok).toBe(false); // already running
  });

  it('low fuel during a storm only slows new jobs: nothing is destroyed', () => {
    const s = atStorm();
    const base = E.buildingTime(s, 'quarry', 3), train = E.trainTime(s, 'ironclad', 10), troops = { ...s.troops }, plots = JSON.stringify(s.plots);
    s.resources.ventgas = LOW_FUEL - 1;
    expect(lowHeat(s)).toBe(true);
    expect(E.buildingTime(s, 'quarry', 3)).toBe(Math.round(base * conservationMult(s)));
    expect(E.trainTime(s, 'ironclad', 10)).toBeGreaterThan(train);
    advance(s, s.now + STORM_ACTIVE_MS + HOUR);
    expect(s.troops).toEqual(troops);
    expect(JSON.stringify(s.plots)).toBe(plots);
    expect(lowHeat(s)).toBe(false); // the storm has passed
  });

  it('some Leviathans surge while it lasts, and recovery logs the rewards once', () => {
    const s = atStorm();
    const all = liveMonsters(s), surging = all.filter((m) => isSurgeSpawn(s, m.id));
    expect(surging.length).toBeGreaterThan(0);
    expect(surging.length).toBeLessThan(all.length / 2);
    scoreSurge(s); scoreSurge(s); scoreSurge(s);
    const gas = s.resources.ventgas, cells = stormOf(s).fuelCells;
    advance(s, s.now + STORM_ACTIVE_MS + 60_000);
    expect(all.some((m) => isSurgeSpawn(s, m.id))).toBe(false);
    expect(s.log.some((l) => /Recovery log: 3 surge targets/.test(l.text))).toBe(true);
    expect(stormOf(s).fuelCells).toBe(cells + 1);
    expect(s.resources.ventgas).toBeGreaterThan(gas);
    const logged = s.log.filter((l) => /has passed/.test(l.text)).length;
    advance(s, s.now + 10 * HOUR);
    expect(s.log.filter((l) => /has passed/.test(l.text)).length).toBe(logged);
  });

  it('Surge Supply packs are small, capped and carry no troops, heroes or stat boosts', () => {
    const packs = CATALOG.filter((k) => k.category === 'storm');
    expect(packs.map((k) => [k.sku, k.price.kind === 'real' ? k.price.usd : 0])).toEqual([['surge_overdrive_kit', 1.99], ['abyssal_fleet_supply', 4.99]]);
    for (const k of packs) {
      expect(k.limit).toBeTruthy();
      expect(k.grants.every((g) => ['fuelCells', 'batteryCells', 'batteryPacks', 'speedupMinutes'].includes(g.type))).toBe(true);
    }
  });
});
