import { CATALOG } from './catalog';
import { PRICE_LADDER } from './offers';

/**
 * Product ids the App Store and Google Play sell. Real-money SKUs map 1:1; the personalised offers the game builds
 * on the fly (ids starting `offer:`) map to one product per price on the offer ladder.
 * docs/store-products-checklist.md lists the same ids for whoever creates them in the store consoles.
 */
export const offerTierId = (usd: number) => `ad_offer_${usd.toFixed(2).replace('.', '_')}`;

export function storeProductId(plan: { id: string; usd: number }): string {
  return plan.id.startsWith('offer:') ? offerTierId(plan.usd) : plan.id;
}

/** Every product the stores must carry. */
export const STORE_PRODUCT_IDS: readonly string[] = [
  ...CATALOG.filter((s) => s.price.kind === 'real').map((s) => s.sku),
  ...PRICE_LADDER.map(offerTierId),
];
