import { describe, expect, it } from 'vitest';
import { ERAS, eraCap, eraIndex, eraLock, setEraStarts } from '../src/core/eras';
import { STATE_LAUNCH } from '../src/core/stateage';
import { newGame } from '../src/core/state';
import { runCommand } from '../src/core/commands';
import * as Nv from '../src/core/minigames/navigator';

const DAY = 86_400_000, day = (n: number) => STATE_LAUNCH + (n - 1) * DAY + 3_600_000;

describe('Trench Eras (long-term schedule)', () => {
  it('follows the directive’s days by default', () => {
    setEraStarts(null);
    expect(ERAS.map((e) => e.from)).toEqual([1, 8, 31, 61, 91, 181]);
    expect(eraIndex(day(1))).toBe(0); expect(eraIndex(day(8))).toBe(1); expect(eraIndex(day(45))).toBe(2); expect(eraIndex(day(200))).toBe(5);
  });
  it('higher pilot-game tiers open with the eras, and the rules refuse them before', () => {
    setEraStarts(null);
    expect(eraCap('nav', day(2))).toBe(4);
    expect(eraLock('nav', 5, day(2))).toEqual({ era: 'Expansion', day: 8 });
    expect(eraLock('nav', 5, day(9))).toBeNull();
    const s = newGame(day(2), 3);
    Nv.nav(s).cleared = 9;
    const r = runCommand(s, { t: 'navstart', a: [5] });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/Expansion/);
    expect(runCommand(s, { t: 'navstart', a: [4] }).ok).toBe(true);
  });
  it('the schedule can be moved from the server config; a bad config falls back to the defaults', () => {
    setEraStarts([1, 3, 5, 7, 9, 11]);
    expect(eraIndex(day(4))).toBe(1);
    setEraStarts([1, 3, 2, 7, 9, 11]); // not increasing
    expect(eraIndex(day(4))).toBe(0);
    setEraStarts(null);
  });
});
