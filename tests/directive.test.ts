import { describe, expect, it } from 'vitest';
import { DAY, newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import * as Dr from '../src/core/systems/trenchDirective';
import { applyGrants } from '../src/core/grants';
import { COLLECTION, KEY, handleLoad, setupLeaderboards } from '../server/src/game';
import { cycleBoard, dayBoard, handleDirectiveBoard } from '../server/src/directive';
import { FakeNakama, ctxFor } from './fakeNakama';

// Start on a phase-0 day so each test knows which phase is live.
const D0 = Math.ceil(Date.UTC(2026, 11, 6) / DAY / 5) * 5;
const T0 = D0 * DAY + 9 * 3_600_000;
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
function game(): GameState { const s = newGame(T0); advance(s, T0); return s; }

describe('5-Day Trench Directive', () => {
  it('five phases rotate at 00:00 UTC over a 5-day cycle', () => {
    expect(Dr.phaseOf(D0)).toBe(0);
    expect([1, 2, 3, 4, 5].map((k) => Dr.phaseOf(D0 + k))).toEqual([1, 2, 3, 4, 0]);
    expect(Dr.cycleOf(D0 + 4)).toBe(Dr.cycleOf(D0));
    expect(Dr.cycleOf(D0 + 5)).toBe(Dr.cycleOf(D0) + 1);
  });

  it('phase 1 scores Dome work and Hydro-Accelerators; other kinds of progress do not count today', () => {
    const s = game();
    expect(Dr.directive(s).today).toBe(0);
    s.plots['p_dome'].level += 2;
    s.stats.troopsTrained += 500; // a phase-3 kind: ignored today
    advance(s, s.now + 1000);
    expect(Dr.directive(s).today).toBe(40);
    // Hydro-Accelerator minutes a command spends count at 2 points each.
    s.acceleratorMinutes = 100;
    const snap = Dr.spendSnap(s);
    s.acceleratorMinutes = 40;
    Dr.noteSpend(s, snap);
    expect(Dr.directive(s).today).toBe(40 + 60 * 2);
  });

  it('spending Bio-Signatures and Combat Manuals scores on the roster day', () => {
    const s = game();
    advance(s, (D0 + 1) * DAY + 1000);
    expect(Dr.phaseOf(Math.floor(s.now / DAY))).toBe(1);
    s.universalSignatures = 0;
    s.heroes.gideon = { id: 'gideon', stars: 1, step: (1 - 1) * 5, level: 1, xp: 0, signatures: 30, skills: [1, 1, 1], gear: {} };
    const snap2 = Dr.spendSnap(s);
    s.heroes.gideon.signatures = 0;
    Dr.noteSpend(s, snap2);
    expect(Dr.directive(s).today).toBe(30 * 4);
  });

  it('three supply pods per day, claimed once each once their points are reached', () => {
    const s = game();
    expect(run(s, 'dirpod', 0).reason).toMatch(/Directive Points/);
    s.plots['p_dome'].level += 10; advance(s, s.now + 1000); // 200 pts
    const am = s.acceleratorMinutes;
    expect(run(s, 'dirpod', 0).ok).toBe(true);
    expect(s.acceleratorMinutes).toBe(am + 30);
    expect(run(s, 'dirpod', 0).reason).toMatch(/Already/);
    expect(run(s, 'dirpod', 1).reason).toMatch(/500/);
    advance(s, (D0 + 1) * DAY + 1);
    expect(Dr.directive(s).pods).toEqual([]);
  });

  it('a finished day and cycle are kept for their payout, then mailed once (offline rival field)', () => {
    const s = game();
    s.plots['p_dome'].level += 60; advance(s, s.now + 1000); // 1200 pts on day 1
    const day0 = Dr.directive(s).today;
    expect(day0).toBe(1200);
    advance(s, (D0 + 1) * DAY + 5);
    expect(Dr.directive(s).owedDays).toEqual([{ day: D0, score: 1200 }]);
    expect(Dr.directive(s).scores[0]).toBe(1200);
    expect(run(s, 'dirsettle').ok).toBe(true);
    expect(s.inbox?.some((m) => m.id === `dir-day-${D0}`)).toBe(true);
    run(s, 'dirsettle');
    expect(s.inbox?.filter((m) => m.id === `dir-day-${D0}`)).toHaveLength(1);
    advance(s, (D0 + 5) * DAY + 5);
    expect(Dr.directive(s).owedCycles).toEqual([{ cycle: Dr.cycleOf(D0), total: 1200 }]);
    run(s, 'dirsettle');
    const m = s.inbox!.find((x) => x.id === `dir-cycle-${Dr.cycleOf(D0)}`)!;
    expect(m.grants.some((g) => g.type === 'pearls')).toBe(true);
    expect(Dr.directive(s).scores).toEqual([0, 0, 0, 0, 0]);
    const c = deserialize(serialize(s))!;
    expect(Dr.directive(c)).toEqual(Dr.directive(s));
  });

  it('the cycle reward table: mythic Bio-Signatures and Pearls, and the Directive Vanguard frame for the top ten', () => {
    const g1 = Dr.cyclePayout(10, 1, 5000), g50 = Dr.cyclePayout(10, 50, 5000);
    expect(g1.some((g) => g.type === 'frame' && g.id === 'directive')).toBe(true);
    expect(g50.some((g) => g.type === 'frame')).toBe(false);
    expect(g1.some((g) => g.type === 'bioSignatures')).toBe(true);
    const s = game();
    applyGrants(s, g1);
    expect(s.badges.owned).toContain('directive');
    expect(s.ops.dive.pearls).toBeGreaterThanOrEqual(300);
  });
});

describe('Trench Directive on the game server', () => {
  const A = 'aaaaaaaa-0000-4000-8000-0000000000a1', B = 'bbbbbbbb-0000-4000-8000-0000000000b2';
  it('publishes today and the cycle to real boards, and mails the finished day by real rank', () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, { info() {}, debug() {}, warn() {}, error() {} } as unknown as nkruntime.Logger);
    let t = T0; const now = () => t;
    for (const id of [A, B]) handleLoad(ctxFor(id), nk, now);
    const bump = (id: string, lv: number) => {
      const k = `${id}/${COLLECTION}/${KEY}`, o = nk.storage.get(k)!;
      const s = deserialize(JSON.stringify(o.value))!; s.plots['p_dome'].level += lv;
      nk.storage.set(k, { value: JSON.parse(serialize(s)), version: o.version + 'x' });
    };
    bump(A, 5); bump(B, 10);
    for (const id of [A, B]) handleLoad(ctxFor(id), nk, now);
    const board = handleDirectiveBoard(ctxFor(A), nk, now);
    expect(board.day.map((r) => r.score)).toEqual([200, 100]);
    expect(board.you.day).toBe(2);
    expect(nk.leaderboardRecordsList(cycleBoard(Dr.cycleOf(D0)), null, 10).records?.length).toBe(2);
    t = (D0 + 1) * DAY + 1000;
    const a = handleLoad(ctxFor(A), nk, now).state;
    expect(a.inbox?.find((m) => m.id === `dir-day-${D0}`)?.title).toMatch(/#2/);
    expect(dayBoard(D0)).toBe(`directive_d${D0}`);
  });
});
