import { nextSlot, weekIdxOf, weekLetter } from '../src/core/calendar';
import { describe, expect, it } from 'vitest';
import { runCommand } from '../src/core/commands';
import * as E from '../src/core/economy';
import { HOUR, newGame } from '../src/core/state';
import { STATE_LAUNCH } from '../src/core/stateage';
import {
  LOW_FUEL, OVERDRIVE, STORM_ACTIVE_MS, STORM_FORECAST_MS, STORM_MARCH_SLOW_PCT, conservationMult, isSurgeSpawn, lowHeat, overdriveOn, scoreSurge,
  stormDebugSet, stormInfo, stormOf,
} from '../src/core/storm';
import { advance } from '../src/core/tick';
import { STORM_BOSS_COUNT, defeatSpawn, liveMonsters } from '../src/core/spawns';
import { SEA_MONSTERS } from '../src/data/content';
import * as A from '../src/core/actions';
import { CATALOG } from '../src/monetization/catalog';
import { purchasesRemaining } from '../src/monetization/store';

/** A game whose clock sits exactly at the start of a storm cycle. */
// A storm in a grown state (Week 3+ of the State Age), when every storm boss rises with it.
const atStorm = (offset = 0) => { const t = nextSlot(STATE_LAUNCH + 21 * 24 * HOUR, 'storm').startAt + offset; const s = newGame(t - 1000); advance(s, t); return s; };

