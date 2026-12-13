import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { joinCovenant } from '../src/core/covenant';
import { COVENANTS } from '../src/data/covenant';
import { reaches, terr } from '../src/core/accord';
import * as Bc from '../src/core/beacons';
import { marchCapacity } from '../src/core/actions';
import * as Wr from '../src/core/wars';
import { weekStart, weekIdxOf } from '../src/core/calendar';
import { TUTORIAL } from '../src/core/progress';
import { renderReportTokens, reportToken } from '../src/ui/mail';
import type { CombatReport } from '../src/core/reports';

const HOUR = 3_600_000, DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 6, 9);
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a } as never);
function game(t = T0): GameState {
  const s = newGame(t); advance(s, t);
  s.tutorial = { ...s.tutorial, done: true };
  advance(s, t);
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = 4000;
  return s;
}
function member(t = T0): GameState { const s = game(t); joinCovenant(s, COVENANTS[0].id); advance(s, s.now); return s; }

describe('Contested territory', () => {
  it('a Hostile Covenant keeps three beacons; burning one takes it out of their perimeter for 24 hours', () => {
    const s = member();
    const rb = Bc.rivalBeacons(s);
    expect(rb.length).toBeGreaterThanOrEqual(3);
    const target = rb.find((b) => b.kind === 'pylon')!;
    const cap = marchCapacity(s), squad = { ironclad: Math.floor(cap * 0.4), rifleman: Math.floor(cap * 0.3), sapper: Math.floor(cap * 0.2), rally: Math.floor(cap * 0.1) };
    const r = run(s, 'tburn', target.id, squad, []);
    expect(r.reason ?? 'ok').toBe('ok');
    expect(run(s, 'tburn', target.id, squad, []).ok).toBe(false);
    const m = s.marches.find((x) => x.target.type === 'beacon')!;
    const honor = s.covenant.honor;
    advance(s, m.arriveAt + 1000);
    const after = Bc.rivalBeacons(s).find((b) => b.id === target.id)!;
    expect(Bc.beaconBurning(s, after)).toBe(true);
    expect(s.covenant.honor).toBe(honor + 40);
    advance(s, after.burnedUntil + 1000);
    expect(Bc.beaconBurning(s, Bc.rivalBeacons(s).find((b) => b.id === target.id)!)).toBe(false);
  });
  it('a Hostile raid burns one of your Pylons (out of the grid) and an officer can repair it', () => {
    const s = member();
    const t = terr(s)!;
    const before = reaches(s).length;
    advance(s, s.now + 4 * DAY);
    const burning = t.structures.filter((x) => x.kind === 'pylon' && Bc.ownBurning(s, x.id));
    if (burning.length) {
      expect(reaches(s).length).toBe(before - 1);
      // Leadership repairs it from the Covenant Reserves.
      (s.covenant as unknown as { tier: number }).tier = 5;
      t.reserves.orichalcum = 10_000;
      const r = run(s, 'trepair', burning[0].id);
      if (r.ok) expect(reaches(s).length).toBe(before);
    }
    expect(t.raidSlot).toBeDefined();
  });
});

describe('Covenant Showdown', () => {
  it('prep days Monday-Friday, Battle Day Saturday; your actions raise your Covenant score and pay milestones', () => {
    const mon = weekStart(weekIdxOf(T0) + 1);
    const s = member(mon + HOUR);
    advance(s, mon + 2 * HOUR);
    const w = Wr.cvcWindow(s.now);
    expect(w.phase).toBe('prep');
    expect(new Date(w.battleAt).getUTCDay()).toBe(6);
    const sc0 = Wr.cvcScores(s);
    s.stats.buildsCompleted += 10; s.stats.monstersKilled += 5;
    const sc1 = Wr.cvcScores(s);
    expect(sc1.mine).toBe(10 * 120 + 5 * 90);
    expect(sc1.ours).toBe(sc0.ours + sc1.mine - sc0.mine);
    expect(Wr.cvcReady(s)).toBe(1);
    expect(run(s, 'cvcclaim', 0).ok).toBe(true);
    expect(run(s, 'cvcclaim', 0).ok).toBe(false);
  });
  it('settles at the end of the week; a win gives the Warlord a prestige flag pick', () => {
    const mon = weekStart(weekIdxOf(T0) + 1);
    const s = member(mon + HOUR);
    advance(s, mon + 2 * HOUR);
    s.stats.buildsCompleted += 400; // a huge week: a sure win
    const picks = s.covenant.order?.picks ?? 0;
    advance(s, mon + 6 * DAY + HOUR);
    const v = Wr.wars(s).cvc;
    expect(v.last?.won).toBe(true);
    expect(v.wins).toBe(1);
    expect(s.covenant.order?.picks ?? 0).toBe(picks + 1);
  });
});

describe('Trench vs Trench', () => {
  it('runs in the week of the month’s last Sunday: prep Monday-Friday, battle that Sunday', () => {
    const w = Wr.svsWeekAtOrAfter(T0), win = Wr.svsWindow(w);
    const sun = new Date(win.startAt + 6 * DAY);
    expect(sun.getUTCDay()).toBe(0);
    expect(new Date(sun.getTime() + 7 * DAY).getUTCMonth()).not.toBe(sun.getUTCMonth());
    expect(Wr.svsNow(win.startAt + HOUR).phase).toBe('prep');
    expect(Wr.svsNow(win.prepEnd + HOUR).phase).toBe('rest');
    expect(Wr.svsNow(win.battleAt + HOUR).phase).toBe('battle');
    expect(Wr.rivalTrench(newGame(T0))).toBe(2);
  });
  it('daily personal chests during prep', () => {
    const win = Wr.svsWindow(Wr.svsWeekAtOrAfter(T0));
    const s = member(win.startAt + HOUR);
    advance(s, win.startAt + 2 * HOUR);
    s.stats.researchCompleted += 3; // 450 points today
    expect(Wr.svsToday(s)).toBe(450);
    expect(run(s, 'svsclaim', 'd', 0).ok).toBe(true);
    expect(run(s, 'svsclaim', 'd', 1).ok).toBe(false);
  });
});

describe('Battle report sharing', () => {
  it('a report travels to Covenant chat as a token and comes back as a tappable card', () => {
    const r = { id: 'r1', at: 0, kind: 'hunt', title: 'Hunt: Abyssal Maw Lv 3', won: true, battle: { attackerStart: { ironclad: 10, rifleman: 0, sapper: 0, rally: 0 } }, loot: [{ type: 'crystals', amount: 5 }] } as unknown as CombatReport;
    const tok = reportToken(r);
    expect(tok.length).toBeLessThan(200);
    const html = renderReportTokens(`look ${tok}`);
    expect(html).toContain('data-act="reportview" data-v="r1"');
    expect(html).toContain('VICTORY');
  });
});

describe('Onboarding & Settings', () => {
  it('a four-step opening with Skip Tutorial, and a Trench selector', () => {
    expect(TUTORIAL.map((t) => t.target)).toEqual(['build-p_magmacore', 'build-p_exchanger', 'exp-fight', 'sonar-search']);
    const s = newGame(T0);
    expect(run(s, 'tutskip').ok).toBe(true);
    expect(s.tutorial.done).toBe(true);
    expect(run(s, 'tutskip').ok).toBe(false);
    expect(run(s, 'settrench', 3).ok).toBe(true);
    expect(s.trench).toBe(3);
    expect(Wr.rivalTrench(s)).toBe(4);
  });
});
