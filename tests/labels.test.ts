import { describe, expect, it } from 'vitest';
import { haTime } from '../src/ui/html';
import { grantLabel, grantText } from '../src/ui/common';

describe('reward labels read the same on every panel', () => {
  it('Hydro-Accelerator time is 15m, 1h, 1h 30m everywhere', () => {
    expect(haTime(15)).toBe('15m');
    expect(haTime(60)).toBe('1h');
    expect(haTime(90)).toBe('1h 30m');
    expect(grantText({ type: 'acceleratorMinutes', amount: 180 })).toBe('3h Hydro-Accelerators');
  });
  it('currencies carry their full names (and their own icons)', () => {
    expect(grantText({ type: 'pearls', amount: 3 })).toBe('3 Abyssal Pearls');
    expect(grantText({ type: 'pearls', amount: 1 })).toBe('1 Abyssal Pearl');
    expect(grantLabel({ type: 'pearls', amount: 3 })).toContain('class="prl"');
    expect(grantText({ type: 'crystals', amount: 300 })).toBe('300 Crystals');
    expect(grantText({ type: 'skillManuals', amount: 5 })).toBe('5 Skill Manuals');
    expect(grantText({ type: 'silverKeys', amount: 2 })).toMatch(/^2 .*Relay Beacons$/);
    expect(grantText({ type: 'tagDraw', rarity: 'rare', amount: 1 })).toMatch(/^1 \w+ BioTag$/);
  });
});
