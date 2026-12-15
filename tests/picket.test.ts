import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../src/core/state';
import * as G from '../src/core/picket';
import { resolveRealRaid, launchRealRaid } from '../src/core/realpvp';
import { squadSize } from '../src/data/troops';

const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222', C = '33333333-3333-3333-3333-333333333333';
const game = (seed: number, troops = 400): GameState => { const s = newGame(1_700_000_000_000, seed); s.pvp.veilUntil = 0; s.troops = { ironclad: troops, rifleman: troops, sapper: troops, rally: troops }; return s; };

describe('Picket reinforcement', () => {
  it('moves subs from the sender to the host, only within a Covenant, and recalls what is left', () => {
    const a = game(1), b = game(2);
    expect(G.sendPicket(a, A, 'Ann', b, B, 'Bo', { ironclad: 100, rifleman: 0, sapper: 0, rally: 0 }, false).ok).toBe(false);
    expect(G.sendPicket(a, A, 'Ann', b, B, 'Bo', { ironclad: 9999, rifleman: 0, sapper: 0, rally: 0 }, true).ok).toBe(false);
    expect(G.sendPicket(a, A, 'Ann', b, B, 'Bo', { ironclad: 100, rifleman: 50, sapper: 0, rally: 0 }, true).ok).toBe(true);
    expect(a.troops.ironclad).toBe(300);
    expect(G.picketSize(b)).toBe(150);
    expect(G.picketsOut(a)[0].to).toBe(B);
    const r = G.endPicket(a, A, b, B);
    expect(r.ok && r.returned).toBe(150);
    expect(a.troops.ironclad).toBe(400);
    expect(G.pickets(b)).toEqual([]);
    expect(G.picketsOut(a)).toEqual([]);
  });
  it('trims a send to the room left, sails before it defends, and caps by slots and size', () => {
    const b = game(2), cap = G.picketCap(b);
    const big = game(1, cap * 4);
    const r = G.sendPicket(big, A, 'Ann', b, B, 'Bo', { ironclad: cap, rifleman: cap, sapper: 0, rally: 0 }, true);
    expect(r.ok && r.sent).toBeLessThanOrEqual(cap);
    expect(r.ok && r.sent).toBeGreaterThan(cap - 3);
    expect(r.ok && r.at).toBeGreaterThan(big.now);
    expect(big.troops.ironclad + big.troops.rifleman + G.picketSize(b)).toBe(cap * 8);
    expect(G.sendPicket(game(3, cap), C, 'Cy', b, B, 'Bo', { ironclad: 10, rifleman: 0, sapper: 0, rally: 0 }, true).ok).toBe(false); // full
    expect(G.endPicket(big, A, b, B).ok).toBe(true);
    for (let i = 0; i < G.PICKET_SLOTS; i++) expect(G.sendPicket(game(10 + i), `0000000${i}-0000-0000-0000-000000000000`, `S${i}`, b, B, 'Bo', { ironclad: 1, rifleman: 0, sapper: 0, rally: 0 }, true).ok).toBe(true);
    expect(G.sendPicket(game(20), C, 'Cy', b, B, 'Bo', { ironclad: 1, rifleman: 0, sapper: 0, rally: 0 }, true).ok).toBe(false);
  });
  it('fights beside the host in a real raid and shares the losses by class', () => {
    const att = game(5, 3000), def = game(6, 200), ally = game(7, 600);
    G.sendPicket(ally, A, 'Ann', def, B, 'Bo', { ironclad: 200, rifleman: 200, sapper: 0, rally: 0 }, true);
    // Still sailing: it does not defend yet.
    expect(squadSize(G.defendingSquad(def))).toBe(800);
    G.pickets(def)[0].at = def.now;
    const before = squadSize(G.defendingSquad(def));
    expect(before).toBe(800 + 400);
    launchRealRaid(att, C, 'Cy', def, B, 'Bo', { ironclad: 3000, rifleman: 3000, sapper: 3000, rally: 0 }, null, 'raid_1');
    const m = att.marches.find((x) => x.raidId === 'raid_1')!;
    resolveRealRaid(att, 'Cy', def, 'Bo', m);
    const rep = def.lastReport!;
    expect(squadSize(rep.defenderStart)).toBe(1200);
    const left = squadSize(def.troops) + G.picketSize(def);
    expect(left).toBeLessThanOrEqual(squadSize(rep.defenderEnd));
    expect(left).toBeGreaterThanOrEqual(squadSize(rep.defenderEnd) - 8);
  });
});

describe('Picket RPCs (server)', () => {
  it('sends a picket to a fellow member, refuses a stranger, and recalls it, atomically across both saves', async () => {
    const { handleLoad, setupLeaderboards, transact } = await import('../server/src/game');
    const { handleDev, handlePactCreate, handlePactJoin, handlePacts, handlePicketSend, handlePicketEnd } = await import('../server/src/social');
    const { FakeNakama, ctxFor } = await import('./fakeNakama');
    const logger = { info() {}, warn() {}, error() {}, debug() {} };
    const P = 'aaaaaaaa-0000-4000-8000-000000000001', Q = 'bbbbbbbb-0000-4000-8000-000000000002', R = 'cccccccc-0000-4000-8000-000000000003';
    const nk = new FakeNakama(); setupLeaderboards(nk, logger); const now = () => 1_700_000_000_000;
    const dev = { ALLOW_DEV_RESET: 'true', OWNER_USER_IDS: `${P};${Q};${R}` };
    for (const id of [P, Q, R]) handleLoad(ctxFor(id, dev), nk, now);
    handleDev(ctxFor(P, dev), nk, JSON.stringify({ crystals: 1000 }), now);
    handlePactCreate(ctxFor(P), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'bw' }), now);
    handlePactJoin(ctxFor(Q), nk, JSON.stringify({ id: handlePacts(ctxFor(Q), nk, now).open[0].id }), now);
    for (const u of [P, Q, R]) transact(nk, ctxFor(u), now, (s: GameState) => { s.troops = { ironclad: 500, rifleman: 500, sapper: 500, rally: 50 }; }, logger);
    const sq = { ironclad: 100, rifleman: 100, sapper: 0, rally: 0 };
    expect(handlePicketSend(ctxFor(R), nk, JSON.stringify({ to: Q, squad: sq }), now).result.ok).toBe(false);
    const r = handlePicketSend(ctxFor(P), nk, JSON.stringify({ to: Q, squad: sq }), now);
    expect(r.result.ok).toBe(true);
    expect(r.state.troops.ironclad).toBe(400);
    expect(handleLoad(ctxFor(Q), nk, now).state.picket?.[0]).toMatchObject({ from: P, squad: { ironclad: 100, rifleman: 100 } });
    // The host sends it home: the sender's port refills.
    expect(handlePicketEnd(ctxFor(Q), nk, JSON.stringify({ from: P }), now).result.ok).toBe(true);
    const p = handleLoad(ctxFor(P), nk, now).state;
    expect(p.troops.ironclad).toBe(500);
    expect(p.picketOut ?? []).toEqual([]);
  });
});
