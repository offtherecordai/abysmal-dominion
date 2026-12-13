/**
 * App Store and Google Play purchases inside the iOS and Android apps, through cordova-plugin-purchase
 * (StoreKit on iOS, Google Play Billing on Android), which Capacitor loads as `window.CdvPurchase`.
 *
 * The game server is the only one that delivers: this provider charges the player, hands the receipt to the game,
 * and finishes the store transaction only once the server says the pack was delivered (or that this receipt was
 * already spent). A transaction left unfinished (app killed mid-purchase, no connection) comes back at the next
 * launch and is delivered then. Google refunds a purchase nobody acknowledged within three days by itself.
 */
import type { Sku } from './catalog';
import type { PaymentProvider, PaymentResult } from './payments';
import { STORE_PRODUCT_IDS, refFromProductId, storeProductId } from './storeids';

// The slice of cordova-plugin-purchase's API used here (its own typings pull in files it does not ship).
interface CdvError { code: number; message: string }
interface CdvTransaction {
  transactionId: string;
  products: { id: string }[];
  finish(): Promise<void>;
  /** Apple: the app receipt this transaction is part of. */
  parentReceipt?: { nativeData?: { appStoreReceipt?: string } };
  /** Google: the purchase data and its signature. */
  nativePurchase?: { receipt?: string; signature?: string };
}
interface CdvProduct { id: string; canPurchase: boolean; pricing?: { price: string }; getOffer(): { order(): Promise<CdvError | undefined> } | undefined }
interface CdvWhen { approved(cb: (t: CdvTransaction) => void): CdvWhen; productUpdated(cb: (p: CdvProduct) => void): CdvWhen }
export interface CdvGlobal {
  store: {
    register(p: { id: string; type: string; platform: string }[]): void;
    initialize(platforms: string[]): Promise<CdvError[]>;
    when(): CdvWhen;
    get(id: string, platform?: string): CdvProduct | undefined;
    error(cb: (e: CdvError) => void): void;
    /** Asks the store to resend every unfinished purchase (they come back through `approved`). */
    restorePurchases?(): Promise<CdvError | undefined>;
  };
  Platform: { APPLE_APPSTORE: string; GOOGLE_PLAY: string };
  ProductType: { CONSUMABLE: string };
  ErrorCode: { PAYMENT_CANCELLED: number };
}

/** A paid transaction waiting for the game server: the game passes `handle` back to settle it. */
export interface Unsettled { handle: string; productId: string; ref: string; receipt: string }

const REFS_KEY = 'abysmal-dominion.iap-refs';
/** How long to wait for the store's approval after its sheet closes before calling the purchase pending. */
const APPROVAL_GRACE_MS = 15_000;

export class NativeStoreProvider implements PaymentProvider {
  readonly id: 'apple' | 'google';
  private readonly platform: string;
  private waiting = new Map<string, (r: PaymentResult) => void>();
  private open = new Map<string, CdvTransaction>();
  private orphans: Unsettled[] = [];
  private orphanListener: ((u: Unsettled) => void) | null = null;
  private seq = 0;
  ready = false;

  constructor(private readonly cdv: CdvGlobal, os: 'ios' | 'android', private readonly onChange: () => void = () => undefined) {
    this.id = os === 'ios' ? 'apple' : 'google';
    this.platform = os === 'ios' ? cdv.Platform.APPLE_APPSTORE : cdv.Platform.GOOGLE_PLAY;
  }

  /** Register every product, start listening, and connect to the store. Products then load their local prices. */
  async init(): Promise<void> {
    const { store } = this.cdv;
    store.register(STORE_PRODUCT_IDS.map((id) => ({ id, type: this.cdv.ProductType.CONSUMABLE, platform: this.platform })));
    store.when().approved((t) => this.approved(t)).productUpdated(() => this.onChange());
    store.error((e) => console.warn('[store]', e.code, e.message));
    await store.initialize([this.platform]);
    this.ready = true;
    this.onChange();
  }

  /** The store's own price string, in the player's currency, once loaded; the US price until then. */
  displayPrice(sku: Sku): string {
    const usd = sku.price.kind === 'real' ? sku.price.usd : 0;
    return this.priceFor(storeProductId({ id: sku.sku, usd }), usd);
  }
  priceFor(productId: string, usd: number): string {
    return this.cdv.store.get(productId, this.platform)?.pricing?.price ?? `$${usd.toFixed(2)}`;
  }

