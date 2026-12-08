import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { joinCovenant } from '../src/core/covenant';
import { deserialize, serialize } from '../src/core/save';
import { slotAt } from '../src/core/calendar';
import { eventWindows, newCommander } from '../src/core/progress';
import { stormInfo } from '../src/core/storm';
import { citadelStatus } from '../src/core/citadel';
import * as Su from '../src/core/systems/covenantSurge';
import { eventReminders, upcoming } from '../src/platform/notify';
import { COVENANTS } from '../src/data/covenant';

const HOUR = 3_600_000;
/** Monday 7 December 2026 (Week A): the run covers a storm Saturday, a Conquest Saturday and the 4th-Saturday battle. */
const MON = Date.UTC(2026, 11, 7);
function commander(t: number): GameState {
  const s = newGame(t);
  s.tutorial.done = true;
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = 8000;
  joinCovenant(s, COVENANTS[0].id);
  return s;
}

describe('three weeks of the calendar, played offline', () => {
  it('each day shows the right event, the storm defense runs on Week A Saturday, and the save survives', () => {
    const s = commander(MON);
    const seen: Record<string, Set<string>> = {};
    let stormRan = false, battleSeen = false;
    for (let t = MON + HOUR; t < MON + 21 * 24 * HOUR; t += 2 * HOUR) {
      advance(s, t);
      const day = new Date(t).toISOString().slice(0, 10);
      const live = eventWindows(s).filter((w) => w.active).map((w) => w.def.id as string);
      if (stormInfo(s).phase === 'active') live.push('storm');
      if (citadelStatus(s).phase === 'battle') { live.push('citadel'); battleSeen = true; }
      (seen[day] ??= new Set()).add(live.join('+') || 'rest');
      // Never two events at once.
      expect(live.length).toBeLessThanOrEqual(1);
      const sl = slotAt(t);
      if (sl && sl.kind !== 'citadel') expect(live).toEqual([sl.kind]);
      if (Su.surge(s).settled === Su.WAVES) stormRan = true;
    }
    expect(stormRan).toBe(true);
    expect(battleSeen).toBe(true);
    expect([...seen['2026-12-09']]).toEqual(['rest']);
    expect([...seen['2026-12-13']]).toEqual(['rest']);
    expect([...seen['2026-12-12']]).toContain('storm');
    expect([...seen['2026-12-19']]).toContain('throne_clash');
    expect(Su.surge(s).history.length + (Su.surge(s).event ? 1 : 0)).toBeGreaterThanOrEqual(1);
    const back = deserialize(serialize(s))!;
    expect(Su.surge(back)).toEqual(Su.surge(s));
  });
});

describe('reminders', () => {
  it('warn 15 minutes before the storm waves, when they land, and when each event opens', () => {
    const s = commander(Date.UTC(2026, 11, 12, 9));
    advance(s, s.now + 1000);
    const ev = Su.surge(s).event!;
    const r = eventReminders(s);
    expect(r.find((x) => x.tag.startsWith('sd-15'))!.at).toBe(ev.startAt - 15 * 60_000);
    expect(r.find((x) => x.tag.startsWith('sd-0'))!.at).toBe(ev.startAt);
    expect(r.some((x) => x.title === 'Brass Tide has started' && x.at === Date.UTC(2026, 11, 14))).toBe(true);
    expect(upcoming(s).some((x) => x.tag.startsWith('sd-15'))).toBe(true);
  });
  it('an officer locking a new time moves the reminder and writes it in the log', () => {
    const s = commander(Date.UTC(2026, 11, 12, 9));
    advance(s, s.now + 1000);
    const ev = Su.surge(s).event!, at = Date.UTC(2026, 11, 12, 14);
    Su.beginEvent(s, { ...ev, startAt: at, by: 'Officer Rook', auto: undefined });
    expect(eventReminders(s).find((x) => x.tag.startsWith('sd-15'))!.at).toBe(at - 15 * 60_000);
    expect(JSON.stringify(s.log.slice(0, 3))).toContain('Officer Rook scheduled the storm defense for 14:00 UTC');
  });
  it('no storm reminder without a Covenant', () => {
    const s = newGame(Date.UTC(2026, 11, 12, 9));
    advance(s, s.now + 1000);
    expect(eventReminders(s).some((x) => x.tag.startsWith('sd-'))).toBe(false);
  });
});

describe('new commanders', () => {
  it('count as new for chapter 1 and the first 45 minutes only', () => {
    const s = newGame(MON);
    expect(newCommander(s)).toBe(true);
    s.now = MON + 46 * 60_000;
    expect(newCommander(s)).toBe(false);
  });
});
