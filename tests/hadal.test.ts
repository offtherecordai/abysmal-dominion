import { describe, expect, it } from 'vitest';
import { addSquad, hadalRewards, newWar, order, route, step, viewOf, warNight } from '../src/core/hadal';
import { HADAL } from '../src/data/hadal';
import type { GameState } from '../src/core/state';

const run = (w: ReturnType<typeof newWar>, secs: number) => { for (let i = 0; i < secs * 2; i++) step(w, 0.5); };
describe('Hadal War simulation', () => {
  it('routes by sailing time and moves a squadron along it', () => {
    const w = newWar({ a: 'West', b: 'East' });
    expect(route(w, 'a', 'baseA', 'core')).toEqual(['core']); // 18 s direct beats 20 s via a junction
    expect(route(w, 'a', 'baseA', 'south')).toEqual(['ventW', 'south']);
    addSquad(w, 'u1', 'Ann', 'a', 50_000);
    expect(order(w, 'u1', 'core')).toBeNull();
    run(w, 17); expect(w.squads.u1.at).toBeNull();
    run(w, 1.5); expect(w.squads.u1.at).toBe('core');
  });
  it('captures a node held alone, scores for it, and Power Stations speed up Supply Tunnels', () => {
    const w = newWar({ a: 'West', b: 'East' });
    addSquad(w, 'u1', 'Ann', 'a', 50_000);
    order(w, 'u1', 'ventW'); run(w, 10);
    run(w, 10.5); // 100 capture at 10 per second
    expect(w.nodes.ventW.owner).toBe('a');
    const before = w.score.a; run(w, 10); expect(w.score.a - before).toBeCloseTo(10 * HADAL.stationScore, 1);
    expect(route(w, 'a', 'baseA', 'north')).toEqual(['north']); // the tunnel is now 9.6 s
  });
  it('opposing squadrons fight; the sunk one respawns at home 20 s later and the other side scores', () => {
    const w = newWar({ a: 'West', b: 'East' });
    addSquad(w, 'big', 'Ann', 'a', 400_000); addSquad(w, 'small', 'Bo', 'b', 20_000);
    order(w, 'big', 'core'); order(w, 'small', 'core');
    run(w, 60);
    expect(w.squads.small.deaths).toBeGreaterThan(0);
    expect(w.squads.big.kills).toBeGreaterThan(0);
    expect(w.score.a).toBeGreaterThanOrEqual(HADAL.killScore);
    const v = viewOf(w, 'big');
    expect(v.squads.find((q) => q.you)?.name).toBe('Ann');
    expect(v.squads.filter((q) => q.id).length).toBe(1); // other commanders' ids are not sent
  });
  it('ends at the time limit with the higher score winning, and rewards by result', () => {
    const w = newWar({ a: 'West', b: 'East' }, 120_000);
    addSquad(w, 'u1', 'Ann', 'a', 50_000); order(w, 'u1', 'ventW');
    run(w, 121);
    expect(w.over).toBe(true); expect(w.winner).toBe('a');
    expect(hadalRewards('win')[0]).toEqual({ type: 'crystals', amount: 250 });
    expect(hadalRewards('loss').some((g) => g.type === 'silverKeys')).toBe(false);
  });
});

describe('War Night', () => {
  it('is Wednesday 18:00–24:00 UTC and pays ×1.5', () => {
    const wed18 = Date.UTC(2026, 11, 16, 18), tue = Date.UTC(2026, 11, 15, 12);
    expect(warNight(tue)).toEqual({ live: false, startAt: wed18, endAt: wed18 + 6 * 3_600_000 });
    expect(warNight(wed18 + 60_000).live).toBe(true);
    expect(warNight(wed18 + 6 * 3_600_000).startAt).toBe(wed18 + 7 * 86_400_000);
    expect(hadalRewards('win', true)).toEqual([{ type: 'crystals', amount: 375 }, { type: 'combatManuals', amount: 60 }, { type: 'silverKeys', amount: 3 }]);
  });
});

