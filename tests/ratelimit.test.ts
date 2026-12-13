import { describe, expect, it } from 'vitest';
import { GameError, RATE_MAX, RATE_WINDOW_MS, handleAct, handleLoad, setupLeaderboards } from '../server/src/game';
import { FakeNakama, ctxFor } from './fakeNakama';

const logger = { info() {}, warn() {}, error() {}, debug() {} };
const A = 'aaaaaaaa-0000-4000-8000-000000000001';

describe('Server action rate limit', () => {
  it('refuses a flood of action requests, then lets the commander play again after the window', () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    let t = 1_700_000_000_000; const now = () => t;
    handleLoad(ctxFor(A), nk, now);
    const act = () => handleAct(ctxFor(A), nk, JSON.stringify({ cmds: [{ t: 'reportsread', a: [] }] }), now);
    for (let i = 0; i < RATE_MAX; i++) act();
    expect(act).toThrow(GameError);
    t += RATE_WINDOW_MS;
    expect(act().results?.[0]).toMatchObject({ ok: true });
  });
});
