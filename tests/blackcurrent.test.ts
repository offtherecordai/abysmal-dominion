import { describe, expect, it } from 'vitest';
import * as B from '../src/core/blackcurrent';
import { newGame } from '../src/core/state';
import { runCommand } from '../src/core/commands';
import { handleLeaderboard, handleLoad, setupLeaderboards, transact } from '../server/src/game';
import { FakeNakama, ctxFor } from './fakeNakama';

const logger = { info() {}, warn() {}, error() {}, debug() {} };
const TUE = B.bcWindow(1_700_000_000_000).startAt + 3_600_000;

describe('The Black Current', () => {
  it('runs Tuesday to Thursday; its heading and strength are the same for everyone and shift every four hours', () => {
    const w = B.bcWindow(TUE);
    expect(w.live).toBe(true);
    expect(w.endAt - w.startAt).toBe(2 * 86_400_000);
    expect(B.field(TUE)).toEqual(B.field(TUE + 60_000));
    expect(B.field(TUE).slot).not.toBe(B.field(TUE + B.BC_SHIFT).slot);
    expect(B.bcWindow(w.endAt + 1).live).toBe(false);
  });
  it('bands cover part of the Trench; sailing with the current is faster, against it slower (within 30%)', () => {
    let inside = 0;
    for (let x = 0; x < 4000; x += 50) if (B.inCurrent(x, 1234, TUE)) inside++;
    expect(inside).toBeGreaterThan(5); expect(inside).toBeLessThan(80);
    const f = B.field(TUE), dx = Math.cos(f.angle) * 1000, dy = Math.sin(f.angle) * 1000;
    const withIt = B.travelFactor(0, 0, dx, dy, TUE), against = B.travelFactor(0, 0, -dx, -dy, TUE);
    expect(withIt).toBeLessThan(1); expect(against).toBeGreaterThan(1);
    expect(withIt).toBeGreaterThanOrEqual(0.69); expect(against).toBeLessThanOrEqual(1.44);
    expect(B.travelFactor(0, 0, dx, dy, B.bcWindow(TUE).endAt + 1)).toBe(1);
  });
  it('a haul from a band scores double and pays the band bonus; milestones are claimed once', () => {
    const s = newGame(TUE, 5);
    let bx = 0; for (; bx < 4000; bx += 10) if (B.inCurrent(bx, 500, TUE)) break;
    let ox = 0; for (; ox < 4000; ox += 10) if (!B.inCurrent(ox, 500, TUE)) break;
    const ore = s.resources.obsidian;
    expect(B.creditDredge(s, 10_000, 'obsidian', bx, 500, TUE)).toEqual({ pts: 20_000, bonus: 5000 });
    expect(s.resources.obsidian).toBe(ore + 5000);
    expect(B.creditDredge(s, 10_000, 'obsidian', ox, 500, TUE).pts).toBe(10_000);
    expect(B.bc(s).pts).toBe(30_000);
    expect(runCommand(s, { t: 'bcclaim', a: [0] }).ok).toBe(true);
    expect(runCommand(s, { t: 'bcclaim', a: [0] }).ok).toBe(false);
    expect(runCommand(s, { t: 'bcclaim', a: [2] }).ok).toBe(false);
  });
  it('the server posts points to the Trench board and pays ranks once the event is over', () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    let t = TUE; const now = () => t;
    const A = 'aaaaaaaa-0000-4000-8000-000000000001', Bb = 'bbbbbbbb-0000-4000-8000-000000000002';
    for (const [u, pts] of [[A, 90_000], [Bb, 40_000]] as const) {
      handleLoad(ctxFor(u), nk, now);
      transact(nk, ctxFor(u), now, (s) => { B.bc(s).pts = pts; }, logger);
      handleLoad(ctxFor(u), nk, now);
    }
    const week = B.bcWindow(TUE).week;
    expect(handleLeaderboard(ctxFor(A), nk, JSON.stringify({ board: B.bcBoard(week) })).rows.map((r) => r.value)).toEqual([90_000, 40_000]);
    t = B.bcWindow(TUE).endAt + 3_600_000;
    const c0 = handleLoad(ctxFor(A), nk, now).state.crystals;
    const c1 = handleLoad(ctxFor(A), nk, now).state.crystals;
    expect(c1).toBe(c0); // paid once (on the first load after the event)
    expect(handleLoad(ctxFor(A), nk, now).state.blackCurrent!.paidWeeks).toContain(week);
  });
});
