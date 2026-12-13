import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { advance } from '../src/core/tick';
import { canFreeFinish, findQueue, findQueueByKey, freeFinish, freeFinishLimitMs, queueKey } from '../src/core/actions';
import { STATE_LAUNCH } from '../src/core/stateage';
import { newestHero } from '../src/ui/relay';

const game = () => { const s = newGame(STATE_LAUNCH + 2 * 3600_000, 7); advance(s, s.now); return s; };
const build = (s: ReturnType<typeof game>, leftMs: number, id = 'q_a') => {
  s.queues.build = [{ id, kind: 'build', target: 'p_exchanger', building: 'exchanger' as never, amount: 4, startAt: s.now - 60_000, endAt: s.now + leftMs }];
  return s.queues.build[0];
};

describe('Free Finish: one rule for the button and the command', () => {
  it('2m 09s left on a Lv 4 upgrade: the button shows and the tap finishes it', () => {
    const s = game(), q = build(s, 129_000);
    expect(freeFinishLimitMs(s)).toBeGreaterThanOrEqual(5 * 60_000);
    expect(canFreeFinish(s, q)).toBe(true);
    expect(freeFinish(s, q.id)).toMatchObject({ ok: true });
    expect(q.endAt).toBe(s.now);
  });

  it('over the allowance: no button, and the command says when it opens', () => {
    const s = game(), q = build(s, freeFinishLimitMs(s) + 1000);
    expect(canFreeFinish(s, q)).toBe(false);
    const r = freeFinish(s, q.id);
    expect(r.ok).toBe(false);
    expect((r as { reason: string }).reason).toMatch(/Free Finish opens/);
  });

  it('a timer re-issued by the server is still found by its slot', () => {
    const s = game(), old = build(s, 129_000, 'q_phone');
    const key = queueKey(old);
    build(s, 128_000, 'q_server'); // the server's copy of the same upgrade, under a new id
    expect(findQueue(s, 'q_phone')).toBeNull();
    expect(findQueueByKey(s, key)?.id).toBe('q_server');
  });
});

describe('OPEN THE ROSTER points at the hero who came up', () => {
  it('a fresh recruit first, else the rarest hero whose BioTags came up', () => {
    expect(newestHero([{ kind: 'tags', heroId: 'a', rarity: 'rare', amount: 2 }, { kind: 'hero', heroId: 'kade', rarity: 'epic', amount: 1 }] as never)).toBe('kade');
    expect(newestHero([{ kind: 'tags', heroId: 'a', rarity: 'rare', amount: 2 }, { kind: 'tags', heroId: 'b', rarity: 'epic', amount: 1 }] as never)).toBe('b');
    expect(newestHero([{ kind: 'manuals', amount: 3 }] as never)).toBeNull();
  });
});
