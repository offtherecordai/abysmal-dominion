/**
 * Card payments in the web game, through Stripe Checkout. `charge` asks the game server for a Checkout Session (the
 * server prices it from the game's own plan) and sends the player to Stripe's page; nothing is delivered here. Back
 * on the game (`?stripe=success&session=…`), the server reads the paid session back from Stripe and delivers it once
 * (server/src/game.ts verifyStripe); Stripe's webhook does the same for a player who never comes back.
 */
import type { Sku } from './catalog';
import type { PaymentProvider, PaymentResult } from './payments';

export class StripeProvider implements PaymentProvider {
  readonly id = 'stripe';
  constructor(private readonly rpc: (id: string, payload: unknown) => Promise<{ url?: string } | null>) {}
  displayPrice(sku: Sku) { return sku.price.kind === 'real' ? '$' + sku.price.usd.toFixed(2) : sku.price.kind === 'crystals' ? sku.price.amount + ' Crystals' : 'FREE'; }
  priceFor(_id: string, usd: number) { return `$${usd.toFixed(2)}`; }
  async charge(sku: Sku): Promise<PaymentResult> {
    const r = await this.rpc('ad_stripe_checkout', { ref: sku.sku });
    if (!r?.url) return { ok: false, error: 'unavailable' };
    globalThis.location?.assign(r.url);
    return { ok: false, error: 'pending' }; // the page leaves for Stripe; delivery happens on the way back
  }
}
/** The return from Stripe Checkout, if this page load is one: the pack ref and the session to verify. */
export function stripeReturn(href = globalThis.location?.href ?? ''): { ref: string; session: string } | 'cancel' | null {
  try {
    const u = new URL(href);
    const st = u.searchParams.get('stripe');
    if (st === 'cancel') return 'cancel';
    const ref = u.searchParams.get('ref'), session = u.searchParams.get('session');
    return st === 'success' && ref && session ? { ref, session } : null;
  } catch { return null; }
}
/** Drop the Stripe parameters from the address bar once handled. */
export function clearStripeReturn() {
  try { const u = new URL(location.href); for (const k of ['stripe', 'ref', 'session']) u.searchParams.delete(k); history.replaceState(null, '', u.toString()); } catch { /* ignore */ }
}
