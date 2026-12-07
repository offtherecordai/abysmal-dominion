import { describe, expect, it } from 'vitest';
import { gearTier, GEAR_MAX_LEVEL } from '../src/data/heroes';
import { enhanceGear, gearStats, masterGear, GEAR_FORGE_COST, gearStarCost, heroStats } from '../src/core/heroes';
import { runCommand } from '../src/core/commands';
import { newGame } from '../src/core/state';

const withHero = () => {
  const s = newGame(Date.now());
  s.heroes.korrath = { id: 'korrath', stars: 1, step: (1 - 1) * 5, level: 1, xp: 0, signatures: 0, skills: [1, 1, 1], gear: {} };
  s.resources.orichalcum = 1e9; s.resources.obsidian = 1e9; s.resources.ventgas = 1e9;
  return s;
};

describe('relic gear', () => {
  it('tiers change at +25, +50 and +75', () => {
    expect([1, 24, 25, 49, 50, 74, 75, 100].map(gearTier)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
  });
  it('forging costs Ore, Gas and Alloy, and enhancing stops at +100', () => {
    const s = withHero();
    expect(enhanceGear(s, 'korrath', 'exosuit')).toBe(1);
    expect(s.resources.orichalcum).toBe(1e9 - GEAR_FORGE_COST.orichalcum);
    expect(s.resources.obsidian).toBe(1e9 - GEAR_FORGE_COST.obsidian);
    expect(s.resources.ventgas).toBe(1e9 - GEAR_FORGE_COST.ventgas);
    expect(s.heroes.korrath.gear.exosuit).toEqual({ level: 1, stars: 0 });
    for (let i = 0; i < 20; i++) enhanceGear(s, 'korrath', 'exosuit', 10);
    expect(s.heroes.korrath.gear.exosuit!.level).toBe(GEAR_MAX_LEVEL);
    expect(enhanceGear(s, 'korrath', 'exosuit')).toBe(0);
  });
  it('stops when out of Abyssal Alloy', () => {
    const s = withHero();
    s.resources.orichalcum = GEAR_FORGE_COST.orichalcum + 10;
    expect(enhanceGear(s, 'korrath', 'helm', 10)).toBe(1);
  });
  it('mastery stars need the level and Pulse Filaments, and multiply stats', () => {
    const s = withHero();
    enhanceGear(s, 'korrath', 'harpoon', 10);
    expect(masterGear(s, 'korrath', 'harpoon')).toMatch(/\+20/);
    enhanceGear(s, 'korrath', 'harpoon', 10);
    expect(masterGear(s, 'korrath', 'harpoon')).toMatch(/Pulse Filament/);
    s.relicEssence = gearStarCost(0).filament;
    const before = gearStats('harpoon', s.heroes.korrath.gear.harpoon!).attack!;
    expect(masterGear(s, 'korrath', 'harpoon')).toBeNull();
    expect(s.relicEssence).toBe(0);
    expect(gearStats('harpoon', s.heroes.korrath.gear.harpoon!).attack!).toBeCloseTo(before * 1.2);
  });
  it('the four slots boost Submarine Attack, Hull Armor, March Speed and Sortie Power', () => {
    const s = withHero();
    for (const slot of ['helm', 'harpoon', 'exosuit', 'rebreather'] as const) enhanceGear(s, 'korrath', slot);
    const hs = heroStats(s.heroes.korrath);
    expect(hs.gear.attack).toBeGreaterThan(0);
    expect(hs.gear.armor).toBeGreaterThan(0);
    expect(hs.gear.speed).toBeGreaterThan(0);
    expect(hs.gear.sublevel).toBeGreaterThan(0);
  });
  it('pieces move through the Armory between heroes', () => {
    const s = withHero();
    s.heroes.rory = { ...s.heroes.rory!, stars: 1 };
    enhanceGear(s, 'korrath', 'helm', 5);
    expect(runCommand(s, { t: 'gearunequip', a: ['korrath', 'helm'] }).ok).toBe(true);
    expect(s.heroes.korrath.gear.helm).toBeUndefined();
    expect(s.armory).toHaveLength(1);
    expect(runCommand(s, { t: 'gearequip', a: ['rory', s.armory[0].id] }).ok).toBe(true);
    expect(s.heroes.rory!.gear.helm?.level).toBe(5);
    expect(s.armory).toHaveLength(0);
  });
  it('commands accept the old slot names', () => {
    const s = withHero();
    expect(runCommand(s, { t: 'gear', a: ['korrath', 'cuirass', 3] }).ok).toBe(true);
    expect(s.heroes.korrath.gear.exosuit?.level).toBe(3);
    expect(runCommand(s, { t: 'gear', a: ['korrath', 'boots'] }).ok).toBe(false);
  });
});
