import { describe, expect, it } from 'vitest';
import { runCommand } from '../src/core/commands';
import { cleanChat, maskText, validName } from '../src/core/moderation';
import { REAL_RAID_LEVEL_RANGE, canRaidReal, launchRealRaid, realTravelSeconds, resolveRealRaid, scoutReal } from '../src/core/realpvp';
import { HOUR, MIN, newGame, type GameState } from '../src/core/state';
import { VEIL_BOUNCE, VEIL_CONFIRM, VEIL_COOLDOWN_MIN, veiled } from '../src/core/veil';
import { advance } from '../src/core/tick';
import { handleAct, handleLoad, setupLeaderboards } from '../server/src/game';
import {
  PACT_COST_CRYSTALS, handlePactCreate, handlePactJoin, handlePactLeave, handlePacts, handleChatList, handleChatSend, handleDev, handleRaid, handleScout, handleTargets,
} from '../server/src/social';
import { FakeNakama, ctxFor } from './fakeNakama';
import { handlePurchaseWithBeacon } from '../server/src/social';
import { COVENANT_CRATE } from '../src/core/storm';

const T0 = 1_700_000_000_000;
const logger = { info() {}, warn() {}, error() {}, debug() {} };
const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002', C = 'cccccccc-0000-4000-8000-000000000003';
const exposed = (s: GameState) => { s.pvp.veilUntil = 0; s.pvp.veilKind = null; return s; };
const squad = { ironclad: 30, rifleman: 25, sapper: 10, rally: 0 };

describe('moderation', () => {
  it('rejects bad names and masks chat, including spaced-out words', () => {
    expect(validName('Admiral Vex', 3, 16)).toMatchObject({ ok: true, value: 'Admiral Vex' });
    expect(validName('sh1t', 3, 16).ok).toBe(false);
    expect(validName('a', 3, 16).ok).toBe(false);
    expect(validName('<script>', 3, 16).ok).toBe(false);
    expect(maskText('well shit happens')).toBe('well **** happens');
    expect(maskText('you f u c k')).not.toMatch(/f u c k/);
    expect(cleanChat('  hi‮ there  ')).toBe('hi there');
    expect(cleanChat('x'.repeat(500))!.length).toBe(200);
  });
  it('rename and block are validated commands', () => {
    const s = newGame(T0);
    expect(runCommand(s, { t: 'rename', a: ['Captain Moor'] }).ok).toBe(true);
    expect(s.commander).toBe('Captain Moor');
    expect(runCommand(s, { t: 'rename', a: ['bitch'] }).ok).toBe(false);
    expect(runCommand(s, { t: 'block', a: [B] }).ok).toBe(true);
    expect(s.blocked).toEqual([B]);
  });
});

