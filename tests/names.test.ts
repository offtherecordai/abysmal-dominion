import { describe, expect, it } from 'vitest';
import { MIN, newGame } from '../src/core/state';
import { runCommand } from '../src/core/commands';
import { NAME_MAX, NAME_TAKEN, nameKey, suggestNames, uniqueCallsign } from '../src/core/profile';
import { rivals } from '../src/core/social';
import { spawnDome } from '../src/core/warden';
import { handleAct, handleLeaderboard, handleLoad, setupLeaderboards, COLLECTION, KEY } from '../server/src/game';
import { DOME_MOVED, readRegistry } from '../server/src/sectors';
import { FakeNakama, ctxFor } from './fakeNakama';

const T0 = Date.UTC(2026, 0, 1);
const setup = () => { const nk = new FakeNakama(); setupLeaderboards(nk, { info() {}, warn() {}, error() {}, debug() {} }); return nk; };
const rename = (nk: FakeNakama, user: string, name: string, at = T0 + 5 * MIN) => handleAct(ctxFor(user), nk, JSON.stringify({ cmds: [{ t: 'rename', a: [name] }] }), () => at);
const names = (nk: FakeNakama) => Object.values(readRegistry(nk).domes).map((d) => d.name);

describe('one commander name per server', () => {
  it('gives every new commander a callsign of their own instead of "Commander"', () => {
    const nk = setup();
    const users = Array.from({ length: 40 }, (_, i) => `user-${i}`);
    const got = users.map((u) => handleLoad(ctxFor(u), nk, () => T0).state.commander);
    expect(new Set(got.map(nameKey)).size).toBe(40);
    for (const n of got) { expect(nameKey(n)).not.toBe('commander'); expect(n.length).toBeLessThanOrEqual(NAME_MAX); }
    expect(names(nk).sort()).toEqual([...got].sort());
    // stable: loading again keeps the callsign
    expect(handleLoad(ctxFor('user-3'), nk, () => T0 + MIN).state.commander).toBe(got[3]);
    expect(handleLoad(ctxFor('user-3'), nk, () => T0 + MIN).state.log.filter((l) => l.text.includes('Your callsign is')).length).toBe(1);
  });

  it('refuses a taken name whatever its casing, suggests free ones, and keeps the chosen casing', () => {
    const nk = setup();
    handleLoad(ctxFor('user-a'), nk, () => T0); const b0 = handleLoad(ctxFor('user-b'), nk, () => T0).state.commander;
    const ok = rename(nk, 'user-a', 'Captain Vex');
    expect(ok.results![0]).toMatchObject({ ok: true, name: 'Captain Vex' }); expect(ok.state.commander).toBe('Captain Vex');
    for (const tryName of ['Captain Vex', 'captain vex', '  CAPTAIN VEX ']) {
      const r = rename(nk, 'user-b', tryName);
      expect(r.results![0].ok).toBe(false); expect(r.results![0].reason).toContain(NAME_TAKEN); expect(r.results![0].reason).toMatch(/Try .+/);
      expect(r.state.commander).toBe(b0);
    }
    expect(rename(nk, 'user-b', 'Commander').results![0].ok).toBe(false);
    // the owner may change the casing of their own name; a freed name can be claimed
    expect(rename(nk, 'user-a', 'CAPTAIN VEX').state.commander).toBe('CAPTAIN VEX');
    expect(rename(nk, 'user-a', 'Deepwater').results![0].ok).toBe(true);
    expect(rename(nk, 'user-b', 'captain vex').results![0].ok).toBe(true);
    expect(names(nk).sort()).toEqual(['Deepwater', 'captain vex']);
    expect(rename(nk, 'user-b', 'Deepwater').state.sector?.names).toBeUndefined();
  });

  it('suggestions are free, valid and close to the wish', () => {
    const taken = new Set(['vex', 'abcdefghijklmnopqr']);
    for (const want of ['Vex', 'Abcdefghijklmnopqr']) {
      const alt = suggestNames(want, taken);
      expect(alt.length).toBe(3);
      for (const n of alt) { expect(taken.has(nameKey(n))).toBe(false); expect(n.length).toBeLessThanOrEqual(NAME_MAX); expect(n.startsWith(want.slice(0, 3))).toBe(true); }
    }
    expect(uniqueCallsign('x', new Set())).toBe(uniqueCallsign('x', new Set()));
    const first = uniqueCallsign('x', new Set()); expect(uniqueCallsign('x', new Set([nameKey(first)]))).not.toBe(first);
  });

  it('two commanders racing for one name cannot both get it', () => {
    const nk = setup();
    handleLoad(ctxFor('user-a'), nk, () => T0); handleLoad(ctxFor('user-b'), nk, () => T0);
    // user-b's rename lands between user-a's read and write: user-a's write fails its version check and is retried
    let raced = false;
    const write = nk.storageWrite.bind(nk);
    nk.storageWrite = (reqs) => { if (!raced && reqs.some((r) => r.userId === 'user-a')) { raced = true; expect(rename(nk, 'user-b', 'Leviathan').results![0].ok).toBe(true); } return write(reqs); };
    const r = rename(nk, 'user-a', 'leviathan');
    expect(raced).toBe(true); expect(r.results![0].ok).toBe(false); expect(r.results![0].reason).toContain(NAME_TAKEN);
    expect(names(nk).filter((n) => nameKey(n) === 'leviathan')).toEqual(['Leviathan']);
  });

  it('separates commanders who shared a name before names were unique', () => {
    const nk = setup();
    for (const u of ['user-a', 'user-b', 'user-c']) handleLoad(ctxFor(u), nk, () => T0);
    // put the old world back: three saves and registry entries all called "Commander", two also sharing a custom name
    const force = (u: string, name: string) => {
      const [o] = nk.storageRead([{ collection: COLLECTION, key: KEY, userId: u }]);
      nk.storageWrite([{ collection: COLLECTION, key: KEY, userId: u, value: { ...o.value, commander: name }, version: o.version, permissionRead: 1, permissionWrite: 0 }]);
      const reg = readRegistry(nk); reg.domes[u].name = name;
      nk.storageWrite([{ collection: 'world', key: 'domes', userId: '00000000-0000-0000-0000-000000000000', value: { domes: reg.domes }, version: reg.version, permissionRead: 0, permissionWrite: 0 }]);
    };
    force('user-a', 'Rook'); force('user-b', 'rook'); force('user-c', 'Commander');
    const a = handleLoad(ctxFor('user-a'), nk, () => T0 + MIN).state.commander, b = handleLoad(ctxFor('user-b'), nk, () => T0 + MIN).state.commander, c = handleLoad(ctxFor('user-c'), nk, () => T0 + MIN).state.commander;
    expect(a).toBe('Rook'); expect(nameKey(b)).not.toBe('rook'); expect(nameKey(c)).not.toBe('commander');
    expect(new Set(names(nk).map(nameKey)).size).toBe(3);
  });

  it('a rename reaches the sector, the leaderboard and the map of neighbours', () => {
    const nk = setup();
    handleLoad(ctxFor('user-a'), nk, () => T0); handleLoad(ctxFor('user-b'), nk, () => T0);
    const A = readRegistry(nk).domes['user-a'], B = readRegistry(nk).domes['user-b'];
    const close = Math.max(Math.abs(A.X - B.X), Math.abs(A.Y - B.Y)) <= 60;
    nk.notifications.length = 0;
    rename(nk, 'user-a', 'Tidecaller');
    const sent = nk.notifications.filter((n) => n.code === DOME_MOVED);
    if (close) {
      expect(sent.map((n) => n.userId)).toEqual(['user-b']);
      expect(sent[0].content).toMatchObject({ id: 'user-a', name: 'Tidecaller', renamed: true });
      expect(handleLoad(ctxFor('user-b'), nk, () => T0 + 6 * MIN).state.sector!.domes.find((d) => d.id === 'user-a')!.name).toBe('Tidecaller');
    }
    expect(handleLeaderboard(ctxFor('user-a'), nk, JSON.stringify({ board: 'power' })).rows.find((r) => r.you)!.name).toBe('Tidecaller');
  });

  it('offline play has no server list: renaming works, and computer-controlled rivals all have different names', () => {
    const s = newGame(T0);
    expect(runCommand(s, { t: 'rename', a: ['Solo Diver'] }).ok).toBe(true);
    for (let i = 0; i < 12; i++) spawnDome(s, i % 2 ? 'bully' : 'small', true);
    const list = [...rivals(s).map((r) => r.name), ...(s.warden?.domes ?? []).map((d) => d.name)];
    expect(list.length).toBeGreaterThan(40);
    expect(new Set(list.map(nameKey)).size).toBe(list.length);
    expect(list.map(nameKey)).not.toContain('commander');
  });
});