  async charge(sku: Sku): Promise<PaymentResult> {
    const usd = sku.price.kind === 'real' ? sku.price.usd : 0;
    const productId = storeProductId({ id: sku.sku, usd });
    const product = this.cdv.store.get(productId, this.platform);
    const offer = product?.canPurchase ? product.getOffer() : undefined;
    if (!this.ready || !offer) return { ok: false, error: 'unavailable' };
    if (this.waiting.has(productId)) return { ok: false, error: 'unavailable' };
    this.rememberRef(productId, sku.sku);
    return new Promise<PaymentResult>((resolve) => {
      let done = false;
      const finish = (r: PaymentResult) => { if (done) return; done = true; this.waiting.delete(productId); resolve(r); };
      this.waiting.set(productId, finish);
      offer.order().then((err) => {
        if (err) { finish({ ok: false, error: err.code === this.cdv.ErrorCode.PAYMENT_CANCELLED ? 'cancelled' : 'declined' }); return; }
        // The sheet closed without an error: approval normally follows at once. A payment the bank has still to
        // clear arrives later and is delivered then, like any purchase left over from an earlier session.
        setTimeout(() => finish({ ok: false, error: 'pending' }), APPROVAL_GRACE_MS);
      }, () => finish({ ok: false, error: 'declined' }));
    });
  }

  /** What the game server needs for this payment; undefined for a handle this provider does not know. */
  receiptFor(handle: string): string | undefined {
    const t = this.open.get(handle);
    return t ? this.receiptOf(t) : undefined;
  }

  /**
   * The server answered. Finish the store transaction when the pack was delivered or the receipt was already spent;
   * anything else leaves it open so it is tried again at the next launch.
   */
  async settle(handle: string, res: { ok: boolean; reason?: string }): Promise<void> {
    const t = this.open.get(handle);
    if (!t) return;
    if (!res.ok && res.reason !== 'receipt already used') return;
    this.open.delete(handle);
    try { await t.finish(); } catch (e) { console.warn('[store] finish failed', e); }
  }

  /** Paid transactions nobody is waiting for (left from an earlier session, or approved late). */
  onOrphan(fn: (u: Unsettled) => void) {
    this.orphanListener = fn;
    for (const u of this.orphans.splice(0)) fn(u);
  }

  private approved(t: CdvTransaction) {
    const productId = t.products[0]?.id;
    const receipt = this.receiptOf(t);
    if (!productId || !receipt) return;
    // The same transaction can be reported twice: keep one handle per transaction.
    let handle = [...this.open].find(([, o]) => o.transactionId === t.transactionId)?.[0];
    if (!handle) { handle = `${this.id}-${++this.seq}`; this.open.set(handle, t); }
    const wait = this.waiting.get(productId);
    if (wait) { wait({ ok: true, receiptId: handle }); return; }
    const u = { handle, productId, ref: this.refFor(productId), receipt };
    if (this.orphanListener) this.orphanListener(u); else this.orphans.push(u);
  }

  private receiptOf(t: CdvTransaction): string | undefined {
    if (this.id === 'apple') return t.parentReceipt?.nativeData?.appStoreReceipt || undefined;
    const np = t.nativePurchase;
    // Nakama reads Google's purchase data from a {"json": ...} wrapper.
    return np?.receipt ? JSON.stringify({ json: np.receipt, signature: np.signature ?? '' }) : undefined;
  }

  /** Personalised offers are one store product per price, so remember which offer a payment was for. */
  /** Restore Purchases: every paid purchase the game never delivered comes back through `approved` and is delivered. */
  async restore(): Promise<boolean> {
    try { const err = await this.cdv.store.restorePurchases?.(); return !err; } catch { return false; }
  }
  private rememberRef(productId: string, ref: string) {
    try { const m = JSON.parse(localStorage.getItem(REFS_KEY) ?? '{}') as Record<string, string>; m[productId] = ref; localStorage.setItem(REFS_KEY, JSON.stringify(m)); } catch { /* not fatal */ }
  }
  private refFor(productId: string): string {
    try { return (JSON.parse(localStorage.getItem(REFS_KEY) ?? '{}') as Record<string, string>)[productId] ?? refFromProductId(productId); } catch { return refFromProductId(productId); }
  }
}

/** On iOS and Android, wait for the purchase plugin to load (it arrives with Capacitor's Cordova bridge). */
export async function nativeStore(onChange: () => void): Promise<NativeStoreProvider | null> {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }).Capacitor;
  const os = cap?.isNativePlatform?.() ? cap.getPlatform?.() : undefined;
  if (os !== 'ios' && os !== 'android') return null;
  for (let i = 0; i < 100 && !(globalThis as { CdvPurchase?: CdvGlobal }).CdvPurchase; i++) await new Promise((r) => setTimeout(r, 100));
  const cdv = (globalThis as { CdvPurchase?: CdvGlobal }).CdvPurchase;
  if (!cdv) { console.warn('[store] purchase plugin missing'); return null; }
  return new NativeStoreProvider(cdv, os, onChange);
}