describe('Abyssal Pressure Storm', () => {
  it('the storm front covers Week A Saturdays (UTC): forecast (24h) → active (all day) → recovery', () => {
    const s = atStorm();
    expect([new Date(s.now).getUTCDay(), new Date(s.now).getUTCHours(), weekLetter(weekIdxOf(s.now))]).toEqual([6, 0, 'A']);
    expect(stormInfo(s)).toMatchObject({ phase: 'active', until: s.now + STORM_ACTIVE_MS });
    expect(stormInfo(s, s.now + STORM_ACTIVE_MS).phase).toBe('cooldown');
    const next = nextSlot(s.now, 'storm').startAt;
    expect(next - s.now).toBeGreaterThanOrEqual(14 * 24 * HOUR);
    expect(stormInfo(s, next - STORM_FORECAST_MS)).toMatchObject({ phase: 'forecast', until: next });
    expect(stormInfo(s, next).phase).toBe('active');
  });

  it('the playtest switch lands on each phase', () => {
    const s = newGame(1_700_000_000_000);
    for (const p of ['forecast', 'active', 'cooldown', 'active', 'forecast'] as const) { stormDebugSet(s, p); expect(stormInfo(s).phase).toBe(p); }
  });

  it('a forecast issues one free Core Fuel Cell; Overdrive needs a live storm and spends one', () => {
    const s = atStorm(-STORM_FORECAST_MS);
    expect(stormOf(s).fuelCells).toBe(1);
    expect(runCommand(s, { t: 'overdrive', a: [] }).ok).toBe(false); // only a forecast so far
    const calm = E.marchTravel(s, 1000);
    advance(s, s.now + STORM_FORECAST_MS);
    // High winds and violent currents: every march is 10% slower while the storm is overhead.
    const travel = E.marchTravel(s, 1000);
    expect(travel).toBe(Math.round(calm / (1 - STORM_MARCH_SLOW_PCT / 100)));
    const regen = () => { const c = { ...s, charge: 0 } as typeof s; E.accrue(c, 3000); return c.charge; };
    const slow = regen();
    expect(runCommand(s, { t: 'overdrive', a: [] }).ok).toBe(true);
    expect(stormOf(s).fuelCells).toBe(0);
    expect(overdriveOn(s)).toBe(true);
    expect(E.marchTravel(s, 1000)).toBe(Math.round(calm / ((1 + OVERDRIVE.marchPct / 100) * (1 - STORM_MARCH_SLOW_PCT / 100))));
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

  it('storm bosses exist only while the storm is overhead, and recovery logs the rewards once', () => {
    const calm = atStorm(-HOUR);
    expect(liveMonsters(calm).some((m) => m.storm !== undefined)).toBe(false);
    const s = atStorm(), normal = liveMonsters(calm).length;
    const bosses = () => liveMonsters(s).filter((m) => isSurgeSpawn(s, m.id));
    expect(bosses().length).toBe(STORM_BOSS_COUNT);
    expect(new Set(bosses().map((m) => m.def))).toEqual(new Set(SEA_MONSTERS.filter((d) => d.storm).map((d) => d.id)));
    expect(liveMonsters(s).length).toBe(normal + STORM_BOSS_COUNT); // extra spawns, not ordinary monsters re-marked
    // A beaten boss resurfaces while the storm lasts.
    defeatSpawn(s, bosses()[0].id); advance(s, s.now + 60_000);
    expect(bosses().length).toBe(STORM_BOSS_COUNT);
    scoreSurge(s); scoreSurge(s); scoreSurge(s);
    const gas = s.resources.ventgas, cells = stormOf(s).fuelCells;
    advance(s, s.now + STORM_ACTIVE_MS);
    expect(liveMonsters(s).some((m) => m.storm !== undefined)).toBe(false);
    expect(liveMonsters(s).length).toBeLessThanOrEqual(normal);
    expect(A.sendMarch(s, { type: 'monster', id: 'maw' }, { ironclad: 5, rifleman: 5, sapper: 5, rally: 0 }, []).ok).toBe(false);
    expect(s.log.some((l) => /Recovery log: 3 surge targets/.test(l.text))).toBe(true);
    expect(stormOf(s).fuelCells).toBe(cells + 1);
    expect(s.resources.ventgas).toBeGreaterThan(gas);
    const logged = s.log.filter((l) => /has passed/.test(l.text)).length;
    advance(s, s.now + 10 * HOUR);
    expect(s.log.filter((l) => /has passed/.test(l.text)).length).toBe(logged);
  });

  it('a storm boss can be hunted during the storm and fights with its ability', () => {
    const s = atStorm();
    s.troops = { ironclad: 400, rifleman: 400, sapper: 400, rally: 0 }; s.charge = 100;
    // A starter fleet (capacity 160) against a thinned-out Anemone, so the win path runs.
    const def = SEA_MONSTERS.find((d) => d.id === 'anemone')!, enemy = def.enemy;
    def.enemy = { ironclad: 10, rifleman: 5, sapper: 5, rally: 0 };
    const cells = stormOf(s).fuelCells;
    try {
      expect(A.sendMarch(s, { type: 'monster', id: 'anemone' }, { ironclad: 60, rifleman: 50, sapper: 50, rally: 0 }, [])).toEqual({ ok: true });
      advance(s, s.now + 20 * 60_000);
    } finally { def.enemy = enemy; }
    expect(s.log.some((l) => /The Iron-Trap Anemone slain/.test(l.text))).toBe(true);
    expect(stormOf(s).fuelCells).toBe(cells + 1);
    expect(stormOf(s).score).toBe(1);
    // Snare: a fleet it beats is held before it limps home.
    const weak = A.sendMarch(s, { type: 'monster', id: 'anemone' }, { ironclad: 2, rifleman: 0, sapper: 0, rally: 0 }, []);
    expect(weak.ok).toBe(true);
    advance(s, s.now + 20 * 60_000);
    expect(s.log.some((l) => /Snare: the fleet is held 5 minutes/.test(l.text))).toBe(true);
  });

  it('Surge Supply packs have no purchase caps and carry no troops, heroes or stat boosts', () => {
    const packs = CATALOG.filter((k) => k.category === 'storm');
    expect(packs.map((k) => [k.sku, k.price.kind === 'real' ? k.price.usd : 0])).toEqual([['surge_overdrive_kit', 1.99], ['abyssal_fleet_supply', 4.99]]);
    for (const k of packs) {
      expect(k.limit).toBeUndefined();
      const s = newGame(1_700_000_000_000);
      expect(purchasesRemaining(s, k)).toBe(Infinity);
      expect(k.grants.every((g) => ['fuelCells', 'batteryCells', 'batteryPacks', 'acceleratorMinutes'].includes(g.type))).toBe(true);
    }
  });
});
