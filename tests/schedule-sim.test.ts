import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { joinCovenant } from '../src/core/covenant';
import { deserialize, serialize } from '../src/core/save';
import { slotAt, slotsBetween, weekIdxOf, weekLetter } from '../src/core/calendar';
import { eventWindows, newCommander } from '../src/core/progress';
import { stormInfo } from '../src/core/storm';
import { battleWindow, citadelStatus } from '../src/core/citadel';
import * as Su from '../src/core/systems/covenantSurge';
import { eventReminders, upcoming } from '../src/platform/notify';
import { COVENANTS } from '../src/data/covenant';

const HOUR = 3_600_000;
/** Monday 7 December 2026 (Week A): the run covers a storm Saturday, a Conquest Saturday and the weekly Sunday battles. */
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
    expect([...seen['2026-12-13']].sort()).toEqual(['citadel', 'rest']);
    expect([...seen['2026-12-12']]).toContain('storm');
    expect([...seen['2026-12-19']]).toContain('throne_clash');
    expect(Su.surge(s).history.length + (Su.surge(s).event ? 1 : 0)).toBeGreaterThanOrEqual(1);
    const back = deserialize(serialize(s))!;
    expect(Su.surge(back)).toEqual(Su.surge(s));
  });
});

/** Monday 15 February 2027 (Week A): a storm Saturday, a Conquest Saturday, and a Battle of the Abyss each Sunday. */
const FEB = Date.UTC(2027, 1, 15);

describe('a fortnight with the weekly Sunday battle', () => {
  it('Week A keeps its storm, Week B keeps its Conquest, both Sundays hold the Battle of the Abyss, and nothing overlaps', () => {
    expect(weekLetter(weekIdxOf(Date.UTC(2027, 1, 27)))).toBe('B');
    const s = commander(FEB);
    const byDay: Record<string, Set<string>> = {};
    let stormDone = false, battle = false, conquest = false;
    for (let t = FEB + HOUR; t < FEB + 14 * 24 * HOUR; t += HOUR) {
      advance(s, t);
      const live = eventWindows(s).filter((w) => w.active).map((w) => w.def.id as string);
      if (stormInfo(s).phase === 'active') live.push('storm');
      if (citadelStatus(s).phase === 'battle') { live.push('citadel'); battle = true; }
      if (live.includes('throne_clash')) conquest = true;
      expect(live.length).toBeLessThanOrEqual(1);
      (byDay[new Date(t).toISOString().slice(0, 10)] ??= new Set()).add(live[0] ?? 'rest');
      if (Su.surge(s).settled === Su.WAVES && Su.surge(s).event?.id.endsWith(`:${weekIdxOf(Date.UTC(2027, 1, 20))}`)) stormDone = true;
    }
    expect(stormDone).toBe(true);
    expect(battle).toBe(true);
    expect(conquest).toBe(true);
    expect([...byDay['2027-02-20']]).toEqual(['storm']);
    expect([...byDay['2027-02-27']]).toEqual(['throne_clash']);
    for (const d of ['2027-02-21', '2027-02-28']) expect([...byDay[d]].sort()).toEqual(['citadel', 'rest']);
    for (const d of ['2027-02-17', '2027-02-24']) expect([...byDay[d]]).toEqual(['rest']);
    // The next storm defense is two weeks after the last one, and appears a day before it.
    advance(s, Date.UTC(2027, 2, 5, 23));
    expect(Su.surge(s).event?.startAt).toBe(Date.UTC(2027, 2, 6, 20));
  });

  it('for two years, hour by hour, what is live always matches the calendar', () => {
    const s = newGame(Date.UTC(2026, 0, 1));
    let battles = 0, weekB4th = 0;
    for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2028, 0, 1); t += HOUR) {
      s.now = t;
      const sl = slotAt(t);
      const live = eventWindows(s).filter((w) => w.active).map((w) => w.def.id as string);
      if (stormInfo(s, t).phase === 'active') live.push('storm');
      const bw = battleWindow(s);
      if (bw.active) { live.push('citadel'); expect(sl?.kind).toBe('citadel'); }
      expect(live.length).toBeLessThanOrEqual(1);
      if (sl && sl.kind !== 'citadel') expect(live).toEqual([sl.kind]);
      if (!sl) expect(live).toEqual([]);
      if (bw.active && t === bw.startAt) { battles++; if (weekLetter(weekIdxOf(t)) === 'B') weekB4th++; }
    }
    expect(battles).toBe(104);
    expect(weekB4th).toBeGreaterThan(6);
    // Every calendar day has at most one slot starting on it.
    const starts = slotsBetween(Date.UTC(2026, 0, 1), Date.UTC(2028, 0, 1)).map((x) => new Date(x.startAt).toISOString().slice(0, 10));
    expect(new Set(starts).size).toBe(starts.length);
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
  it('remind of the Black Current, and a muted event stays quiet until switched back on', async () => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); }, clear: () => store.clear() };
    const { toggleReminder, reminderMuted } = await import('../src/platform/notify');
    const s = commander(Date.UTC(2026, 11, 12, 9));
    advance(s, s.now + 1000);
    expect(eventReminders(s).some((x) => x.title === 'The Black Current rises')).toBe(true);
    expect(toggleReminder('bc')).toBe(false); expect(reminderMuted('bc')).toBe(true);
    expect(eventReminders(s).some((x) => x.title === 'The Black Current rises')).toBe(false);
    expect(eventReminders(s).some((x) => x.title === 'Brass Tide has started')).toBe(true);
    expect(toggleReminder('bc')).toBe(true);
    expect(eventReminders(s).some((x) => x.title === 'The Black Current rises')).toBe(true);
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
