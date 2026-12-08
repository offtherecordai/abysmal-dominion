import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import * as X from '../src/core/sublevel';
import { applyGrants } from '../src/core/grants';
import { deserialize, serialize } from '../src/core/save';
import { CHAPTERS } from '../src/data/content';
import { OPENS, hubScreen } from '../src/ui/trenchops';

const T0 = Date.UTC(2026, 11, 6, 12);

describe('honest odds on the stage card', () => {
  it('a pair of heroes is told it needs more power than a squad of three', () => {
    const s = newGame(T0);
    expect(X.squadUnits(s).length).toBe(2);
    expect(X.recommended(s, 4)).toBeGreaterThan(X.stagePower(4));
    expect(X.squadScale(3)).toBe(1);
  });
  it('win chance comes from test runs and rises with a stronger squad', () => {
    const s = newGame(T0);
    const weak = X.winChance(s, 6);
    expect(weak).toBeGreaterThanOrEqual(0); expect(weak).toBeLessThanOrEqual(1);
    for (const h of Object.values(s.heroes)) if (h) h.level = 30;
    expect(X.winChance(s, 6)).toBeGreaterThanOrEqual(weak);
    expect(X.winChance(s, 1)).toBe(1);
  });
});

describe('the third hero', () => {
  it('the Chapter 1 chest brings Orin into a free squad slot', () => {
    const s = newGame(T0);
    X.setFormation(s, X.formation(s));
    applyGrants(s, CHAPTERS[0].chest);
    expect(s.heroes.orin?.stars).toBe(1);
    expect(X.formation(s)).toContain('orin');
    expect(X.squadUnits(s).length).toBe(3);
  });
  it('a save that opened the chest before gets Orin once on load', () => {
    const s = newGame(T0); s.quests.chapter = 2;
    const back = deserialize(serialize(s))!;
    expect(back.heroes.orin?.stars).toBe(1);
    const again = deserialize(serialize(back))!;
    expect(Object.values(again.heroes).filter((h) => h?.id === 'orin').length).toBe(1);
  });
});

describe('the Depths grow by chapter', () => {
  it('chapter 1 shows later modes locked, with the chapter they open in', () => {
    const s = newGame(T0);
    const html = hubScreen(s, 'base');
    expect(html).toContain(`Opens in Chapter ${OPENS.dive}`);
    s.quests.chapter = OPENS.programs;
    expect(hubScreen(s, 'base')).not.toContain('to-locked');
  });
});
