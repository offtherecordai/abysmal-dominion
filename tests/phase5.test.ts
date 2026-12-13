import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { legacyProductId, refFromProductId, storeProductId, STORE_PRODUCT_IDS } from '../src/monetization/storeids';
import { createPurchaseService } from '../src/monetization/purchaseService';
import { StoreService } from '../src/monetization/store';
import { stripeReturn } from '../src/monetization/stripe';
import { categoryOf, PUSH_CATEGORIES } from '../src/platform/push';
import { b64decode } from '../server/src/push';
import { ONLINE_BLOCKED } from '../src/core/commands';

describe('Store product ids', () => {
  it('every pack sells as ad_…, a few under cleaner names, and maps back to its pack', () => {
    expect(storeProductId({ id: 'march_pack_1', usd: 4.99 })).toBe('ad_march_pack_1');
    expect(storeProductId({ id: 'relic_pass', usd: 19.99 })).toBe('ad_abyssal_pass');
    expect(legacyProductId({ id: 'march_pack_1', usd: 4.99 })).toBe('march_pack_1');
    for (const id of STORE_PRODUCT_IDS) expect(id.startsWith('ad_')).toBe(true);
    expect(refFromProductId('ad_march_pack_2')).toBe('march_pack_2');
    expect(refFromProductId('ad_abyssal_pass')).toBe('relic_pass');
    expect(refFromProductId('ad_offer_4_99')).toBe('ad_offer_4_99');
  });
});

describe('purchaseService', () => {
  const deps = (over: Partial<Parameters<typeof createPurchaseService>[0]> = {}) => {
    const calls: unknown[][] = [];
    const shop = new StoreService();
    const d = { getState: () => newGame(1), exec: async (...a: unknown[]) => { calls.push(a); return { ok: true }; }, sync: null, shop, freePacks: () => false, native: () => null, ...over };
    return { svc: createPurchaseService(d as never), calls, shop };
  };
  it('routes: Owner Free Shop Packs, Crystal packs as commands, offline mock, native and Stripe online', () => {
    expect(deps({ freePacks: () => true }).svc.route('march_pack_1')).toBe('owner_free');
    expect(deps().svc.route('march_pack_1')).toBe('offline');
    const sync = { purchase: async () => ({ ok: true }), poke: () => {} };
    const web = deps({ sync });
    web.shop.useProvider({ id: 'stripe', displayPrice: () => '$1', charge: async () => ({ ok: false, error: 'pending' }) });
    expect(web.svc.route('march_pack_1')).toBe('stripe');
    const app = deps({ sync });
    app.shop.useProvider({ id: 'google', displayPrice: () => '$1', charge: async () => ({ ok: true, receiptId: 'r' }) });
    expect(app.svc.route('march_pack_1')).toBe('native');
  });
  it('Free Shop Packs claims through the server-checked owner command', async () => {
    const { svc, calls } = deps({ freePacks: () => true });
    await svc.buy('march_pack_1');
    expect(calls[0]).toEqual(['enforcerclaim', 'march_pack_1']);
  });
  it('Restore Purchases asks the store, then resyncs', async () => {
    let restored = false, poked = false;
    const { svc } = deps({ sync: { purchase: async () => ({ ok: true }), poke: () => { poked = true; } }, native: () => ({ restore: async () => { restored = true; return true; } }) });
    const r = await svc.restore();
    expect(r.ok).toBe(true); expect(restored).toBe(true); expect(poked).toBe(true);
  });
  it('reads the Stripe return', () => {
    expect(stripeReturn('https://x.app/?stripe=success&ref=march_pack_1&session=cs_test_abc123')).toEqual({ ref: 'march_pack_1', session: 'cs_test_abc123' });
    expect(stripeReturn('https://x.app/?stripe=cancel')).toBe('cancel');
    expect(stripeReturn('https://x.app/')).toBeNull();
  });
});

describe('Push notifications', () => {
  it('five categories, and every reminder belongs to one', () => {
    expect(PUSH_CATEGORIES.map((c) => c.id)).toEqual(['hostile', 'timers', 'oxygen', 'events', 'rally']);
    expect(categoryOf('raid')).toBe('hostile');
    expect(categoryOf('stamina')).toBe('oxygen');
    expect(categoryOf('kr-123')).toBe('events');
    expect(categoryOf('b-q1')).toBe('timers');
  });
  it('the server decodes the base64 service account', () => {
    expect(b64decode(Buffer.from('{"project_id":"ad","private_key":"-----BEGIN-----\\nx\\n"}').toString('base64'))).toBe('{"project_id":"ad","private_key":"-----BEGIN-----\\nx\\n"}');
  });
});

describe('Server-only decisions', () => {
  it('the Trench is assigned by the live server', () => {
    expect(ONLINE_BLOCKED.has('settrench')).toBe(true);
  });
});
