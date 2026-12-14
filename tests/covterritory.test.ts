import { describe, expect, it } from 'vitest';
import { handleAct, handleLoad, setupLeaderboards, transact } from '../server/src/game';
import { handleDev, handlePactCreate, handlePactJoin, handlePacts } from '../server/src/social';
import { sharedTerritory } from '../server/src/covterritory';
import { FakeNakama, ctxFor } from './fakeNakama';
import * as Te from '../src/core/territory';
import { homeCoord } from '../src/core/accord';
import type { GameState } from '../src/core/state';

const T0 = 1_700_000_000_000;
const logger = { info() {}, warn() {}, error() {}, debug() {} };
const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002';
const SYSTEM_USER = '00000000-0000-0000-0000-000000000000';

function setup() {
  const nk = new FakeNakama(); setupLeaderboards(nk, logger);
  const now = () => T0;
  const dev = { ALLOW_DEV_RESET: 'true', OWNER_USER_IDS: `${A};${B}` };
  for (const id of [A, B]) handleLoad(ctxFor(id, dev), nk, now);
  handleDev(ctxFor(A, dev), nk, JSON.stringify({ crystals: 1000 }), now);
  handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'bw' }), now);
  const gid = handlePacts(ctxFor(B), nk, now).open[0].id;
  handlePactJoin(ctxFor(B), nk, JSON.stringify({ id: gid }), now);
  for (const u of [A, B]) transact(nk, ctxFor(u), now, (s: GameState) => { s.tutorial = { ...s.tutorial, done: true }; s.resources.orichalcum = 50_000; s.resources.isotope = 50_000; }, logger);
  return { nk, now, gid };
}

describe('Shared Covenant territory (server board)', () => {
  it('a server Covenant gets a real, unseeded territory; members mirror the shared board', () => {
    const { nk, now } = setup();
    const a = handleLoad(ctxFor(A), nk, now).state, b = handleLoad(ctxFor(B), nk, now).state;
    expect(a.territory?.real).toBe(true);
    expect(a.territory?.structures).toEqual([]);
    expect(a.covTierReal).toBe(5);
    expect(b.covTierReal).toBe(1);
  });
  it('contributions fill the shared reserves; only officers build; a member sees the leader\'s Bastion', () => {
    const { nk, now, gid } = setup();
    handleLoad(ctxFor(A), nk, now); handleLoad(ctxFor(B), nk, now);
    // B pours Alloy in: the board's reserves grow, and A sees them.
    const r = handleAct(ctxFor(B), nk, JSON.stringify({ cmds: [{ t: 'tcontrib', a: ['alloy'] }, { t: 'tcontrib', a: ['isotope'] }] }), now);
    expect(r.results?.every((x) => x.ok)).toBe(true);
    const board = sharedTerritory(nk, gid);
    expect(board.reserves.orichalcum).toBeGreaterThan(0);
    expect(handleLoad(ctxFor(A), nk, now).state.territory?.reserves).toEqual(board.reserves);
    // Top the board up for a Bastion (as many contributions would).
    nk.storageWrite([{ collection: 'covterritory', key: gid, userId: SYSTEM_USER, value: { ...board, reserves: { orichalcum: 20_000, isotope: 5_000 } } as never, permissionRead: 0, permissionWrite: 0 }]);
    const sa = handleLoad(ctxFor(A), nk, now).state;
    expect(sa.territory?.reserves.orichalcum).toBe(20_000);
    // B (a member) cannot build; A (the Warlord) can.
    const h = homeCoord(sa);
    let spot: { X: number; Y: number } | null = null;
    for (let d = 20; d < 60 && !spot; d += 2) for (let k = 0; k < 24 && !spot; k++) { const X = Math.round(h.X + Math.cos(k / 24 * Math.PI * 2) * d), Y = Math.round(h.Y + Math.sin(k / 24 * Math.PI * 2) * d); if (Te.spotCheck(sa, 'bastion', X, Y).ok) spot = { X, Y }; }
    expect(spot).toBeTruthy();
    expect(handleAct(ctxFor(B), nk, JSON.stringify({ cmds: [{ t: 'tbuild', a: ['bastion', spot!.X, spot!.Y] }] }), now).results?.[0].ok).toBe(false);
    expect(handleAct(ctxFor(A), nk, JSON.stringify({ cmds: [{ t: 'tbuild', a: ['bastion', spot!.X, spot!.Y] }] }), now).results?.[0].ok).toBe(true);
    const after = sharedTerritory(nk, gid);
    expect(after.structures.map((x) => x.kind)).toEqual(['bastion']);
    expect(after.reserves.orichalcum).toBe(20_000 - 12_000);
    const sb = handleLoad(ctxFor(B), nk, now).state;
    expect(sb.territory?.structures).toHaveLength(1);
    expect(sb.territory?.structures[0]).toMatchObject({ kind: 'bastion', X: spot!.X, Y: spot!.Y });
    expect(sb.territory?.out ?? []).toEqual([]);
  });
});

