import type { Sku } from './catalog';

/**
 * Payment boundary. Swap MockPaymentProvider for a platform adapter
 * (StoreKit, Google Play Billing, Steam microtransactions, Stripe web checkout).
 * Game code only ever sees PaymentResult.
 */
export interface PaymentResult {
  ok: boolean;
  receiptId?: string;
  /** pending: the store took the order but has not been paid yet (a bank or family approval); it is delivered when it is. */
  error?: 'cancelled' | 'declined' | 'unavailable' | 'invalid_receipt' | 'pending';
}

export interface PaymentProvider {
  readonly id: string;
  /** Localized display price for a SKU (platforms return their own price strings). */
  displayPrice(sku: Sku): string;
  charge(sku: Sku): Promise<PaymentResult>;
  /** Store price for a product id (offers sell as one product per price). */
  priceFor?(productId: string, usd: number): string;
  /** What to send the game server for a payment, when that is not `receiptId` itself. */
  receiptFor?(receiptId: string): string | undefined;
  /** The server's answer for a payment: the provider closes the store transaction once it is delivered. */
  settle?(receiptId: string, res: { ok: boolean; reason?: string }): Promise<void>;
}

/** Server-side receipt verification hook. In production this calls your backend; never trust the client. */
export interface ReceiptValidator {
  validate(providerId: string, skuId: string, receiptId: string): Promise<boolean>;
}

export class MockPaymentProvider implements PaymentProvider {
  readonly id = 'mock';
  constructor(private readonly behaviour: 'approve' | 'decline' | 'cancel' = 'approve') {}
  displayPrice(sku: Sku) { return sku.price.kind === 'real' ? '$' + sku.price.usd.toFixed(2) : sku.price.kind === 'crystals' ? sku.price.amount + ' Crystals' : 'FREE'; }
  async charge(sku: Sku): Promise<PaymentResult> {
    if (this.behaviour === 'decline') return { ok: false, error: 'declined' };
    if (this.behaviour === 'cancel') return { ok: false, error: 'cancelled' };
    return { ok: true, receiptId: `mock-${sku.sku}-${Date.now().toString(36)}` };
  }
}

export class AcceptAllValidator implements ReceiptValidator {
  async validate() { return true; }
}
