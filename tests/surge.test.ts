import { describe, expect, it } from 'vitest';
import { DAY, newGame, type GameState } from '../src/core/state';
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

const T0 = Date.UTC(2026, 11, 6, 9);
const logger = { info() {}, debug() {}, warn() {}, error() {} } as unknown as nkruntime.Logger;
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
function member(troops = 3000): GameState {
  const s = newGame(T0);
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = troops;
  joinCovenant(s, COVENANTS[0].id);
  return s;
}

describe('Benthic Surge: the waves', () => {
  it('20 waves, one every 2 minutes, Apex Mutators on 7, 14, 20 and Leviathan Breaches on 10 and 20', () => {
    const s = member();
    expect(run(s, 'surgestart', 0).ok).toBe(true);
    const ev = Su.surge(s).event!;
    expect(Su.waveAt(ev, 1) - ev.startAt).toBe(2 * 60_000);
    expect(Su.waveAt(ev, 20) - ev.startAt).toBe(40 * 60_000);
    expect(Su.eventEnd(ev) - ev.startAt).toBe(45 * 60_000);
    expect([7, 14, 20].every((w) => Su.waveDef(ev, w).apex && Su.waveDef(ev, w).mutation)).toBe(true);
    expect([10, 20].every((w) => Su.waveDef(ev, w).leviathan)).toBe(true);
    expect(Su.waveDef(ev, 9).leviathan).toBe(false);
  });

  it('a member’s request is answered 15 minutes out; one Surge a day', () => {
    const s = member();
    expect(Su.canCommand(s)).toBe(false);
    run(s, 'surgestart', 0);
    expect(Su.surge(s).event!.startAt).toBe(s.now + 15 * 60_000);
    expect(run(s, 'surgestart', 0).reason).toMatch(/already/);
    advance(s, s.now + 2 * 60 * 60_000);
    expect(run(s, 'surgestart', 0).reason).toMatch(/One Surge a day/);
    advance(s, T0 + DAY);
    expect(run(s, 'surgestart', 0).ok).toBe(true);
  });

  it('holding earns merits; posted submarines earn double; two breaches in a row and waves pass the Dome by', () => {
    const strong = member(20000);
    run(strong, 'surgestart', 0);
    const ev = Su.surge(strong).event!;
    advance(strong, ev.startAt + 15 * 60_000);
    expect(Su.surge(strong).held).toBeGreaterThan(0);
    expect(Su.surge(strong).merits).toBeGreaterThan(0);
    // Post a Sentinel: double merits on the next waves.
    const mate = covMembers(strong, totalPower(strong))[0];
    const before = Su.surge(strong).merits, next = Su.nextWave(strong);
    expect(run(strong, 'surgehelp', mate.id, 'sentinel').ok).toBe(true);
    expect(run(strong, 'surgehelp', mate.id, 'rally').reason).toMatch(/already guard/);
    advance(strong, Su.waveAt(ev, next) + 1);
    expect(Su.surge(strong).merits - before).toBeGreaterThanOrEqual(Su.waveMerits(next) * 2);

    const weak = member(0);
    Su.beginEvent(weak, ev);
    Su.surge(weak).base = 50_000; // far beyond the garrison
    advance(weak, Su.eventEnd(ev));
    expect(Su.surge(weak).breached).toBe(Su.BYPASS_AFTER);
    expect(Su.surge(weak).bypass).toBe(true);
  });

  it('caches open at their merit tiers, the Sector Chest after the last wave, both once', () => {
    const s = member(40000);
    run(s, 'surgestart', 0);
    const ev = Su.surge(s).event!;
    advance(s, ev.startAt + 10 * 60_000);
    expect(run(s, 'surgechest').reason).toMatch(/last wave/);
    advance(s, Su.eventEnd(ev) + 1000);
    expect(Su.surge(s).settled).toBe(20);
    const plating = s.materials.rigPlating ?? 0;
    expect(run(s, 'surgecache', 0).ok).toBe(true);
    expect(run(s, 'surgecache', 0).reason).toMatch(/Already/);
    expect(s.materials.rigPlating).toBeGreaterThan(plating);
    expect(run(s, 'surgechest').ok).toBe(true);
    expect(run(s, 'surgechest').reason).toMatch(/Already/);
    expect(s.materials.probeCatalysts).toBeGreaterThan(0);
    expect(s.materials.helixSamples).toBeGreaterThan(0);
  });

  it('the same event gives every machine the same waves, and survives a save', () => {
    const a = member(), b = member();
    run(a, 'surgestart', 0);
    Su.beginEvent(b, Su.surge(a).event!);
    for (let w = 1; w <= 20; w++) expect(Su.waveDef(Su.surge(b).event!, w)).toEqual(Su.waveDef(Su.surge(a).event!, w));
    advance(a, Su.surge(a).event!.startAt + 9 * 60_000);
    const c = deserialize(serialize(a))!;
    expect(Su.surge(c)).toEqual(Su.surge(a));
  });
});

describe('Benthic Surge on the game server', () => {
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

  it('only the leader or an officer calls it, every member adopts it, and offline commands are refused', () => {
    const { nk, now } = setup();
    expect(() => handleSurgeStart(ctxFor(B), nk, JSON.stringify({ delay: 0 }), now, logger)).toThrow(/officer/);
    expect(handleSurgeStart(ctxFor(A), nk, JSON.stringify({ delay: 15 }), now, logger).result.ok).toBe(true);
    expect(() => handleSurgeStart(ctxFor(A), nk, JSON.stringify({ delay: 0 }), now, logger)).toThrow(/already/);
    const b = handleLoad(ctxFor(B), nk, now).state;
    expect(Su.surge(b).event?.startAt).toBe(now() + 15 * 60_000);
    expect(Su.surge(b).event?.size).toBe(2);
    const res = handleAct(ctxFor(B), nk, JSON.stringify({ cmds: [{ t: 'surgestart', a: [0] }] }), now, logger);
    expect(res.results?.[0].ok).toBe(false);
  });

  it('a Sentinel posted by one member guards the other’s save, and the standings show merits', () => {
    const { nk, now, step } = setup();
    handleSurgeStart(ctxFor(A), nk, JSON.stringify({ delay: 0 }), now, logger);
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
  });
});