describe('Hadal War on the game server (authoritative match)', () => {
  it('pairs two real Covenants, lets members enter and fight, then pays everyone who fought and records the result', async () => {
    const { handleLoad, setupLeaderboards, transact } = await import('../server/src/game');
    const { handleDev, handlePactCreate, handlePactJoin, handlePacts } = await import('../server/src/social');
    const H = await import('../server/src/hadal');
    const { FakeNakama, ctxFor } = await import('./fakeNakama');
    const logger = { info() {}, warn() {}, error() {}, debug() {} };
    const A = 'aaaaaaaa-0000-4000-8000-000000000001', A2 = 'aaaaaaaa-0000-4000-8000-000000000002', B = 'bbbbbbbb-0000-4000-8000-000000000003', C = 'cccccccc-0000-4000-8000-000000000004';
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    nk.matchHandlers.set('hadal', { matchInit: H.hadalMatchInit, matchJoinAttempt: H.hadalMatchJoinAttempt, matchJoin: H.hadalMatchJoin, matchLeave: H.hadalMatchLeave, matchLoop: H.hadalMatchLoop, matchTerminate: H.hadalMatchTerminate, matchSignal: H.hadalMatchSignal } as never);
    const now = () => 1_700_000_000_000;
    const dev = { ALLOW_DEV_RESET: 'true', OWNER_USER_IDS: [A, A2, B, C].join(';') };
    for (const id of [A, A2, B, C]) handleLoad(ctxFor(id, dev), nk, now);
    for (const id of [A, B]) handleDev(ctxFor(id, dev), nk, JSON.stringify({ crystals: 1000 }), now);
    handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'bw' }), now);
    handlePactJoin(ctxFor(A2), nk, JSON.stringify({ id: handlePacts(ctxFor(A2), nk, now).open[0].id }), now);
    handlePactCreate(ctxFor(B), nk, JSON.stringify({ name: 'Ash Tide', tag: 'at' }), now);
    for (const u of [A, A2, B]) transact(nk, ctxFor(u), now, (s: GameState) => { s.troops = { ironclad: 2000, rifleman: 2000, sapper: 1000, rally: 50 }; }, logger);

    // A plain member cannot register; with only one Covenant waiting there is no war (no simulated opponent).
    expect(H.handleHadalQueue(ctxFor(A2), nk, '{}', now, logger).result.ok).toBe(false);
    expect(H.handleHadalQueue(ctxFor(A), nk, '{}', now, logger).result).toEqual({ ok: true, started: false });
    expect(H.handleHadalStatus(ctxFor(A2), nk, now)).toMatchObject({ queued: true, match: null });
    expect(H.handleHadalView(ctxFor(A), nk, '{}', now).ended).toBe(true);
    // A commander outside any Covenant gets nothing.
    expect(H.handleHadalStatus(ctxFor(C), nk, now).inCovenant).toBe(false);
    // B registers: paired at once.
    expect(H.handleHadalQueue(ctxFor(B), nk, '{}', now, logger).result.started).toBe(true);
    const st = H.handleHadalStatus(ctxFor(A), nk, now);
    expect(st.match?.side).toBe('a'); expect(st.match?.opp.name).toBe('Ash Tide'); expect(nk.matches.size).toBe(1);

    // Members enter and take positions.
    const va = H.handleHadalView(ctxFor(A), nk, JSON.stringify({ enter: true, to: 'ventW' }), now) as { view: { squads: { you: boolean; name: string }[] } };
    expect(va.view.squads.find((q) => q.you)).toBeTruthy();
    H.handleHadalView(ctxFor(A2), nk, JSON.stringify({ enter: true, to: 'core' }), now);
    H.handleHadalView(ctxFor(B), nk, JSON.stringify({ enter: true, to: 'ventE' }), now);
    expect((H.handleHadalView(ctxFor(B), nk, JSON.stringify({ to: 'nowhere' }), now) as { error?: string }).error).toBe('Unknown node');
    const crystals0 = handleLoad(ctxFor(A2), nk, now).state.crystals;
    nk.tickMatches(40 * 60 * 2 + 4); // forty minutes at two steps a second
    const end = H.handleHadalStatus(ctxFor(A), nk, now);
    expect(end.match).toBeNull();
    expect(end.history[0].result).toBe('win'); // West held more of the field
    expect(end.history[0]).toMatchObject({ night: false, fought: 2 });
    expect(end.history[0].top?.length).toBe(2);
    expect(H.handleHadalStatus(ctxFor(B), nk, now).history[0].result).toBe('loss');
    const a2 = handleLoad(ctxFor(A2), nk, now).state;
    expect(a2.crystals - crystals0).toBeGreaterThanOrEqual(250); // the war's 250 (other income may land on the same load)
    expect(a2.log.some((l) => /Hadal War won/.test(l.text))).toBe(true);
    // The final board stays a minute, then the match closes; a new registration is allowed.
    nk.tickMatches(125);
    expect(nk.matches.size).toBe(0);
    expect(H.handleHadalQueue(ctxFor(A), nk, '{}', now, logger).result.ok).toBe(true);
  });
});
