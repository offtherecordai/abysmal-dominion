// The Covenant charter (tier titles, Warlord Badges, locks, Covenant Flags), its privacy rules, Private chat and
// the shop's membership gate, offline and against the server module.
import { describe, expect, it } from 'vitest';
import * as O from '../src/core/covorder';
import * as C from '../src/core/covenant';
import { runCommand } from '../src/core/commands';
import { armyMods } from '../src/core/actions';
import { newGame } from '../src/core/state';
import { COVENANTS } from '../src/data/covenant';
import { handleLoad, setupLeaderboards } from '../server/src/game';
import { handleChatList, handleChatPeek, handleChatSend, handleDev, handlePactCreate, handlePactJoin, handlePactOrder, handlePacts } from '../server/src/social';
import { FakeNakama, ctxFor } from './fakeNakama';

const T0 = 1_700_000_000_000;
const logger = { info() {}, warn() {}, error() {}, debug() {} };
const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002', D = 'dddddddd-0000-4000-8000-000000000004';
const run = (s: ReturnType<typeof newGame>, t: string, ...a: unknown[]) => runCommand(s, { t, a });

describe('charter rules (core/covorder)', () => {
  it('default tier titles, and the Warlord edits them within limits', () => {
    const o = O.newOrder();
    expect([1, 2, 3, 4, 5].map((t) => O.titleOf(o, t as O.TierLevel))).toEqual(['Recruit', 'Officer', 'Commander', 'Admiral', 'Warlord']);
    expect(O.titleOf(o, 4, true)).toBe('Admirals');
    const t = o.titles.map((p) => [...p] as [string, string]);
    t[0] = ['', 'Deckhands'];
    expect(O.setTitles(o, t).ok).toBe(false);
    t[0] = ['x'.repeat(O.TITLE_MAX + 1), 'Deckhands'];
    expect(O.setTitles(o, t).ok).toBe(false);
    t[0] = ['Deckhand', 'Deckhands'];
    expect(O.setTitles(o, t).ok).toBe(true);
    expect(O.titleOf(o, 1)).toBe('Deckhand');
    O.setLock(o, 'titles', true);
    expect(O.setTitles(o, O.DEFAULT_TITLES.map((p) => [...p] as [string, string]))).toMatchObject({ ok: false });
  });
  it('each badge has one holder; a member carries two at most', () => {
    const o = O.newOrder();
    expect(O.setBadge(o, 'm1', 'bravery', true).ok).toBe(true);
    expect(O.setBadge(o, 'm2', 'bravery', true).ok).toBe(true);
    expect(O.badgesOf(o, 'm1')).toEqual([]);
    expect(O.badgesOf(o, 'm2')).toEqual(['bravery']);
    O.setBadge(o, 'm2', 'priceless', true);
    expect(O.setBadge(o, 'm2', 'ironhull', true).ok).toBe(false);
  });
  it('flags: 1–5 open, 6–10 on team scores, 11–15 one pick per #1 finish (once per battle)', () => {
    const o = O.newOrder();
    expect([1, 2, 3, 4, 5].every((id) => O.flagUnlocked(o, id))).toBe(true);
    expect(O.flagUnlocked(o, 6)).toBe(false);
    O.addTeam(o, 'gifts', 60);
    expect(O.flagUnlocked(o, 6)).toBe(true);
    expect(O.equipFlag(o, 7).ok).toBe(false);
    expect(O.equipFlag(o, 6).ok).toBe(true);
    expect(O.pickFlag(o, 11).ok).toBe(false);
    expect(O.creditWin(o, 'cit1')).toBe(true);
    expect(O.creditWin(o, 'cit1')).toBe(false);
    expect(O.pickFlag(o, 11).ok).toBe(true);
    expect(O.flagUnlocked(o, 11)).toBe(true);
    expect(O.pickFlag(o, 12).ok).toBe(false);
  });
  it('badges are visible inside the same Covenant only', () => {
    expect(O.badgesVisible('g1', 'g1')).toBe(true);
    expect(O.badgesVisible('g1', 'g2')).toBe(false);
    expect(O.badgesVisible(null, 'g1')).toBe(false);
  });
});

describe('charter offline: the founder is the Warlord', () => {
  it('Warlord-only actions, locks enforced in the command handlers, and badges in the battle maths', () => {
    const s = newGame(T0); s.crystals = 5000;
    expect(run(s, 'covfound', 'Founding Fathers', 'USA').ok).toBe(true);
    const m = C.covMembers(s, 1000)[0];
    expect(run(s, 'covtier', m.id, 2).ok).toBe(true);
    expect(C.covMembers(s, 1000).find((x) => x.id === m.id)?.tier).toBe(2);
    const atk0 = armyMods(s, []).attackPct;
    expect(run(s, 'covbadge', 'you', 'priceless', true).ok).toBe(true);
    expect(armyMods(s, []).attackPct).toBe(atk0 + 25);
    expect(run(s, 'covlock', 'members', true).ok).toBe(true);
    expect(run(s, 'covremove', m.id)).toMatchObject({ ok: false });
    expect(run(s, 'covlock', 'disband', true).ok).toBe(true);
    expect(run(s, 'covdisband').ok).toBe(false);
    expect(run(s, 'covleave').ok).toBe(false);
    expect(run(s, 'covlock', 'rename', true).ok).toBe(true);
    expect(run(s, 'covrename', 'New Name', 'NEW').ok).toBe(false);
    expect(run(s, 'covflag', 2).ok).toBe(false);
  });
  it('a member who joined is not the Warlord', () => {
    const s = newGame(T0);
    expect(run(s, 'covjoin', COVENANTS[0].id).ok).toBe(true);
    expect(run(s, 'covlock', 'members', true)).toMatchObject({ ok: false, reason: 'Only the Warlord can do that' });
  });
  it('the shop and the Covenant screen read one membership: server mode counts too', () => {
    const s = newGame(T0);
    expect(C.isMember(s)).toBe(false);
    s.pact = { id: 'g1', name: 'Founding Fathers', tag: 'USA' } as typeof s.pact;
    expect(C.membership(s)).toMatchObject({ tag: 'USA', server: true });
    expect(C.isMember(s)).toBe(true);
  });
});

