import { describe, expect, it } from 'vitest';
import { handleLoad, setupLeaderboards, transact } from '../server/src/game';
import { handleDev, handlePactCreate, handlePactJoin, handlePactOrder, handlePacts } from '../server/src/social';
import { canRaidReal } from '../src/core/realpvp';
import { standing } from '../src/core/accord';
import { FakeNakama, ctxFor } from './fakeNakama';
import { cvcFoe, cvcScores, cvcWindow, wars } from '../src/core/wars';
import type { GameState } from '../src/core/state';

const T0 = 1_700_000_000_000; // a Tuesday: Showdown prep days
const logger = { info() {}, warn() {}, error() {}, debug() {} };
const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002', C = 'cccccccc-0000-4000-8000-000000000003';

function setup() {
  const nk = new FakeNakama(); setupLeaderboards(nk, logger);
  let t = T0; const now = () => t;
  const dev = { ALLOW_DEV_RESET: 'true', OWNER_USER_IDS: `${A};${B};${C}` };
  for (const id of [A, B, C]) handleLoad(ctxFor(id, dev), nk, now);
  for (const id of [A, C]) handleDev(ctxFor(id, dev), nk, JSON.stringify({ crystals: 1000 }), now);
  handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'bw' }), now);
  const bw = handlePacts(ctxFor(B), nk, now).open.find((x) => x.tag === 'BW' || x.tag === 'bw')!.id;
  handlePactJoin(ctxFor(B), nk, JSON.stringify({ id: bw }), now);
  handlePactCreate(ctxFor(C), nk, JSON.stringify({ name: 'Kelp Reavers', tag: 'kr' }), now);
  for (const id of [A, B, C]) handleLoad(ctxFor(id), nk, now); // the week's snapshot
  return { nk, now, tick: (ms: number) => { t += ms; } };
}
/** A commander scores Showdown points (10 Dome upgrades = 1,200 prep points each). */
const score = (nk: FakeNakama, now: () => number, u: string, builds: number) => transact(nk, ctxFor(u), now, (s: GameState) => { s.stats.buildsCompleted = (s.stats.buildsCompleted ?? 0) + builds; }, logger);

describe('Real Covenant Showdown (two real Covenants)', () => {
  it('pairs real Covenants first come, first matched, and both see real totals; no simulated rival', () => {
    const { nk, now, tick } = setup();
    score(nk, now, A, 10);
    const a1 = handleLoad(ctxFor(A), nk, now).state;
    expect(cvcFoe(a1, cvcWindow(a1.now).week).id).toBe(''); // unmatched: no rival at all
    expect(cvcScores(a1).theirs).toBe(0);
    expect(cvcScores(a1).ours).toBe(1200);
    score(nk, now, C, 5);
    const c1 = handleLoad(ctxFor(C), nk, now).state;
    expect(cvcFoe(c1, cvcWindow(c1.now).week).name).toBe('Brine Wardens');
    expect(cvcScores(c1)).toMatchObject({ ours: 600, theirs: 1200 });
    score(nk, now, B, 3);
    handleLoad(ctxFor(B), nk, now);
    tick(61_000);
    const a2 = handleLoad(ctxFor(A), nk, now).state;
    expect(cvcFoe(a2, cvcWindow(a2.now).week).name).toBe('Kelp Reavers');
    expect(cvcScores(a2)).toMatchObject({ ours: 1200 + 360, theirs: 600 });
  });

  it('settles from the final real totals: the winner gets the win and the Warlord a prestige pick', () => {
    const { nk, now, tick } = setup();
    score(nk, now, A, 10); handleLoad(ctxFor(A), nk, now);
    score(nk, now, C, 5); handleLoad(ctxFor(C), nk, now);
    const end = cvcWindow(T0).endAt;
    tick(end - T0 + 60_000);
    for (let i = 0; i < 2; i++) for (const u of [A, B, C]) handleLoad(ctxFor(u), nk, now); // final totals, then the settlement
    const a = handleLoad(ctxFor(A), nk, now).state, b = handleLoad(ctxFor(B), nk, now).state, c = handleLoad(ctxFor(C), nk, now).state;
    expect(wars(a).cvc.last).toMatchObject({ won: true, ours: 1200, theirs: 600, foe: 'KR' });
    expect(wars(b).cvc.last?.won).toBe(true);
    expect(wars(c).cvc.last).toMatchObject({ won: false, ours: 600, theirs: 1200 });
    expect(handlePacts(ctxFor(A), nk, now).mine?.order.picks).toBe(1);
    expect(handlePacts(ctxFor(C), nk, now).mine?.order.picks).toBe(0);
  });
});

describe('Real Accords between real Covenants', () => {
  it('the Warlord sets an Accord; every member carries it at once; an Allied Accord blocks real raids', () => {
    const { nk, now } = setup();
    const kr = handlePacts(ctxFor(C), nk, now).mine!.tag;
    expect(handlePactOrder(ctxFor(B), nk, JSON.stringify({ op: 'accord', tag: kr, accord: 'allied' }), now).result.ok).toBe(false);
    expect(handlePactOrder(ctxFor(A), nk, JSON.stringify({ op: 'accord', tag: handlePacts(ctxFor(A), nk, now).mine!.tag, accord: 'allied' }), now).result.ok).toBe(false);
    expect(handlePactOrder(ctxFor(A), nk, JSON.stringify({ op: 'accord', tag: kr, accord: 'allied' }), now).result).toMatchObject({ ok: true });
    const b = handleLoad(ctxFor(B), nk, now).state, c = handleLoad(ctxFor(C), nk, now).state;
    expect(standing(b, kr)).toBe('allied');
    const r = canRaidReal(b, c, { ironclad: 10, rifleman: 0, sapper: 0, rally: 0 }, null, false);
    expect(r).toMatchObject({ ok: false });
    expect((r as { reason: string }).reason).toMatch(/Accord blocks attacks/);
    handlePactOrder(ctxFor(A), nk, JSON.stringify({ op: 'accord', tag: kr, accord: 'neutral' }), now);
    expect(standing(handleLoad(ctxFor(B), nk, now).state, kr)).toBe('neutral');
  });
});
