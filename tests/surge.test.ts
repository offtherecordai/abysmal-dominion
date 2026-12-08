import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import { joinCovenant, covMembers } from '../src/core/covenant';
import { totalPower } from '../src/core/actions';
import * as Su from '../src/core/systems/covenantSurge';
import { COLLECTION, KEY, handleAct, handleLoad, setupLeaderboards } from '../server/src/game';
import { handleSurgeHelp, handleSurgeStart, handleSurgeStatus } from '../server/src/surge';
import { FakeNakama, ctxFor } from './fakeNakama';
import { COVENANTS } from '../src/data/covenant';

import { nextSlot } from '../src/core/calendar';

/** One hour into a Week A Saturday storm window. */
const SLOT = nextSlot(Date.UTC(2026, 11, 6, 9), 'storm');
const T0 = SLOT.startAt + 3_600_000;
const logger = { info() {}, debug() {}, warn() {}, error() {} } as unknown as nkruntime.Logger;
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
function member(troops = 3000): GameState {
  const s = newGame(T0);
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = troops;
  joinCovenant(s, COVENANTS[0].id);
  return s;
}
function founder(troops = 3000): GameState {
  const s = member(troops);
  s.covenant.founded = true;
  return s;
}

describe('Abyssal Pressure Storm defense: the waves', () => {
  it('appears at 20:00 UTC in the storm window; 20 waves, Elite Boss Waves on 10 and 20', () => {
    const s = member();
    advance(s, T0 + 1000);
    const ev = Su.surge(s).event!;
    expect(ev.auto).toBe(true);
    expect(ev.startAt).toBe(SLOT.startAt + Su.DEFAULT_START_MS);
    expect(Su.waveAt(ev, 1) - ev.startAt).toBe(2 * 60_000);
    expect(Su.waveAt(ev, 20) - ev.startAt).toBe(40 * 60_000);
    expect([10, 20].every((w) => Su.waveDef(ev, w).apex && Su.waveDef(ev, w).leviathan && Su.waveDef(ev, w).mutation)).toBe(true);
    expect(Su.waveDef(ev, 7).apex).toBe(false);
  });

  it('only the Commander locks a start time, once, and only inside the window', () => {
    const m = member();
    advance(m, T0 + 1000);
    expect(run(m, 'surgestart', T0 + 2 * 3_600_000).reason).toMatch(/Commander or an officer/);
    const s = founder();
    advance(s, T0 + 1000);
    expect(run(s, 'surgestart', SLOT.endAt).reason).toMatch(/inside the storm window/);
    expect(run(s, 'surgestart', SLOT.endAt - 10 * 60_000).reason).toMatch(/inside the storm window/);
    const at = T0 + 2 * 3_600_000;
    expect(run(s, 'surgestart', at).ok).toBe(true);
    expect(Su.surge(s).event).toMatchObject({ startAt: at, auto: undefined });
    expect(run(s, 'surgestart', at + 3_600_000).reason).toMatch(/Already scheduled/);
    // Ticking keeps the locked time rather than the default.
    advance(s, T0 + 3_600_000);
    expect(Su.surge(s).event!.startAt).toBe(at);
  });

  it('holding earns points; reinforcing earns double; after two breaches the waves pass the Dome by', () => {
    const strong = founder(20000);
    advance(strong, T0 + 1000);
    run(strong, 'surgestart', strong.now);
    const ev = Su.surge(strong).event!;
    advance(strong, ev.startAt + 15 * 60_000);
    expect(Su.surge(strong).held).toBeGreaterThan(0);
    expect(Su.surge(strong).merits).toBeGreaterThanOrEqual(100);
    const mate = covMembers(strong, totalPower(strong))[0];
    const before = Su.surge(strong).merits, next = Su.nextWave(strong);
    expect(run(strong, 'surgehelp', mate.id, 'sentinel').ok).toBe(true);
    expect(run(strong, 'surgehelp', mate.id, 'rally').reason).toMatch(/already guard/);
    advance(strong, Su.waveAt(ev, next) + 1);
    expect(Su.surge(strong).merits - before).toBeGreaterThanOrEqual(Su.waveMerits(next) * 2);

    const weak = member(0);
    weak.now = ev.startAt - 1000;
    Su.beginEvent(weak, ev, false);
    Su.surge(weak).base = 50_000;
    advance(weak, Su.eventEnd(ev));
    expect(Su.surge(weak).breached).toBe(Su.BYPASS_AFTER);
    expect(Su.defensesLeft(weak)).toBe(0);
    expect(Su.surge(weak).bypass).toBe(true);
  });

  it('a warm Dome fights at +10%, a cold one at 85%', () => {
    const s = founder(5000);
    advance(s, T0 + 1000);
    run(s, 'surgestart', s.now);
    advance(s, s.now + 1000);
    const m = Su.heatMult(s);
    expect([Su.HEAT_WARM, Su.HEAT_COLD]).toContain(m);
  });

  it('Personal and Covenant milestones pay Fuel Cells, Crystals and Hydro-Accelerators, each once; CLAIM ALL takes the rest', () => {
    const s = founder(40000);
    advance(s, T0 + 1000);
    run(s, 'surgestart', s.now);
    const ev = Su.surge(s).event!;
    expect(run(s, 'surgemilestone', 'p', 0).reason).toMatch(/Needs 500/);
    advance(s, Su.eventEnd(ev) + 1000);
    expect(Su.surge(s).settled).toBe(20);
    expect(Su.surge(s).merits).toBeGreaterThanOrEqual(500);
    const cells = s.storm?.fuelCells ?? 0, crystals = s.crystals;
    expect(run(s, 'surgemilestone', 'p', 0).ok).toBe(true);
    expect(run(s, 'surgemilestone', 'p', 0).reason).toMatch(/Already/);
    expect(s.storm!.fuelCells).toBe(cells + 1);
    expect(s.crystals).toBe(crystals + 50);
    expect(Su.covPoints(s)).toBeGreaterThanOrEqual(Su.COVENANT_TIERS[0]);
    const n = Su.claimableCount(s);
    expect(n).toBeGreaterThan(0);
    expect(run(s, 'surgeclaimall').ok).toBe(true);
    expect(Su.claimableCount(s)).toBe(0);
    expect(run(s, 'surgeclaimall').ok).toBe(false);
  });

  it('the same event gives every machine the same waves, and survives a save', () => {
    const a = founder(), b = member();
    advance(a, T0 + 1000);
    run(a, 'surgestart', a.now);
    Su.beginEvent(b, Su.surge(a).event!);
    for (let w = 1; w <= 20; w++) expect(Su.waveDef(Su.surge(b).event!, w)).toEqual(Su.waveDef(Su.surge(a).event!, w));
    advance(a, Su.surge(a).event!.startAt + 9 * 60_000);
    const c = deserialize(serialize(a))!;
    expect(Su.surge(c)).toEqual(Su.surge(a));
  });
});