describe('real raids (core rules)', () => {
  it('travel time is stable per pair and within bounds', () => {
    expect(realTravelSeconds(A, B)).toBe(realTravelSeconds(B, A));
    expect(realTravelSeconds(A, B)).toBeGreaterThanOrEqual(90);
    expect(realTravelSeconds(A, B)).toBeLessThanOrEqual(300);
  });
  it('blocks raids on protected, out-of-range or allied players', () => {
    const att = exposed(newGame(T0)), def = newGame(T0);
    expect((canRaidReal(att, def, squad, null, false) as { reason?: string }).reason).toBe(VEIL_BOUNCE);
    exposed(def);
    expect((canRaidReal(att, def, squad, null, true) as { reason?: string }).reason).toMatch(/Covenant/);
    def.plots.p_magmacore.level = 1 + REAL_RAID_LEVEL_RANGE + 1;
    expect((canRaidReal(att, def, squad, null, false) as { reason?: string }).reason).toMatch(/Magma Core levels/);
    def.plots.p_magmacore.level = 1;
    expect(canRaidReal(att, def, { ironclad: 99999, rifleman: 0, sapper: 0, rally: 0 }, null, false).ok).toBe(false);
    expect(canRaidReal(att, def, squad, null, false).ok).toBe(true);
  });
  it('a veiled attacker must agree to shatter the Ghost Veil before scouting or raiding', () => {
    const att = newGame(T0), def = exposed(newGame(T0));
    expect(canRaidReal(att, def, squad, null, false)).toEqual({ ok: false, reason: VEIL_CONFIRM });
    expect(scoutReal(att, def, B, 'Moor')).toMatchObject({ ok: false, reason: VEIL_CONFIRM });
    expect(veiled(att)).toBe(true);
    // Anything else wrong with the raid is reported first: the prompt is only for a raid that would go ahead.
    expect((canRaidReal(att, def, { ironclad: 99999, rifleman: 0, sapper: 0, rally: 0 }, null, false) as { reason?: string }).reason).not.toBe(VEIL_CONFIRM);
    expect(canRaidReal(att, def, squad, null, false, true).ok).toBe(true);
    launchRealRaid(att, A, 'Vex', def, B, 'Moor', squad, null, 'raid_0');
    expect(veiled(att)).toBe(false);
    expect(att.pvp.veilCooldownUntil).toBe(att.now + VEIL_COOLDOWN_MIN * MIN);
  });
  it('a winning raid moves loot, wounds troops and raises an Emergency Ghost Veil over the defender', () => {
    const att = exposed(newGame(T0)), def = exposed(newGame(T0));
    att.troops = { ironclad: 300, rifleman: 300, sapper: 300, rally: 0 };
    def.troops = { ironclad: 5, rifleman: 5, sapper: 5, rally: 0 };
    for (const r of ['obsidian', 'ventgas', 'rations', 'orichalcum'] as const) def.resources[r] = 50_000;
    launchRealRaid(att, A, 'Vex', def, B, 'Moor', { ironclad: 100, rifleman: 100, sapper: 100, rally: 0 }, null, 'raid_1');
    expect(def.pvp.realIncoming).toHaveLength(1);
    expect(att.troops.ironclad).toBe(200);
    const m = att.marches[0];
    att.now = def.now = m.arriveAt;
    const out = resolveRealRaid(att, 'Vex', def, 'Moor', m);
    expect(out.attackerWon).toBe(true);
    const taken = Object.values(out.loot).reduce((a, b) => a + (b ?? 0), 0);
    expect(taken).toBeGreaterThan(0);
    expect(def.resources.obsidian).toBeLessThan(50_000);
    expect(def.pvp.veilUntil).toBeGreaterThan(def.now);
    expect(def.pvp.veilKind).toBe('emergency');
    expect(def.pvp.realIncoming).toHaveLength(0);
    expect(att.pvp.history[0]).toMatchObject({ dir: 'out', won: true, real: true });
    expect(def.pvp.history[0]).toMatchObject({ dir: 'in', won: false, real: true });
    // The march then comes home with the loot.
    const before = att.resources.obsidian;
    advance(att, m.returnAt + 1);
    expect(att.marches).toHaveLength(0);
    expect(att.resources.obsidian).toBeGreaterThan(before);
  });
  it('a raid that arrives at a veiled dome bounces with no battle', () => {
    const att = exposed(newGame(T0)), def = exposed(newGame(T0));
    launchRealRaid(att, A, 'Vex', def, B, 'Moor', squad, null, 'raid_2');
    def.pvp.veilUntil = T0 + 10 * HOUR; def.pvp.veilKind = '24h';
    const loot = { ...def.resources };
    const out = resolveRealRaid(att, 'Vex', def, 'Moor', att.marches[0]);
    expect(out.bounced).toBe(true);
    expect(att.marches[0].squad).toEqual(squad);
    expect(def.resources).toEqual(loot);
    expect(att.pvp.history[0]).toMatchObject({ dir: 'out', veil: true });
    expect(def.pvp.history[0]).toMatchObject({ dir: 'in', veil: true });
    for (const side of [att, def]) expect(side.log.some((l) => l.text.includes(VEIL_BOUNCE))).toBe(true);
  });
  it('the client tick never settles a real raid on its own', () => {
    const att = exposed(newGame(T0)), def = exposed(newGame(T0));
    launchRealRaid(att, A, 'Vex', def, B, 'Moor', squad, null, 'raid_3');
    advance(att, T0 + 2 * HOUR);
    expect(att.marches).toHaveLength(1);
    expect(att.marches[0].resolved).toBe(false);
  });
});

