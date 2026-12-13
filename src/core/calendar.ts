/**
 * The event calendar: one shared two-week rotation on the UTC clock, so every commander on a server sees the same
 * events on the same days. At most one event runs on any day.
 *
 *   Mon-Tue   Brass Tide (48h)                build, research, commission subs
 *   Wed       rest
 *   Thu-Fri   Trench Kill Event (48h)         Leviathans, Krakens, rival subs
 *   Sat       Week A: Abyssal Pressure Storm  Covenant 20-wave defense
 *             Week B: Trench Conquest         vents, ruins, rallies
 *   Sun       the Battle of the Abyss         weekly Sunken Citadel territory battle (since Dec 2026; it was monthly)
 *
 * Weeks count from Monday 5 January 1970; even weeks are Week A.
 */
const HOUR = 3_600_000, DAY = 24 * HOUR, WEEK = 7 * DAY;
/** Monday 1970-01-05 00:00 UTC. */
const MONDAY0 = 4 * DAY;

export type CalKind = 'mobilization' | 'trench_kill' | 'storm' | 'throne_clash' | 'citadel';
export interface CalSlot { kind: CalKind; startAt: number; endAt: number; week: 'A' | 'B'; weekIdx: number }

export const weekIdxOf = (t: number) => Math.floor((t - MONDAY0) / WEEK);
export const weekStart = (idx: number) => MONDAY0 + idx * WEEK;
export const weekLetter = (idx: number): 'A' | 'B' => (((idx % 2) + 2) % 2 === 0 ? 'A' : 'B');
/** The fourth Saturday of a month always falls on the 22nd-28th. */
export const isFourthSaturday = (t: number) => { const d = new Date(t); return d.getUTCDay() === 6 && d.getUTCDate() >= 22 && d.getUTCDate() <= 28; };

/** The four slots of one week, in order. */
export function weekSlots(idx: number): CalSlot[] {
  const mon = weekStart(idx), week = weekLetter(idx), sat = mon + 5 * DAY;
  const satKind: CalKind = week === 'A' ? 'storm' : 'throne_clash';
  return [
    { kind: 'mobilization', startAt: mon, endAt: mon + 2 * DAY, week, weekIdx: idx },
    { kind: 'trench_kill', startAt: mon + 3 * DAY, endAt: mon + 5 * DAY, week, weekIdx: idx },
    { kind: satKind, startAt: sat, endAt: sat + DAY, week, weekIdx: idx },
    { kind: 'citadel', startAt: sat + DAY, endAt: sat + 2 * DAY, week, weekIdx: idx },
  ];
}
/** Every slot that overlaps [from, to). */
export function slotsBetween(from: number, to: number): CalSlot[] {
  const out: CalSlot[] = [];
  for (let w = weekIdxOf(from); weekStart(w) < to; w++) for (const sl of weekSlots(w)) if (sl.endAt > from && sl.startAt < to) out.push(sl);
  return out;
}
/** The slot running at t, if any (null on rest days). */
export const slotAt = (t: number): CalSlot | null => weekSlots(weekIdxOf(t)).find((sl) => t >= sl.startAt && t < sl.endAt) ?? null;
/** The first slot that starts after t (optionally of one kind). Searches a year ahead. */
export function nextSlot(t: number, kind?: CalKind): CalSlot {
  for (let w = weekIdxOf(t); w < weekIdxOf(t) + 54; w++) for (const sl of weekSlots(w)) if (sl.startAt > t && (!kind || sl.kind === kind)) return sl;
  throw new Error(`no ${kind ?? 'event'} within a year`);
}
/** The slot of a kind running at t, or else the next one. */
export function currentOrNext(t: number, kind: CalKind): CalSlot {
  const cur = slotAt(t);
  return cur && cur.kind === kind ? cur : nextSlot(t, kind);
}
/** Monday 00:00 UTC of the Week A that starts the two-week cycle t falls in. */
export const cycleStart = (t: number) => { const w = weekIdxOf(t); return weekStart(weekLetter(w) === 'A' ? w : w - 1); };
/** One calendar day for the schedule screen: the slot covering it (null on a rest day). */
export interface CalDay { at: number; week: 'A' | 'B'; slot: CalSlot | null; today: boolean }
export function fortnight(t: number): CalDay[] {
  const start = cycleStart(t), dayNow = Math.floor(t / DAY);
  return Array.from({ length: 14 }, (_, i) => {
    const at = start + i * DAY;
    return { at, week: weekLetter(weekIdxOf(at)), slot: slotAt(at + HOUR), today: Math.floor(at / DAY) === dayNow };
  });
}
/** The latest slot of a kind that started at or before t. Searches a year back. */
export function prevSlot(t: number, kind: CalKind): CalSlot | null {
  for (let w = weekIdxOf(t); w > weekIdxOf(t) - 54; w--) for (const sl of [...weekSlots(w)].reverse()) if (sl.startAt <= t && sl.kind === kind) return sl;
  return null;
}