describe('Abyssal Pressure Storm defense on the game server', () => {
  const A = 'aaaaaaaa-0000-4000-8000-0000000000a1', B = 'bbbbbbbb-0000-4000-8000-0000000000b2';
  const setup = () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    let t = T0; const now = () => t;
    for (const id of [A, B]) handleLoad(ctxFor(id), nk, now);
    const g = nk.groupCreate(A, 'Tide', null, null, '', null, true, { tag: 'TD' }, 50);
    nk.groupUserJoin(g.id, B);
    for (const id of [A, B]) {
      const k = `${id}/${COLLECTION}/${KEY}`, o = nk.storage.get(k)!;
      const s = deserialize(JSON.stringify(o.value))!;
      for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = 4000;
      s.pact = { id: g.id, name: 'Tide', tag: 'TD' };
      nk.storage.set(k, { value: JSON.parse(serialize(s)), version: o.version + 'x' });
    }
    return { nk, now, step: (ms: number) => { t += ms; } };
  };

  it('every member sees the default; only the leader or an officer locks a time, once; offline commands are refused', () => {
    const { nk, now } = setup();
    const b0 = handleLoad(ctxFor(B), nk, now).state;
    expect(Su.surge(b0).event).toMatchObject({ startAt: SLOT.startAt + Su.DEFAULT_START_MS, auto: true });
    const at = now() + 15 * 60_000;
    expect(() => handleSurgeStart(ctxFor(B), nk, JSON.stringify({ at }), now, logger)).toThrow(/officer/);
    expect(() => handleSurgeStart(ctxFor(A), nk, JSON.stringify({ at: SLOT.endAt }), now, logger)).toThrow(/storm window/);
    expect(handleSurgeStart(ctxFor(A), nk, JSON.stringify({ at }), now, logger).result.ok).toBe(true);
    expect(() => handleSurgeStart(ctxFor(A), nk, JSON.stringify({ at: at + 3_600_000 }), now, logger)).toThrow(/Already scheduled/);
    const b = handleLoad(ctxFor(B), nk, now).state;
    expect(Su.surge(b).event?.startAt).toBe(at);
    expect(Su.surge(b).event?.auto).toBeUndefined();
    expect(Su.surge(b).event?.size).toBe(2);
    const res = handleAct(ctxFor(B), nk, JSON.stringify({ cmds: [{ t: 'surgestart', a: [at] }] }), now, logger);
    expect(res.results?.[0].ok).toBe(false);
  });

  it('a Sentinel from one member guards the other’s save; points add up to Covenant Points', () => {
    const { nk, now, step } = setup();
    handleSurgeStart(ctxFor(A), nk, JSON.stringify({ at: now() }), now, logger);
    handleLoad(ctxFor(B), nk, now);
    const r = handleSurgeHelp(ctxFor(A), nk, JSON.stringify({ target: B, sub: 'sentinel' }), now, logger);
    expect(r.result.ok).toBe(true);
    const b = handleLoad(ctxFor(B), nk, now).state;
    expect(Su.surge(b).incoming[0]).toMatchObject({ from: A, sub: 'sentinel', first: 1 });
    step(5 * 60_000);
    const st = handleSurgeStatus(ctxFor(A), nk, now);
    expect(st.canCommand).toBe(true);
    expect(st.members).toHaveLength(2);
    expect(st.members.find((m) => m.id === A)!.merits).toBeGreaterThan(0);
    expect(st.members.find((m) => m.id === B)!.guarded).toBe(true);
    expect(st.covPts).toBe(st.members.reduce((a, m) => a + m.merits, 0));
    handleLoad(ctxFor(A), nk, now); handleLoad(ctxFor(B), nk, now);
    const a2 = handleLoad(ctxFor(A), nk, now).state;
    expect(Su.surge(a2).covPts).toBeGreaterThanOrEqual(Su.surge(a2).merits);
  });
});
