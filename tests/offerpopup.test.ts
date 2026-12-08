import { describe, expect, it } from 'vitest';
import { deserialize, serialize } from '../src/core/save';
import { maybeTrigger } from '../src/monetization/offers';
import { COLLECTION, KEY, handleAct, handleLoad, setupLeaderboards } from '../server/src/game';
import { FakeNakama, ctxFor } from './fakeNakama';

const T0 = Date.UTC(2026, 11, 6, 9);
const logger = { info() {}, debug() {}, warn() {}, error() {} } as unknown as nkruntime.Logger;
const A = 'aaaaaaaa-0000-4000-8000-0000000000a1';

describe('Offer pop-ups', () => {
  it('a shown pop-up leaves the server save too, so a sync never brings it back', () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    const now = () => T0;
    handleLoad(ctxFor(A), nk, now);
    const k = `${A}/${COLLECTION}/${KEY}`, o = nk.storage.get(k)!;
    const s = deserialize(JSON.stringify(o.value))!;
    s.tutorial.done = true; s.createdAt = T0 - 3_600_000;
    const offer = maybeTrigger(s, 'tutorial_done', {})!;
    expect(offer.id).toBe('sku:first_topup');
    expect(s.popups.queue).toEqual([offer.id]);
    nk.storage.set(k, { value: JSON.parse(serialize(s)), version: o.version + 'x' });

    const r = handleAct(ctxFor(A), nk, JSON.stringify({ cmds: [{ t: 'offerseen', a: [offer.id] }] }), now, logger);
    expect(r.results?.[0].ok).toBe(true);
    expect(r.state.popups.queue).toEqual([]);
    expect(handleLoad(ctxFor(A), nk, now).state.popups.queue).toEqual([]);
    // The offer itself stays buyable from the store rail until it expires.
    expect(r.state.offers.some((x) => x.id === offer.id)).toBe(true);
  });
});
