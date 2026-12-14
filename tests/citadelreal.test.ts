import { describe, expect, it } from 'vitest';
import { CIT_WARDENS, advanceCit, assaultCit, citRanking, newCitBoard, stormTower } from '../src/core/citadelreal';
import type { GameState } from '../src/core/state';

const H = 3_600_000, MODS = { tier: 5, attackPct: 30, defensePct: 30, hpPct: 30 };
const BIG = { ironclad: 9000, rifleman: 9000, sapper: 6000, rally: 0 }, SMALL = { ironclad: 50, rifleman: 50, sapper: 0, rally: 0 };
describe('Real Battle Of The Abyss rules', () => {
  it('wardens hold until a fleet beats them; the holder then piles up time and wins after three uncontested hours', () => {
    const b = newCitBoard(1, 0, 6 * H);
    expect(assaultCit(b, 'gA', SMALL, MODS, 60_000)?.took).toBe(false);
    expect(b.holder).toBeNull();
    const r = assaultCit(b, 'gA', BIG, MODS, 120_000)!;
    expect(r.took).toBe(true); expect(b.holder).toBe('gA');
    // Reinforcing: half joins the defenders.
    const before = b.garrison.ironclad; expect(assaultCit(b, 'gA', { ...SMALL }, MODS, 130_000)?.reinforced).toBe(true); expect(b.garrison.ironclad).toBe(before + 25);
    advanceCit(b, 120_000 + 3 * H + 60_000);
    expect(b.over).toBe(true); expect(b.decided).toBe('gA'); expect(citRanking(b)[0][0]).toBe('gA');
  });
  it('a rival on a Relay Tower stops the uncontested clock and beams the garrison down to the wardens', () => {
    const b = newCitBoard(1, 0, 6 * H);
    assaultCit(b, 'gA', { ironclad: 3000, rifleman: 2500, sapper: 2000, rally: 0 }, MODS, 0);
    expect(b.holder).toBe('gA');
    expect(stormTower(b, 'gB', 0, BIG, MODS, 60_000)?.took).toBe(true);
    advanceCit(b, 2 * H);
    expect(b.clean.gA ?? 0).toBeLessThan(2 * 60_000);
    expect(b.holder).toBeNull(); // beamed out
    expect(b.garrison).toEqual(CIT_WARDENS);
    advanceCit(b, 6 * H); expect(b.over).toBe(true);
    expect(citRanking(b).map(([g]) => g)).toEqual(['gA']);
  });
});

describe('Real Battle Of The Abyss on the game server', () => {
  it('two real Covenants fight; the server returns fleets, ranks and pays them, and crowns the winner\'s leader for everyone', async () => {
    const { handleAct, handleLoad, setupLeaderboards, transact } = await import('../server/src/game');
    const { handleDev, handlePactCreate } = await import('../server/src/social');
    const { FakeNakama, ctxFor } = await import('./fakeNakama');
    const logger = { info() {}, warn() {}, error() {}, debug() {} };
    const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002', C = 'cccccccc-0000-4000-8000-000000000003';
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    let t = Date.UTC(2026, 11, 6, 9); const now = () => t; // Sunday morning, before the 12:00 UTC battle
    const dev = { ALLOW_DEV_RESET: 'true', OWNER_USER_IDS: [A, B, C].join(';') };
    for (const id of [A, B, C]) handleLoad(ctxFor(id, dev), nk, now);
    for (const id of [A, B]) handleDev(ctxFor(id, dev), nk, JSON.stringify({ crystals: 1000 }), now);
    handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'bw' }), now);
    handlePactCreate(ctxFor(B), nk, JSON.stringify({ name: 'Ash Tide', tag: 'at' }), now);
    for (const u of [A, B]) transact(nk, ctxFor(u), now, (s: GameState) => { s.troops = { ironclad: 20000, rifleman: 20000, sapper: 12000, rally: 500 }; s.charge = 500; }, logger);
    expect(handleLoad(ctxFor(C), nk, now).state.citadel?.real, 'C real').toBe(true);
    t = Date.UTC(2026, 11, 6, 12, 30);
    expect(handleLoad(ctxFor(C), nk, now).state.citadel?.live?.holder, 'open battle, wardens hold').toBeNull();
    // A's fleet lands on the Citadel (as a landing march queues it); B storms a Relay Tower.
    const mods = { tier: 5, attackPct: 30, defensePct: 30, hpPct: 30 };
    transact(nk, ctxFor(A), now, (s: GameState) => { s.troops.ironclad -= 9000; s.troops.rifleman -= 9000; s.troops.sapper -= 6000; (s.citOut ??= []).push({ id: 'a1', kind: 'assault', squad: { ironclad: 9000, rifleman: 9000, sapper: 6000, rally: 0 }, mods }); }, logger);
    const a = handleLoad(ctxFor(A), nk, now).state;
    expect(a.citadel?.live?.holder).toBe('player');
    expect(a.log.slice(0, 3).map((l) => l.text).join(' / '), 'A log').toMatch(/took/);
    expect(a.log.some((l) => /Your fleet took The Sunken Citadel/.test(l.text) || /Your fleet took/.test(l.text))).toBe(true);
    expect(a.troops.ironclad).toBeGreaterThan(11000); // what was left sailed home
    handleLoad(ctxFor(B), nk, now); // B's app syncs
    const r = handleAct(ctxFor(B), nk, JSON.stringify({ cmds: [{ t: 'citrelay', a: [1] }] }), now);
    expect(r.results?.[0], JSON.stringify(r.results?.[0])).toMatchObject({ ok: true });
    const b = handleLoad(ctxFor(B), nk, now).state;
    expect(b.citadel?.live?.towers?.[1]).toBe('player');
    expect(b.citadel?.live?.holder).not.toBe('player'); // B sees A's Covenant holding
    expect(Object.values(b.citadel?.names ?? {}).map((n) => n.tag).sort()).toEqual(['AT', 'BW']);
    // The battle closes at 18:00 UTC.
    t = Date.UTC(2026, 11, 6, 18, 5);
    const a2 = handleLoad(ctxFor(A), nk, now).state, b2 = handleLoad(ctxFor(B), nk, now).state, c2 = handleLoad(ctxFor(C), nk, now).state;
    expect(a2.citadel?.reign).toMatchObject({ covenant: 'player', tag: 'BW', you: true });
    expect(a2.citadel?.last?.rank).toBe(1);
    expect(b2.citadel?.reign?.you).toBe(false);
    expect(c2.citadel?.reign?.tag).toBe('BW'); // a commander outside any Covenant sees the real Lord Abyss
    // Paid once.
    const cr = a2.crystals; expect(handleLoad(ctxFor(A), nk, now).state.crystals).toBe(cr);
  });
});
