import { describe, expect, it } from 'vitest';
import { cycleStart, fortnight, nextSlot, slotAt, slotsBetween, weekIdxOf, weekLetter } from '../src/core/calendar';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 1);

describe('event calendar', () => {
  it('runs at most one event a day, with Wednesday free and the Battle of the Abyss every Sunday', () => {
    for (let d = 0; d < 7 * 16; d++) {
      const t = T0 + d * DAY + 12 * 3_600_000, sl = slotAt(t), wd = new Date(t).getUTCDay();
      if (wd === 3) expect(sl).toBeNull();
      if (wd === 0) expect(sl?.kind).toBe('citadel');
      if (wd === 1 || wd === 2) expect(sl?.kind).toBe('mobilization');
      if (wd === 4 || wd === 5) expect(sl?.kind).toBe('trench_kill');
      if (wd === 6) {
        const want = weekLetter(weekIdxOf(t)) === 'A' ? 'storm' : 'throne_clash';
        expect(sl?.kind).toBe(want);
      }
    }
    const all = slotsBetween(T0, T0 + 90 * DAY);
    for (let i = 1; i < all.length; i++) expect(all[i].startAt).toBeGreaterThanOrEqual(all[i - 1].endAt);
  });
  it('alternates Storm and Conquest by week, and the Battle of the Abyss is weekly on Sunday', () => {
    const all = slotsBetween(T0, T0 + 365 * DAY);
    for (const s of all.filter((x) => new Date(x.startAt).getUTCDay() === 6)) expect(s.kind).toBe(s.week === 'A' ? 'storm' : 'throne_clash');
    const battles = all.filter((x) => x.kind === 'citadel');
    for (const b of battles) expect(new Date(b.startAt).getUTCDay()).toBe(0);
    expect(battles.length).toBeGreaterThanOrEqual(52);
    expect(new Date(nextSlot(T0, 'storm').startAt).getUTCDay()).toBe(6);
  });
  it('a fortnight starts on a Week A Monday and marks today', () => {
    const now = T0 + 9 * DAY + 5000, days = fortnight(now);
    expect(days).toHaveLength(14);
    expect(new Date(days[0].at).getUTCDay()).toBe(1);
    expect(days[0].week).toBe('A'); expect(days[7].week).toBe('B');
    expect(days.filter((d) => d.today)).toHaveLength(1);
    expect(cycleStart(now)).toBe(days[0].at);
    expect(days.filter((d) => !d.slot).length).toBe(2);
  });
});