describe('charter on the server', () => {
  const setup = () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    const t = T0, now = () => t, dev = { ALLOW_DEV_RESET: 'true', OWNER_USER_IDS: `${A};${B};${D}` };
    for (const id of [A, B, D]) handleLoad(ctxFor(id, dev), nk, now);
    handleDev(ctxFor(A, dev), nk, JSON.stringify({ crystals: 1000 }), now);
    handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Founding Fathers', tag: 'USA' }), now);
    const gid = handlePacts(ctxFor(B), nk, now).open[0].id;
    handlePactJoin(ctxFor(B), nk, JSON.stringify({ id: gid }), now);
    return { nk, now, gid };
  };
  const order = (nk: FakeNakama, now: () => number, who: string, body: Record<string, unknown>) => handlePactOrder(ctxFor(who), nk, JSON.stringify(body), now, logger);

  it('the Warlord awards a badge: it lands on the member’s save and shows in the Covenant roster only', () => {
    const { nk, now } = setup();
    expect(order(nk, now, A, { op: 'badge', member: B, badge: 'bravery', on: true }).result.ok).toBe(true);
    expect(handleLoad(ctxFor(B), nk, now).state.covBadges).toEqual(['bravery']);
    const mine = handlePacts(ctxFor(B), nk, now).mine!;
    expect(mine.roster.find((r) => r.id === B)?.badges).toEqual(['bravery']);
    expect(mine.roster.find((r) => r.id === A)?.tier).toBe(5);
    // What outsiders see of a Covenant carries no badges and no roster.
    const open = JSON.stringify(handlePacts(ctxFor(D), nk, now).open);
    expect(open).not.toContain('bravery');
    expect(open).not.toContain('badges');
  });
  it('only the Warlord changes the charter; locks bind everyone', () => {
    const { nk, now, gid } = setup();
    expect(order(nk, now, B, { op: 'lock', lock: 'recruit', on: true }).result).toMatchObject({ ok: false, reason: 'Only the Warlord can do that' });
    expect(order(nk, now, A, { op: 'lock', lock: 'recruit', on: true }).result.ok).toBe(true);
    expect(handlePactJoin(ctxFor(D), nk, JSON.stringify({ id: gid }), now).result).toMatchObject({ ok: false });
    expect(order(nk, now, A, { op: 'lock', lock: 'members', on: true }).result.ok).toBe(true);
    expect(order(nk, now, A, { op: 'remove', member: B }).result.ok).toBe(false);
    expect(order(nk, now, A, { op: 'tier', member: B, tier: 4 }).result.ok).toBe(false);
    expect(order(nk, now, A, { op: 'lock', lock: 'members', on: false }).result.ok).toBe(true);
    expect(order(nk, now, A, { op: 'tier', member: B, tier: 4 }).result.ok).toBe(true);
    const titles = O.DEFAULT_TITLES.map((p) => [...p]); titles[3] = ['Captain', 'Captains'];
    expect(order(nk, now, A, { op: 'titles', titles }).result.ok).toBe(true);
    const mine = handlePacts(ctxFor(B), nk, now).mine!;
    expect(O.titleOf(mine.order, mine.roster.find((r) => r.id === B)!.tier)).toBe('Captain');
  });
  it('Private chat reaches only the two commanders; the mini-chat bar peeks at all three channels', () => {
    const { nk, now } = setup();
    expect(() => handleChatSend(ctxFor(A), nk, JSON.stringify({ channel: 'private', text: 'hi' }), now)).toThrow(/Pick a commander/);
    handleChatSend(ctxFor(A), nk, JSON.stringify({ channel: 'private', to: B, text: '@user_bbbb join the rally' }), now);
    expect(handleChatList(ctxFor(B), nk, JSON.stringify({ channel: 'private' }), now).messages.at(-1)).toMatchObject({ text: '@user_bbbb join the rally', you: false });
    expect(handleChatList(ctxFor(D), nk, JSON.stringify({ channel: 'private' }), now).messages).toEqual([]);
    handleChatSend(ctxFor(A), nk, JSON.stringify({ channel: 'world', text: 'hello universe' }), now);
    const peek = handleChatPeek(ctxFor(B), nk, now);
    expect(peek.world.at(-1)?.text).toBe('hello universe');
    expect(peek.private).toHaveLength(1);
  });
});
