import { describe, expect, it } from 'vitest';
import { handleAct, handleLoad, setupLeaderboards, transact } from '../server/src/game';
import { handleDev, handlePactCreate, handlePactJoin, handlePacts } from '../server/src/social';
import { handleHelpAll, handleHelpList } from '../server/src/covhelp';
import { FakeNakama, ctxFor } from './fakeNakama';
import { newGame } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import * as H from '../src/core/covhelp';

const T0 = 1_700_000_000_000, MIN = 60_000;
const logger = { info() {}, warn() {}, error() {}, debug() {} };
const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002', C = 'cccccccc-0000-4000-8000-000000000003', D = 'dddddddd-0000-4000-8000-000000000004';

function setup() {
  const nk = new FakeNakama(); setupLeaderboards(nk, logger);
  let t = T0; const now = () => t;
  const dev = { ALLOW_DEV_RESET: 'true', OWNER_USER_IDS: `${A};${B};${C};${D}` };
  for (const id of [A, B, C, D]) handleLoad(ctxFor(id, dev), nk, now);
  handleDev(ctxFor(A, dev), nk, JSON.stringify({ crystals: 1000 }), now);
  handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'bw' }), now);
  const id = handlePacts(ctxFor(B), nk, now).open[0].id;
  handlePactJoin(ctxFor(B), nk, JSON.stringify({ id }), now);
  handlePactJoin(ctxFor(C), nk, JSON.stringify({ id }), now);
  handleDev(ctxFor(B, dev), nk, JSON.stringify({ resources: 900000 }), now);
  // A long upgrade (Thermal Exchanger 14 → 15), so one help never finishes it.
  transact(nk, ctxFor(B), now, (s) => { s.plots.p_magmacore.level = 20; s.plots.p_exchanger = { building: 'exchanger', level: 14 }; s.resources = { ...s.resources, obsidian: 1e8, ventgas: 1e8, rations: 1e8, orichalcum: 1e8 }; }, logger);
  return { nk, now, dev, tick: (ms: number) => { t += ms; } };
}
/** B starts a Magma Core upgrade and asks the Covenant for help. Returns the queue id and its end time. */
function bAsks(nk: FakeNakama, now: () => number) {
  const s1 = handleAct(ctxFor(B), nk, JSON.stringify({ cmds: [{ t: 'build', a: ['p_exchanger'] }] }), now);
  expect(s1.results?.[0]).toMatchObject({ ok: true });
  const q = s1.state.queues.build[0];
  const s2 = handleAct(ctxFor(B), nk, JSON.stringify({ cmds: [{ t: 'help', a: [q.id] }] }), now);
  expect(s2.results?.[0]).toMatchObject({ ok: true });
  return { qid: q.id, endAt: s2.state.queues.build[0].endAt };
}

describe('Real Covenant Help (two and three real accounts)', () => {
  it('a member\'s Help request reaches the others; Help All shaves the real timer and pays Honor', () => {
    const { nk, now } = setup();
    nk.notifications = [];
    const { qid, endAt } = bAsks(nk, now);
    // A and C hear about it live; B does not get their own ping.
    const pings = nk.notifications.filter((n) => (n.content as { kind?: string }).kind === 'help').map((n) => n.userId);
    expect(pings.sort()).toEqual([A, C].sort());
    const listA = handleHelpList(ctxFor(A), nk, now);
    expect(listA.inCovenant).toBe(true);
    expect(listA.requests).toHaveLength(1);
    expect(listA.requests[0].name).toBeTruthy();
    expect(listA.requests[0].label).toMatch(/Lv 15/);
    expect(handleHelpList(ctxFor(B), nk, now).requests).toHaveLength(0); // never your own
    const honor0 = handleLoad(ctxFor(A), nk, now).state.covenant.honor;
    const r = handleHelpAll(ctxFor(A), nk, now, logger);
    expect(r.result).toMatchObject({ ok: true, helped: 1 });
    expect(r.result.shavedMs).toBeGreaterThanOrEqual(MIN);
    expect(r.state.covenant.honor).toBe(honor0 + 3);
    const b = handleLoad(ctxFor(B), nk, now).state.queues.build.find((q) => q.id === qid)!;
    expect(b.endAt).toBeLessThanOrEqual(endAt - MIN);
    expect(b.helpsReceived).toBe(1);
    expect(nk.notifications.some((n) => n.userId === B && (n.content as { kind?: string }).kind === 'helped')).toBe(true);
    // One help per helper per request; another member can still help.
    expect(handleHelpAll(ctxFor(A), nk, now, logger).result.ok).toBe(false);
    expect(handleHelpAll(ctxFor(C), nk, now, logger).result).toMatchObject({ ok: true, helped: 1 });
    expect(handleLoad(ctxFor(B), nk, now).state.queues.build.find((q) => q.id === qid)!.helpsReceived).toBe(2);
    expect(handleHelpList(ctxFor(A), nk, now).requests).toHaveLength(0);
  });

  it('commanders outside the Covenant see nothing and cannot help', () => {
    const { nk, now } = setup();
    bAsks(nk, now);
    expect(handleHelpList(ctxFor(D), nk, now)).toMatchObject({ requests: [], inCovenant: false });
    expect(handleHelpAll(ctxFor(D), nk, now, logger).result).toMatchObject({ ok: false, reason: 'Join a Covenant first' });
  });

  it('a finished timer leaves the board; real members get no NPC helps', () => {
    const { nk, now, tick } = setup();
    const { endAt } = bAsks(nk, now);
    tick(30_000);
    // No simulated helps for a real Covenant: B's timer only moves when a real member helps.
    const b = handleLoad(ctxFor(B), nk, now).state.queues.build[0];
    expect(b.helpsReceived ?? 0).toBe(0); expect(b.endAt).toBe(endAt);
    tick(endAt - now() + MIN);
    expect(handleHelpList(ctxFor(A), nk, now).requests).toHaveLength(0);
    expect(handleHelpAll(ctxFor(A), nk, now, logger).result.ok).toBe(false);
  });
});

describe('help board rules', () => {
  it('a request stops at the requester\'s help limit', () => {
    const s = newGame(T0); advance(s, T0);
    s.pact = { id: 'g1', name: 'Brine Wardens', tag: 'BW' } as never;
    s.plots.p_magmacore.level = 20; s.plots.p_exchanger = { building: 'exchanger', level: 14 };
    s.resources = { ...s.resources, obsidian: 1e8, ventgas: 1e8, rations: 1e8, orichalcum: 1e8 };
    expect(runCommand(s, { t: 'build', a: ['p_exchanger'] }).ok).toBe(true);
    const q = s.queues.build[0];
    expect(runCommand(s, { t: 'help', a: [q.id] }).ok).toBe(true);
    const board = H.emptyBoard();
    H.syncMember(board, s, 'u1', 'Moor', s.now);
    const cap = board.reqs[0].maxHelps;
    let n = 0;
    while (H.receiveHelp(s, q.id, 'x') > 0) n++;
    expect(n).toBe(cap);
    H.syncMember(board, s, 'u1', 'Moor', s.now);
    expect(board.reqs).toHaveLength(0);
  });
});