describe('Shared Leviathan Lure and Abyssal Hunt (server board)', () => {
  it('members charge the shared Lure, an officer calls the Hunt, strikes land on the board, and everyone is paid once', () => {
    const { nk, now, gid } = setup();
    handleLoad(ctxFor(A), nk, now); handleLoad(ctxFor(B), nk, now);
    const lure = { id: 'rs9', kind: 'lure', X: 300, Y: 300, builtAt: T0, by: 'A' };
    nk.storageWrite([{ collection: 'covterritory', key: gid, userId: SYSTEM_USER, value: { structures: [{ id: 'rs1', kind: 'bastion', X: 290, Y: 300, builtAt: T0, by: 'A' }, lure], reserves: { orichalcum: 0, isotope: 0 }, pins: [], serial: 10, applied: [], lure: { charge: 99, hunt: null } } as never, permissionRead: 0, permissionWrite: 0 }]);
    // B feeds 10 Bio-Cores: the Lure needs only 2 more (0.5% each), the other 8 come back.
    transact(nk, ctxFor(B), now, (s: GameState) => { s.materials.bioCores = 10; }, logger);
    handleLoad(ctxFor(A), nk, now); handleLoad(ctxFor(B), nk, now); // members' next sync mirrors the board
    const fed = handleAct(ctxFor(B), nk, JSON.stringify({ cmds: [{ t: 'lurefeed', a: [10] }] }), now);
    expect(fed.results?.[0], JSON.stringify(fed.results?.[0])).toMatchObject({ ok: true });
    expect(sharedTerritory(nk, gid).lure.charge).toBe(100);
    expect(handleLoad(ctxFor(B), nk, now).state.materials.bioCores).toBe(8);
    // B (a member) cannot call the Hunt; A (the Warlord) can.
    handleLoad(ctxFor(A), nk, now);
    expect(handleAct(ctxFor(B), nk, JSON.stringify({ cmds: [{ t: 'huntstart', a: [] }] }), now).results?.[0].ok).toBe(false);
    expect(handleAct(ctxFor(A), nk, JSON.stringify({ cmds: [{ t: 'huntstart', a: [] }] }), now).results?.[0].ok).toBe(true);
    const h = sharedTerritory(nk, gid).lure.hunt!;
    expect(h).toMatchObject({ hp: 1000, over: false, auto: false });
    expect(handleLoad(ctxFor(B), nk, now).state.territory?.lure.hunt?.hp).toBe(1000);
    // B's strikes (as fleets landing would queue them) fell the Behemoth.
    transact(nk, ctxFor(B), now, (s: GameState) => { for (let i = 0; i < 9; i++) (s.territory!.out ??= []).push({ id: `hit${i}`, op: 'strike', dmg: 120, hunt: h.startAt }); }, logger);
    const b = handleLoad(ctxFor(B), nk, now).state;
    const after = sharedTerritory(nk, gid).lure.hunt!;
    expect(after.hp).toBe(0); expect(after.over).toBe(true); expect(after.paid).toContain(B);
    expect(b.log.some((l) => /is down! You struck it 9×/.test(l.text))).toBe(true);
    // A did not strike: paid the Covenant milestones only, once.
    const a = handleLoad(ctxFor(A), nk, now).state;
    expect(a.log.some((l) => /felled the .* without you/.test(l.text))).toBe(true);
    const n = a.log.length; handleLoad(ctxFor(A), nk, now);
    expect(handleLoad(ctxFor(A), nk, now).state.log.filter((l) => /without you/.test(l.text)).length).toBe(1);
    expect(n).toBeGreaterThan(0);
  });
});

