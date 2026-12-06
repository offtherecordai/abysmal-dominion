import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SKU_BY_ID, type Sku } from '../src/monetization/catalog';
import { NativeStoreProvider, type CdvGlobal } from '../src/monetization/native-payments';
import { StoreService } from '../src/monetization/store';
import { STORE_PRODUCT_IDS, storeProductId } from '../src/monetization/storeids';
import { DELETE_CONFIRM } from '../server/src/social';
import { DELETE_WORD } from '../src/ui/modals';
import { newGame } from '../src/core/state';

/** A stand-in for cordova-plugin-purchase: products, an order sheet the test answers, and transactions. */
function fakeCdv(os: 'ios' | 'android') {
  const registered: { id: string; type: string; platform: string }[] = [];
  let approvedCb: (t: unknown) => void = () => undefined;
  let orderAnswer: { code: number; message: string } | undefined;
  const finished: string[] = [];
  let txn = 0;
  const tx = (productId: string) => {
    const id = `T${++txn}`;
    return {
      transactionId: id, products: [{ id: productId }],
      finish: async () => { finished.push(id); },
      ...(os === 'ios' ? { parentReceipt: { nativeData: { appStoreReceipt: 'BASE64RECEIPT' } } } : { nativePurchase: { receipt: `{"productId":"${productId}","purchaseToken":"tok${id}"}`, signature: 'SIG' } }),
    };
  };
  let approveOnOrder = true;
  const cdv: CdvGlobal = {
    Platform: { APPLE_APPSTORE: 'ios-appstore', GOOGLE_PLAY: 'android-playstore' },
    ProductType: { CONSUMABLE: 'consumable' },
    ErrorCode: { PAYMENT_CANCELLED: 6777006 },
    store: {
      register: (p) => { registered.push(...p); },
      initialize: async () => [],
      when() { const w = { approved: (cb: (t: unknown) => void) => { approvedCb = cb; return w; }, productUpdated: () => w }; return w as never; },
      error: () => undefined,
      get: (id) => (registered.some((r) => r.id === id) ? {
        id, canPurchase: true, pricing: { price: id === storeProductId({ id: 'crystals_100', usd: 0.99 }) ? '1,09 €' : '$9.99' },
        getOffer: () => ({ order: async () => { if (orderAnswer) return orderAnswer; if (approveOnOrder) approvedCb(tx(id)); return undefined; } }),
      } : undefined),
    },
  };
  return {
    cdv, registered, finished,
    cancelNext() { orderAnswer = { code: 6777006, message: 'cancelled' }; },
    holdApproval() { approveOnOrder = false; },
    approveLater(productId: string) { approvedCb(tx(productId)); },
  };
}

const real = (id: string) => SKU_BY_ID[id] as Sku;
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage ??= {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); }, clear: () => mem.clear(),
};

describe('App Store / Google Play provider', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); });

  it('registers every store product as a consumable and shows the store\'s local price', async () => {
    const f = fakeCdv('ios'), p = new NativeStoreProvider(f.cdv, 'ios');
    expect(p.displayPrice(real('crystals_100'))).toBe('$0.99'); // before the store answers
    await p.init();
    expect(f.registered.map((r) => r.id).sort()).toEqual([...STORE_PRODUCT_IDS].sort());
    expect(new Set(f.registered.map((r) => r.type))).toEqual(new Set(['consumable']));
    expect(p.displayPrice(real('crystals_100'))).toBe('1,09 €');
    expect(p.id).toBe('apple');
  });

  it('Apple: charges, sends the app receipt, and finishes only after the server delivered', async () => {
    const f = fakeCdv('ios'), p = new NativeStoreProvider(f.cdv, 'ios');
    await p.init();
    const r = await p.charge(real('crystals_100'));
    expect(r.ok).toBe(true);
    expect(p.receiptFor(r.receiptId!)).toBe('BASE64RECEIPT');
    await p.settle(r.receiptId!, { ok: false, reason: 'Server unreachable' });
    expect(f.finished).toEqual([]); // kept for the next launch
    await p.settle(r.receiptId!, { ok: true });
    expect(f.finished).toEqual(['T1']);
  });

  it('Google: wraps the purchase data the way Nakama reads it', async () => {
    const f = fakeCdv('android'), p = new NativeStoreProvider(f.cdv, 'android');
    await p.init();
    const r = await p.charge(real('crystals_1200'));
    const body = JSON.parse(p.receiptFor(r.receiptId!)!);
    expect(JSON.parse(body.json)).toMatchObject({ productId: storeProductId({ id: 'crystals_1200', usd: 9.99 }), purchaseToken: 'tokT1' });
    expect(body.signature).toBe('SIG');
    expect(p.id).toBe('google');
    await p.settle(r.receiptId!, { ok: false, reason: 'receipt already used' });
    expect(f.finished).toEqual(['T1']);
  });

  it('a cancelled sheet is a quiet failure', async () => {
    const f = fakeCdv('ios'), p = new NativeStoreProvider(f.cdv, 'ios');
    await p.init();
    f.cancelNext();
    expect(await p.charge(real('crystals_100'))).toEqual({ ok: false, error: 'cancelled' });
  });

  it('a payment approved late is handed over as an orphan, with the offer it was for', async () => {
    vi.useFakeTimers();
    const f = fakeCdv('ios'), p = new NativeStoreProvider(f.cdv, 'ios');
    await p.init();
    f.holdApproval();
    const offer = { sku: 'offer:abc', name: 'Offer', category: 'offers', description: '', price: { kind: 'real', usd: 4.99 }, grants: [] } as unknown as Sku;
    const pending = p.charge(offer);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await pending).toEqual({ ok: false, error: 'pending' });
    const got: { ref: string; productId: string }[] = [];
    p.onOrphan((u) => got.push(u));
    f.approveLater('ad_offer_4_99');
    expect(got).toMatchObject([{ productId: 'ad_offer_4_99', ref: 'offer:abc' }]);
  });

  it('the store service maps provider failures to reasons the game shows', async () => {
    const f = fakeCdv('ios'), p = new NativeStoreProvider(f.cdv, 'ios');
    const shop = new StoreService(p);
    expect(await shop.chargeOnly(newGame(), 'crystals_100')).toEqual({ ok: false, reason: 'store_unavailable' }); // not connected yet
    await p.init();
    f.cancelNext();
    expect(await shop.chargeOnly(newGame(), 'crystals_100')).toEqual({ ok: false, reason: 'payment_cancelled' });
    expect(shop.offerPrice(19.99)).toBe('$9.99');
  });

  it('the delete-account word matches the server', () => {
    expect(DELETE_WORD).toBe(DELETE_CONFIRM);
  });
});
