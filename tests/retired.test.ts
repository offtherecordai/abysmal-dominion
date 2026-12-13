import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rot13 } from '../src/core/legacy';
import { runCommand } from '../src/core/commands';
import { newGame } from '../src/core/state';
import { setupLeaderboards, handleLeaderboard } from '../server/src/game';
import { InitModule } from '../server/src/main';
import { carryOverBoards } from '../server/src/retired';
import { FakeNakama, ctxFor } from './fakeNakama';

const logger = { info() {}, debug() {}, warn() {}, error() {} } as unknown as nkruntime.Logger;
const OLD_CORE_BOARD = rot13('boryvfx');

describe('apps and boards from before the rename', () => {
  it('carry every standing over to the new board once, keeping newer records', () => {
    const nk = new FakeNakama();
    setupLeaderboards(nk, logger);
    nk.leaderboardCreate(OLD_CORE_BOARD);
    nk.leaderboardRecordWrite(OLD_CORE_BOARD, 'u-a', 'Alpha', 14);
    nk.leaderboardRecordWrite(OLD_CORE_BOARD, 'u-b', 'Bravo', 9);
    nk.leaderboardRecordWrite('magmacore', 'u-b', 'Bravo', 11); // already on the new board
    carryOverBoards(nk, logger);
    expect(nk.boards.get('magmacore')!.get('u-a')!.score).toBe(14);
    expect(nk.boards.get('magmacore')!.get('u-b')!.score).toBe(11);
    // Runs once: a later standing on the old board is not copied again.
    nk.leaderboardRecordWrite(OLD_CORE_BOARD, 'u-c', 'Charlie', 20);
    carryOverBoards(nk, logger);
    expect(nk.boards.get('magmacore')!.has('u-c')).toBe(false);
  });

  it('answer a leaderboard request by its old name', () => {
    const nk = new FakeNakama();
    setupLeaderboards(nk, logger);
    nk.leaderboardRecordWrite('magmacore', 'u-a', 'Alpha', 7);
    expect(handleLeaderboard(ctxFor('u-a'), nk, JSON.stringify({ board: OLD_CORE_BOARD })).board).toBe('magmacore');
  });

  it('register the Covenant calls under their old names too', () => {
    const ids: string[] = [];
    const matches: string[] = [];
    InitModule(ctxFor('system'), logger, new FakeNakama(), { registerRpc: (id: string) => { ids.push(id); }, registerMatch: (name: string) => { matches.push(name); } });
    expect(matches).toEqual(['hadal']);
    for (const id of ['nq_nyyvnaprf', 'nq_nyyvnapr_perngr', 'nq_nyyvnapr_wbva', 'nq_nyyvnapr_yrnir']) expect(ids).toContain(rot13(id));
    expect(ids).toContain('ad_pacts');
    // Nakama reads registerRpc ids as literals: every one in the source must be a plain string literal.
    const src = readFileSync('server/src/main.ts', 'utf8');
    expect([...src.matchAll(/registerRpc\(([^,]+),/g)].every((m) => /^'[^']+'$/.test(m[1]))).toBe(true);
  });

  it('run commands sent under their old names', () => {
    const s = newGame(Date.UTC(2026, 0, 5, 12));
    expect(runCommand(s, { t: rot13('fcrrqhc'), a: ['nothing', 1] }).reason).not.toBe('Unknown command');
    expect(runCommand(s, { t: rot13('trzsvavfu'), a: ['nothing'] }).reason).not.toBe('Unknown command');
    expect(runCommand(s, { t: 'definitely_not_a_command' }).reason).toBe('Unknown command');
  });
});