describe('Contested beacons between real Covenants', () => {
  it('a Hostile Covenant\'s real beacons show up, a burn lands on their board, and their officer repairs it', () => {
    const { nk, now, gid } = setup();
    const C = 'cccccccc-0000-4000-8000-000000000003';
    handleLoad(ctxFor(C, { ALLOW_DEV_RESET: 'true', OWNER_USER_IDS: C }), nk, now);
    handleDev(ctxFor(C, { ALLOW_DEV_RESET: 'true', OWNER_USER_IDS: C }), nk, JSON.stringify({ crystals: 1000 }), now);
    handlePactCreate(ctxFor(C), nk, JSON.stringify({ name: 'Ash Tide', tag: 'at' }), now);
    const cg = nk.userGroupsList(C).userGroups![0].group.id;
    nk.storageWrite([{ collection: 'covterritory', key: cg, userId: SYSTEM_USER, value: { structures: [{ id: 'rs1', kind: 'bastion', X: 400, Y: 400, builtAt: T0, by: 'C' }, { id: 'rs2', kind: 'pylon', X: 420, Y: 400, builtAt: T0, by: 'C' }], reserves: { orichalcum: 2000, isotope: 0 }, pins: [], serial: 3, applied: [], lure: { charge: 0, hunt: null }, scorched: {} } as never, permissionRead: 0, permissionWrite: 0 }]);
    // A's Warlord marks Ash Tide Hostile.
    const [o] = nk.storageRead([{ collection: 'covorder', key: gid, userId: SYSTEM_USER }]);
    nk.storageWrite([{ collection: 'covorder', key: gid, userId: SYSTEM_USER, value: { ...(o?.value ?? {}), accords: { at: 'hostile' } } as never, permissionRead: 0, permissionWrite: 0 }]);
    const a = handleLoad(ctxFor(A), nk, now).state;
    const rivals = a.territory?.rivals ?? [];
    expect(rivals.map((r) => r.kind).sort()).toEqual(['bastion', 'pylon']);
    const py = rivals.find((r) => r.kind === 'pylon')!;
    expect(py).toMatchObject({ tag: 'AT', name: 'Ash Tide', burnedUntil: 0 });
    // A's fleet burns it (as a landing fleet queues it).
    transact(nk, ctxFor(A), now, (s: GameState) => { (s.territory!.out ??= []).push({ id: 'burn1', op: 'burn', target: py.id }); }, logger);
    const a2 = handleLoad(ctxFor(A), nk, now).state;
    expect(sharedTerritory(nk, cg).scorched.rs2).toBeGreaterThan(T0);
    expect(sharedTerritory(nk, gid).reserves.orichalcum).toBe(600);
    expect(a2.territory?.rivals?.find((r) => r.id === py.id)?.burnedUntil).toBeGreaterThan(T0);
    // A Covenant not marked Hostile cannot be burned.
    transact(nk, ctxFor(C), now, (s: GameState) => { (s.territory!.out ??= []).push({ id: 'burn2', op: 'burn', target: `rb:${gid}:rs1` }); }, logger);
    handleLoad(ctxFor(C), nk, now);
    expect(sharedTerritory(nk, gid).scorched).toEqual({});
    // Ash Tide sees its Pylon burning and its Warlord repairs it from the reserves.
    const c = handleLoad(ctxFor(C), nk, now).state;
    expect(c.territory?.scorched?.rs2).toBeGreaterThan(T0);
    expect(handleAct(ctxFor(C), nk, JSON.stringify({ cmds: [{ t: 'trepair', a: ['rs2'] }] }), now).results?.[0].ok).toBe(true);
    expect(sharedTerritory(nk, cg).scorched).toEqual({});
    expect(sharedTerritory(nk, cg).reserves.orichalcum).toBe(500);
  });
});

describe('Leadership permissions', () => {
  it('the Warlord lets plain members drop pins; the server and the member\'s app both honour it', async () => {
    const { handlePactOrder } = await import('../server/src/social');
    const { nk, now, gid } = setup();
    handleLoad(ctxFor(A), nk, now); handleLoad(ctxFor(B), nk, now);
    const pin = JSON.stringify({ cmds: [{ t: 'pindrop', a: ['target', 100, 100, 'here'] }] });
    expect(handleAct(ctxFor(B), nk, pin, now).results?.[0].ok).toBe(false);
    expect(handlePactOrder(ctxFor(B), nk, JSON.stringify({ op: 'perm', perm: 'pins', tier: 1 }), now, logger).result.ok).toBe(false); // not the Warlord
    expect(handlePactOrder(ctxFor(A), nk, JSON.stringify({ op: 'perm', perm: 'pins', tier: 1 }), now, logger).result.ok).toBe(false); // tier 2 is the lowest
    // Members start at tier 1, so the Warlord promotes B to tier 2 and opens pins to tier 2.
    expect(handlePactOrder(ctxFor(A), nk, JSON.stringify({ op: 'tier', member: B, tier: 2 }), now, logger).result.ok).toBe(true);
    expect(handlePactOrder(ctxFor(A), nk, JSON.stringify({ op: 'perm', perm: 'pins', tier: 2 }), now, logger).result.ok).toBe(true);
    handleLoad(ctxFor(B), nk, now);
    expect(handleAct(ctxFor(B), nk, pin, now).results?.[0].ok).toBe(true);
    expect(sharedTerritory(nk, gid).pins.map((p) => p.label)).toEqual(['here']);
    // Building stays with officers.
    expect(handleAct(ctxFor(B), nk, JSON.stringify({ cmds: [{ t: 'tbuild', a: ['bastion', 200, 200] }] }), now).results?.[0].ok).toBe(false);
  });
});
