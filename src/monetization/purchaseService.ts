/**
 * purchaseService: the one way the game buys anything, whatever the platform.
 *
 *   Owner, Free Shop Packs ON   → claimed through the game server's owner check ($0, no payment).
 *   Free or Crystal-priced      → an ordinary game command.
 *   Offline (no game server)    → the local mock store (development and the offline demo).
 *   Android / iOS app           → Google Play Billing / StoreKit (native-payments.ts), then the server checks the receipt.
 *   Web game                    → Stripe Checkout (stripe.ts); the server reads the paid session back from Stripe.
 *
 * Nothing is ever granted on the client's word: real money is delivered by the server, once per receipt.
 */
import type { CommandResult } from '../core/commands';
import type { GameState } from '../core/state';
import { SKU_BY_ID } from './catalog';
import type { StoreService } from './store';

export interface PurchaseDeps {
  getState(): GameState;
  exec(t: string, ...a: unknown[]): Promise<CommandResult>;
  sync: { purchase(ref: string, provider: string, receipt: string): Promise<{ ok: boolean; reason?: string; name?: string }>; poke(): void } | null;
  shop: StoreService;
  freePacks(): boolean;
  /** The App Store / Google Play provider, once loaded (it can restore purchases). */
  native(): { restore(): Promise<boolean> } | null;
}
export type PurchaseRoute = 'owner_free' | 'command' | 'offline' | 'native' | 'stripe' | 'mock';
export type BuyResult = { ok: boolean; reason?: string; name?: string };

export function createPurchaseService(d: PurchaseDeps) {
  const route = (ref: string): PurchaseRoute => {
    const sku = SKU_BY_ID[ref.startsWith('sku:') ? ref.slice(4) : ref];
    if (d.freePacks()) return 'owner_free';
    if (sku && sku.price.kind !== 'real') return 'command';
    if (!d.sync) return 'offline';
    return d.shop.providerId === 'stripe' ? 'stripe' : d.shop.providerId === 'mock' ? 'mock' : 'native';
  };
  return {
    route,
    async buy(ref: string): Promise<BuyResult> {
      const skuId = ref.startsWith('sku:') ? ref.slice(4) : ref, s = d.getState();
      switch (route(ref)) {
        case 'owner_free': return d.exec('enforcerclaim', ref);
        case 'command': return d.exec('buy', skuId);
        case 'offline': return SKU_BY_ID[skuId] ? d.shop.purchase(s, skuId) : d.shop.purchaseOffer(s, ref);
        default: {
          const charged = await d.shop.chargeOnly(s, ref);
          if (!charged.ok) return charged;
          const res = await d.sync!.purchase(ref, d.shop.providerId, d.shop.receiptFor(charged.receiptId));
          void d.shop.settle(charged.receiptId, res);
          return res;
        }
      }
    },
    /** Restore Purchases: the store resends anything paid but never delivered; the account's packs come back from the server. */
    async restore(): Promise<{ ok: boolean; message: string }> {
      const n = d.native();
      if (n) { const ok = await n.restore(); d.sync?.poke(); return { ok, message: ok ? 'Purchases restored: anything paid and not yet delivered is on its way.' : 'The store could not be reached. Try again in a moment.' }; }
      if (d.sync) { d.sync.poke(); return { ok: true, message: 'Your purchases live on your account and come back on every device you sign in on.' }; }
      return { ok: false, message: 'Sign in to restore purchases.' };
    },
  };
}