describe('multiplayer server handlers', () => {
  const setup = () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    let t = T0; const now = () => t;
    const dev = { ALLOW_DEV_RESET: 'true', OWNER_USER_IDS: `${A};${B};${C}` };
    for (const id of [A, B, C]) handleLoad(ctxFor(id, dev), nk, now);
    return { nk, now, dev, advance: (ms: number) => { t += ms; } };
  };

  it('lists real players as targets, scouts and raids them; the defender settles it on login', () => {
    const { nk, now, dev, advance: tick } = setup();
    handleDev(ctxFor(A, dev), nk, JSON.stringify({ endPeace: true, troops: 200 }), now);
    handleDev(ctxFor(B, dev), nk, JSON.stringify({ endPeace: true, resources: 60000 }), now);
    const targets = handleTargets(ctxFor(A), nk, now).targets;
    expect(targets.map((x) => x.id)).toEqual(expect.arrayContaining([B, C]));
    expect(targets.find((x) => x.id === C)!.protected).toBe(true);
    expect(handleScout(ctxFor(A), nk, JSON.stringify({ target: B }), now).intel).toBeDefined();
    const raid = handleRaid(ctxFor(A), nk, JSON.stringify({ target: B, squad: { ironclad: 50, rifleman: 40, sapper: 30, rally: 0 }, hero: '' }), now);
    expect(raid.result).toEqual({ ok: true });
    expect(handleRaid(ctxFor(A), nk, JSON.stringify({ target: C, squad, hero: '' }), now).result.reason).toBe(VEIL_BOUNCE);
    tick(10 * 60_000);
    const b = handleLoad(ctxFor(B), nk, now).state;
    expect(b.pvp.history[0]).toMatchObject({ real: true, dir: 'in' });
    const a = handleLoad(ctxFor(A), nk, now).state;
    expect(a.pvp.history[0]).toMatchObject({ real: true, dir: 'out' });
    expect(a.marches.filter((m) => m.target.type === 'realplayer')).toHaveLength(0);
  });

  it('a veiled commander is asked before the server lets a scout or raid through, and going ahead shatters the veil', () => {
    const { nk, now, dev } = setup();
    handleDev(ctxFor(A, dev), nk, JSON.stringify({ troops: 200 }), now); // A keeps the Newcomer Ghost Veil
    handleDev(ctxFor(B, dev), nk, JSON.stringify({ endPeace: true }), now);
    expect(handleScout(ctxFor(A), nk, JSON.stringify({ target: B }), now).result).toEqual({ ok: false, reason: VEIL_CONFIRM });
    expect(handleRaid(ctxFor(A), nk, JSON.stringify({ target: B, squad, hero: '' }), now).result).toEqual({ ok: false, reason: VEIL_CONFIRM });
    expect(veiled(handleLoad(ctxFor(A), nk, now).state)).toBe(true);
    const scouted = handleScout(ctxFor(A), nk, JSON.stringify({ target: B, shatter: true }), now);
    expect(scouted.intel).toBeDefined();
    expect(veiled(scouted.state)).toBe(false);
    expect(scouted.state.pvp.veilCooldownUntil).toBeGreaterThan(scouted.state.now);
    // With the veil gone the raid needs no further go-ahead.
    expect(handleRaid(ctxFor(A), nk, JSON.stringify({ target: B, squad, hero: '' }), now).result).toEqual({ ok: true });
  });

  it('rejects malformed raid requests', () => {
    const { nk, now } = setup();
    expect(() => handleRaid(ctxFor(A), nk, JSON.stringify({ target: A, squad }), now)).toThrow();
    expect(() => handleRaid(ctxFor(A), nk, JSON.stringify({ target: B, squad: { ironclad: -5, rifleman: 0, sapper: 0, rally: 0 } }), now)).toThrow(/Invalid troops/);
    expect(() => handleRaid(ctxFor(A), nk, JSON.stringify({ target: 'not-a-user', squad }), now)).toThrow();
  });

  it('Covenant Supply Beacon: a Surge Supply pack sends every other member a crate and a chat line', () => {
    const { nk, now, dev } = setup();
    handleDev(ctxFor(A, dev), nk, JSON.stringify({ crystals: 1000 }), now);
    handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'bw' }), now);
    handlePactJoin(ctxFor(B), nk, JSON.stringify({ id: handlePacts(ctxFor(B), nk, now).open[0].id }), now);
    const before = { b: handleLoad(ctxFor(B), nk, now).state, c: handleLoad(ctxFor(C), nk, now).state };
    const out = handlePurchaseWithBeacon(ctxFor(A, { ALLOW_MOCK_PAYMENTS: 'true' }), nk, JSON.stringify({ ref: 'surge_overdrive_kit', provider: 'mock', receipt: 'mock-surge-1' }), now);
    expect(out.purchase).toMatchObject({ ok: true });
    expect(out.crates).toBe(1);
    expect(out.state.storm?.fuelCells).toBeGreaterThanOrEqual(2);
    const b = handleLoad(ctxFor(B), nk, now).state, c = handleLoad(ctxFor(C), nk, now).state;
    expect(b.resources.ventgas - before.b.resources.ventgas).toBeGreaterThanOrEqual(COVENANT_CRATE.ventgas - 1);
    expect(b.storm?.crates).toBe(1);
    expect(c.storm?.crates ?? 0).toBe(0); // not a member
    expect(handleChatList(ctxFor(B), nk, JSON.stringify({ channel: 'pact' }), now).messages.at(-1)?.text).toMatch(/Covenant Supply Beacon/);
    // An ordinary purchase lights nothing.
    expect(handlePurchaseWithBeacon(ctxFor(A, { ALLOW_MOCK_PAYMENTS: 'true' }), nk, JSON.stringify({ ref: 'crystal_pack_s', provider: 'mock', receipt: 'mock-crystals-1' }), now).crates).toBeUndefined();
  });

  it('Covenants: found (costs Crystals), join, chat, no friendly raids, leadership hand-off', () => {
    const { nk, now, dev } = setup();
    expect(handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'bw' }), now).result.reason).toMatch(/500 Crystals/);
    handleDev(ctxFor(A, dev), nk, JSON.stringify({ crystals: 1000 }), now);
    expect(handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'bw' }), now).result.ok).toBe(true);
    const a = handleLoad(ctxFor(A), nk, now).state;
    expect(a.pact?.tag).toBe('BW');
    expect(a.crystals).toBe(newGame(T0).crystals + 1000 - PACT_COST_CRYSTALS);
    expect(handlePactCreate(ctxFor(B), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'XX' }), now).result.ok).toBe(false);
    const gid = handlePacts(ctxFor(B), nk, now).open[0].id;
    expect(handlePactJoin(ctxFor(B), nk, JSON.stringify({ id: gid }), now).mine?.roster).toHaveLength(2);
    handleChatSend(ctxFor(A), nk, JSON.stringify({ channel: 'pact', text: 'Rally at the vent' }), now);
    expect(handleChatList(ctxFor(B), nk, JSON.stringify({ channel: 'pact' }), now).messages.at(-1)).toMatchObject({ text: 'Rally at the vent', tag: 'BW' });
    expect(() => handleChatList(ctxFor(C), nk, JSON.stringify({ channel: 'pact' }), now)).toThrow(/Join a Covenant/);
    handleDev(ctxFor(A, dev), nk, JSON.stringify({ endPeace: true }), now);
    handleDev(ctxFor(B, dev), nk, JSON.stringify({ endPeace: true }), now);
    expect(handleRaid(ctxFor(A), nk, JSON.stringify({ target: B, squad, hero: '' }), now).result.reason).toMatch(/Covenant member/);
    // Leader leaves: B inherits leadership instead of the pact becoming leaderless.
    // Leader leaves: they must name an heir first; B then leads instead of the pact becoming leaderless.
    const refused = handlePactLeave(ctxFor(A), nk, now).result;
    expect(refused.ok).toBe(false);
    expect(refused.reason).toMatch(/Choose who leads/);
    expect(handlePactLeave(ctxFor(A), nk, now, undefined, JSON.stringify({ heir: B })).result.ok).toBe(true);
    expect(handlePacts(ctxFor(B), nk, now).mine?.roster[0]).toMatchObject({ role: 'leader', you: true });
  });

  it('chat: masks profanity, rate-limits, hides blocked players', () => {
    const { nk, now } = setup();
    const out = handleChatSend(ctxFor(B), nk, JSON.stringify({ channel: 'world', text: 'what the shit' }), now);
    expect(out.messages.at(-1)!.text).toBe('what the ****');
    expect(() => { for (let i = 0; i < 5; i++) handleChatSend(ctxFor(B), nk, JSON.stringify({ channel: 'world', text: `hi ${i}` }), now); }).toThrow(/Slow down/);
    handleAct(ctxFor(A), nk, JSON.stringify({ cmds: [{ t: 'block', a: [B] }] }), now);
    expect(handleChatList(ctxFor(A), nk, JSON.stringify({ channel: 'world' }), now).messages.some((m) => m.senderId === B)).toBe(false);
    expect(handleChatList(ctxFor(C), nk, JSON.stringify({ channel: 'world' }), now).messages.some((m) => m.senderId === B)).toBe(true);
  });

  it('testing helpers are off unless the server enables them', () => {
    const { nk, now } = setup();
    expect(() => handleDev(ctxFor(A), nk, JSON.stringify({ crystals: 100 }), now)).toThrow(/disabled/);
  });
});
