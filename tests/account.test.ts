import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { handleLeaderboard, handleLoad, setupLeaderboards } from '../server/src/game';
import { readRegistry } from '../server/src/sectors';
import { DELETE_CONFIRM, handlePactCreate, handlePactJoin, handlePacts, handleDeleteAccount, handleDev, handlePurchaseWithBeacon } from '../server/src/social';
import { CATALOG } from '../src/monetization/catalog';
import { PRICE_LADDER } from '../src/monetization/offers';
import { STORE_PRODUCT_IDS, currentSkuRef, offerTierId, storeProductId } from '../src/monetization/storeids';
import { rot13 } from '../src/core/legacy';
import { newGame } from '../src/core/state';
import { planPaid } from '../src/monetization/store';
import { FakeNakama, ctxFor } from './fakeNakama';

const T0 = 1_700_000_000_000;
const logger = { info() {}, warn() {}, error() {}, debug() {} };
const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002';

describe('account deletion', () => {
  const setup = () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    const now = () => T0, dev = { ALLOW_DEV_RESET: 'true' };
    for (const id of [A, B]) handleLoad(ctxFor(id, dev), nk, now);
    return { nk, now, dev };
  };

  it('needs the typed confirmation', () => {
    const { nk } = setup();
    expect(() => handleDeleteAccount(ctxFor(A), nk, JSON.stringify({ confirm: 'delete' }))).toThrow(/Type DELETE/);
    expect(() => handleDeleteAccount(ctxFor(A), nk, '{}')).toThrow();
    expect(() => handleDeleteAccount(ctxFor(''), nk, JSON.stringify({ confirm: DELETE_CONFIRM }))).toThrow(/Sign in/);
    expect(nk.deleted).toEqual([]);
  });

  it('removes the dome, leaderboard rows and save, and hands the Covenant to the next member', () => {
    const { nk, now, dev } = setup();
    handleDev(ctxFor(A, dev), nk, JSON.stringify({ crystals: 1000 }), now);
    handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'bw' }), now);
    handlePactJoin(ctxFor(B), nk, JSON.stringify({ id: handlePacts(ctxFor(B), nk, now).open[0].id }), now);
    expect(readRegistry(nk).domes[A]).toBeDefined();
    expect(handleLeaderboard(ctxFor(B), nk, JSON.stringify({ board: 'power' })).rows.some((r) => r.name && !r.you)).toBe(true);

    expect(handleDeleteAccount(ctxFor(A), nk, JSON.stringify({ confirm: DELETE_CONFIRM }), logger)).toEqual({ ok: true });

    expect(nk.deleted).toEqual([A]);
    expect(readRegistry(nk).domes[A]).toBeUndefined();
    expect(readRegistry(nk).domes[B]).toBeDefined();
    expect([...nk.storage.keys()].some((k) => k.startsWith(`${A}/`))).toBe(false);
    expect(handleLeaderboard(ctxFor(B), nk, JSON.stringify({ board: 'power' })).rows.every((r) => r.you)).toBe(true);
    const mine = handlePacts(ctxFor(B), nk, now).mine;
    expect(mine?.roster).toHaveLength(1);
    expect([...nk.groups.values()][0].members.get(B)).toBe(0); // B leads now
  });

  it('closes a Covenant whose only member leaves', () => {
    const { nk, now, dev } = setup();
    handleDev(ctxFor(A, dev), nk, JSON.stringify({ crystals: 1000 }), now);
    handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'bw' }), now);
    handleDeleteAccount(ctxFor(A), nk, JSON.stringify({ confirm: DELETE_CONFIRM }));
    expect(nk.groups.size).toBe(0);
  });
});

describe('store receipts', () => {
  it('a real-sized Apple receipt for a Surge pack is delivered and lights the beacon', () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    const now = () => T0, dev = { ALLOW_DEV_RESET: 'true' };
    for (const id of [A, B]) handleLoad(ctxFor(id, dev), nk, now);
    handleDev(ctxFor(A, dev), nk, JSON.stringify({ crystals: 1000 }), now);
    handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'bw' }), now);
    handlePactJoin(ctxFor(B), nk, JSON.stringify({ id: handlePacts(ctxFor(B), nk, now).open[0].id }), now);
    nk.validated = [{ productId: 'surge_overdrive_kit', transactionId: 'apple-1', seenBefore: false }];
    const receipt = 'MIIT' + 'A'.repeat(20_000); // app receipts are often 10-20 KB of base64
    const out = handlePurchaseWithBeacon(ctxFor(A), nk, JSON.stringify({ ref: 'surge_overdrive_kit', provider: 'apple', receipt }), now);
    expect(out.purchase).toMatchObject({ ok: true });
    expect(out.crates).toBe(1);
    expect(() => handlePurchaseWithBeacon(ctxFor(A), nk, JSON.stringify({ ref: 'crystals_100', provider: 'apple', receipt: 'A'.repeat(40_000) }), now)).toThrow();
  });
});

describe('store product ids', () => {
  it('cover every real-money pack and every offer price, once each', () => {
    const real = CATALOG.filter((s) => s.price.kind === 'real');
    for (const s of real) expect(STORE_PRODUCT_IDS).toContain(storeProductId({ id: s.sku, usd: s.price.kind === 'real' ? s.price.usd : 0 }));
    for (const usd of PRICE_LADDER) expect(STORE_PRODUCT_IDS).toContain(storeProductId({ id: 'offer:x', usd }));
    expect(new Set(STORE_PRODUCT_IDS).size).toBe(STORE_PRODUCT_IDS.length);
    expect(storeProductId({ id: 'offer:abc', usd: 19.99 })).toBe('ad_offer_19_99');
    expect(storeProductId({ id: 'first_topup', usd: 0.99 })).toBe('first_topup');
  });

  it('keep renamed packs on the product id the stores already carry, and accept their old refs', () => {
    expect(storeProductId({ id: 'crystals_100', usd: 0.99 })).toBe(rot13('trzf_100'));
    expect(storeProductId({ id: 'signatures_isolde', usd: 19.99 })).toBe(rot13('funeqf_vfbyqr'));
    expect(currentSkuRef(rot13('trzf_1200'))).toBe('crystals_1200');
    expect(currentSkuRef('crystals_1200')).toBe('crystals_1200');
    const s = newGame(Date.UTC(2026, 0, 5));
    const plan = planPaid(s, `sku:${rot13('trzf_6500')}`);
    expect('fail' in plan ? plan.fail : plan.id).toBe('crystals_6500');
  });

  it('match the checklist the store consoles are filled from', () => {
    const doc = readFileSync(new URL('../docs/store-products-checklist.md', import.meta.url), 'utf8');
    const listed = [...doc.matchAll(/^\| `([a-z0-9_]+)`(?: ★)? \|/gm)].map((m) => m[1]);
    const inGame = [...CATALOG.filter((s) => s.price.kind === 'real').map((s) => s.sku), ...PRICE_LADDER.map(offerTierId)];
    expect([...listed].sort()).toEqual([...inGame].sort());
    for (const s of CATALOG.filter((k) => k.price.kind === 'real')) {
      expect(doc).toMatch(new RegExp(`\\| \`${s.sku}\`(?: ★)? \\| ${s.price.kind === 'real' ? s.price.usd.toFixed(2) : ''} \\|`));
    }
  });
});
