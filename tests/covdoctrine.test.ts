import { describe, expect, it } from 'vitest';
import { handleAct, handleLoad, setupLeaderboards, transact } from '../server/src/game';
import { handleDev, handlePactCreate, handlePactJoin, handlePactOrder, handlePacts } from '../server/src/social';
import { FakeNakama, ctxFor } from './fakeNakama';
import { covenantBonus } from '../src/core/economy';
import { doctrineXpNeed } from '../src/data/covenant';
import type { GameState } from '../src/core/state';

const T0 = 1_700_000_000_000;
const logger = { info() {}, warn() {}, error() {}, debug() {} };
const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002', C = 'cccccccc-0000-4000-8000-000000000003';

function setup() {
  const nk = new FakeNakama(); setupLeaderboards(nk, logger);
  let t = T0; const now = () => t;
  const dev = { ALLOW_DEV_RESET: 'true', OWNER_USER_IDS: `${A};${B};${C}` };
  for (const id of [A, B, C]) handleLoad(ctxFor(id, dev), nk, now);
  handleDev(ctxFor(A, dev), nk, JSON.stringify({ crystals: 1000 }), now);
  handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'bw' }), now);
  handlePactJoin(ctxFor(B), nk, JSON.stringify({ id: handlePacts(ctxFor(B), nk, now).open[0].id }), now);
  for (const u of [A, B, C]) transact(nk, ctxFor(u), now, (s: GameState) => { s.resources = { ...s.resources, obsidian: 1e7, ventgas: 1e7, orichalcum: 1e7 }; }, logger);
  return { nk, now, tick: (ms: number) => { t += ms; } };
}
const donate = (nk: FakeNakama, now: () => number, u: string, n: number) => handleAct(ctxFor(u), nk, JSON.stringify({ cmds: Array.from({ length: n }, () => ({ t: 'donate', a: ['hull', 'alloy'] })) }), now);

describe('Real Covenant Doctrines (shared between real members)', () => {
  it('donations from two members build one shared Doctrine that both saves carry', () => {
    const { nk, now } = setup();
    const a = donate(nk, now, A, 10);
    expect(a.results?.every((r) => r.ok)).toBe(true);
    expect(a.state.pactDonated ?? []).toHaveLength(0); // drained to the Covenant's table
    const afterA = a.state.pactDoctrines?.hull;
    expect((afterA?.level ?? 0) * 1e6 + (afterA?.xp ?? 0)).toBeGreaterThan(0);
    const b = donate(nk, now, B, 10);
    const shared = b.state.pactDoctrines!.hull!;
    // B's donations landed on top of A's, not on a private table.
    const total = (lv: number, xp: number) => { let t = xp; for (let i = 0; i < lv; i++) t += doctrineXpNeed(i); return t; };
    expect(total(shared.level, shared.xp)).toBe(2 * total(afterA!.level, afterA!.xp));
    // A sees the shared table on the next load, and the buff reads it.
    const a2 = handleLoad(ctxFor(A), nk, now).state;
    expect(a2.pactDoctrines?.hull).toEqual(shared);
    if (shared.level > 0) expect(covenantBonus(a2, 'hull')).toBeGreaterThan(0);
  });

  it('a commander outside a real Covenant cannot feed it; donations are counted once', () => {
    const { nk, now } = setup();
    const c = donate(nk, now, C, 1);
    expect(c.results?.[0]).toMatchObject({ ok: false });
    const a = donate(nk, now, A, 3);
    const once = JSON.stringify(a.state.pactDoctrines);
    // Loading again does not re-add anything.
    expect(JSON.stringify(handleLoad(ctxFor(A), nk, now).state.pactDoctrines)).toBe(once);
    expect(JSON.stringify(handleLoad(ctxFor(B), nk, now).state.pactDoctrines)).toBe(once);
  });
});

describe('Covenant announcement (Warlord only, shared by every member)', () => {
  it('the Warlord pins a filtered announcement; members see it and are notified; members cannot post', () => {
    const { nk, now } = setup();
    nk.notifications = [];
    const r = handlePactOrder(ctxFor(A), nk, JSON.stringify({ op: 'notice', text: 'Rally on the Kraken at 20:00' }), now);
    expect(r.result).toMatchObject({ ok: true });
    expect(handlePacts(ctxFor(B), nk, now).mine?.order.notice?.text).toBe('Rally on the Kraken at 20:00');
    expect(nk.notifications.some((n) => n.userId === B && (n.content as { kind?: string }).kind === 'notice')).toBe(true);
    expect(handlePactOrder(ctxFor(B), nk, JSON.stringify({ op: 'notice', text: 'hi' }), now).result.ok).toBe(false);
    expect(handlePactOrder(ctxFor(A), nk, JSON.stringify({ op: 'notice', text: 'x'.repeat(250) }), now).result.ok).toBe(false);
    handlePactOrder(ctxFor(A), nk, JSON.stringify({ op: 'notice', text: '' }), now);
    expect(handlePacts(ctxFor(B), nk, now).mine?.order.notice).toBeUndefined();
  });
});
