import { describe, expect, it } from 'vitest';
import { BANNED, rot13 } from './banned';
import { newGame } from '../src/core/state';
import { deserialize, serialize } from '../src/core/save';
import { hasRetiredNames, modernizeSaveText } from '../src/core/legacy';

const T0 = Date.UTC(2026, 0, 5, 12);

describe('saves written with the retired names', () => {
  it('load into the new keys with their values intact', () => {
    const s = newGame(T0);
    s.crystals = 4321;
    s.crucible.rating = 1777;
    s.sublevel.stage = 12;
    const old = serialize(s)
      .replace('"crystals":4321', `"${rot13('trzf')}":4321`)
      .replace('"crucible":', `"${rot13('neran')}":`)
      .replace('"sublevel":', `"${rot13('rkcrqvgvba')}":`)
      .replaceAll('p_magmacore', `p_${rot13('boryvfx')}`);
    expect(hasRetiredNames(old)).toBe(true);
    const back = deserialize(old)!;
    expect(back.crystals).toBe(4321);
    expect(back.crucible.rating).toBe(1777);
    expect(back.sublevel.stage).toBe(12);
    const lower = serialize(back).toLowerCase();
    for (const w of BANNED) expect(lower.includes(w), 'retired word survived').toBe(false);
  });

  it('leaves a modern save untouched', () => {
    const text = serialize(newGame(T0));
    expect(hasRetiredNames(text)).toBe(false);
    expect(modernizeSaveText(text)).toBe(text);
  });
});
