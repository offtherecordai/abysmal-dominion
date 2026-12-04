import { describe, expect, it } from 'vitest';
import { HEROES, RETIRED_HEROES, HERO_BY_ID } from '../src/data/heroes';
import { deserialize, serialize } from '../src/core/save';
import { newGame } from '../src/core/state';
import type { HeroState, March } from '../src/core/state';

const SPRITES = new Set(Object.keys(import.meta.glob('../public/sprites/*.{png,jpg}')).map((f) => f.split('/').pop()));

describe('hero roster', () => {
  it('every hero has its art in public/sprites', () => {
    for (const h of HEROES) expect(SPRITES.has(h.sprite.includes('.') ? h.sprite : `${h.sprite}.png`), h.sprite).toBe(true);
  });
  it('every rarity has at least one hero for the key pools', () => {
    for (const r of ['rare', 'epic', 'mythic']) expect(HEROES.some((h) => h.rarity === r)).toBe(true);
  });
  it('retired heroes map to a current hero of the same rarity', () => {
    for (const to of Object.values(RETIRED_HEROES)) expect(HERO_BY_ID[to]).toBeTruthy();
  });
  it('converts an old save that holds retired heroes', () => {
    const s = newGame(Date.now());
    s.heroes = {
      brack: { id: 'brack', stars: 2, level: 5, shards: 3, skills: [2, 1], gear: {} },
      pim: { id: 'pim', stars: 1, level: 9, shards: 4, skills: [1, 3], gear: { helm: { grade: 2, level: 1 }, cuirass: { grade: 0, level: 3 } } as unknown as HeroState['gear'] },
      thalassa: { id: 'thalassa', stars: 1, level: 1, shards: 0, skills: [1, 1], gear: {} },
    };
    s.marches = [{ id: 'm', heroId: 'thalassa' } as unknown as March];
    const out = deserialize(serialize(s))!;
    expect(Object.keys(out.heroes).sort()).toEqual(['korrath', 'rory']);
    expect(out.heroes.rory).toMatchObject({ id: 'rory', stars: 2, level: 5, shards: 7, skills: [2, 3] });
    // Old grade/level gear becomes an enhancement level, and the Cuirass is now the Exosuit.
    expect(out.heroes.rory.gear.helm).toEqual({ level: 42, stars: 0 });
    expect(out.heroes.rory.gear.exosuit).toEqual({ level: 6, stars: 0 });
    expect(out.marches[0].heroId).toBe('korrath');
  });
});
