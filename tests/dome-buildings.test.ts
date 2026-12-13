import { describe, expect, it } from 'vitest';
import { BUILDINGS } from '../src/data/buildings';
import { newGame } from '../src/core/state';
import * as E from '../src/core/economy';

describe('Crew, bay and bulkhead structures', () => {
  it('Mess Hall adds 1% to every resource building\'s output per level', () => {
    const s = newGame(3);
    s.plots.o1 = { building: 'quarry', level: 5 };
    const before = E.productionPerHour(s).obsidian;
    s.plots.p_messhall = { building: 'messhall', level: 10 };
    expect(E.productionPerHour(s).obsidian).toBeGreaterThan(before);
    expect(E.buildingBonus(s, 'messhall')).toBe(10);
  });

  it('Crew Quarters speed up construction', () => {
    const s = newGame(3);
    const t0 = E.buildingTime(s, 'kelpfarm', 6);
    s.plots.p_quarters = { building: 'quarters', level: 20 };
    expect(E.buildingTime(s, 'kelpfarm', 6)).toBeLessThan(t0);
  });

  it('Sickbay keeps crews working through the cold', () => {
    const s = newGame(3);
    s.plots.o1 = { building: 'quarry', level: 5 };
    s.thermal.integrity = 30;
    const cold = E.productionPerHour(s).obsidian;
    s.plots.p_sickbay = { building: 'sickbay', level: 10 }; // +20 integrity for output
    expect(E.productionPerHour(s).obsidian).toBeGreaterThan(cold);
  });

  it('each training bay speeds up only its own troops', () => {
    const s = newGame(3);
    const hg = E.trainTime(s, 'ironclad', 100), sp = E.trainTime(s, 'rifleman', 100), dv = E.trainTime(s, 'sapper', 100), go = E.trainTime(s, 'rally', 100);
    s.plots.p_hullbay = { building: 'hullbay', level: 10 };
    expect(E.trainTime(s, 'ironclad', 100)).toBeLessThan(hg);
    expect(E.trainTime(s, 'rifleman', 100)).toBe(sp);
    s.plots.p_spearbay = { building: 'spearbay', level: 10 };
    expect(E.trainTime(s, 'rifleman', 100)).toBeLessThan(sp);
    expect(E.trainTime(s, 'sapper', 100)).toBe(dv);
    s.plots.p_diverbay = { building: 'diverbay', level: 10 };
    expect(E.trainTime(s, 'sapper', 100)).toBeLessThan(dv);
    expect(E.trainTime(s, 'rally', 100)).toBe(go);
    s.plots.p_goliathbay = { building: 'goliathbay', level: 10 };
    expect(E.trainTime(s, 'rally', 100)).toBeLessThan(go);
  });

  it('names every structure without the retired words', () => {
    for (const b of Object.values(BUILDINGS)) expect(`${b.name} ${b.short} ${b.description}`).not.toMatch(/furnace|bathysphere|foundry|garrison/i);
    expect(BUILDINGS.archive.name).toBe('Naval Academy');
    expect(BUILDINGS.relicbeacon.name).toBe('Sonar Array');
    expect(BUILDINGS.subdock.name).toBe('Tactical Bridge');
    expect(BUILDINGS.hall.name).toBe('Covenant Hall');
  });
});
