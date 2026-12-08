import { CATALOG } from './catalog';
import { PRICE_LADDER } from './offers';
import { RETIRED_SKU } from '../core/legacy';

/**
 * Product ids the App Store and Google Play sell. Real-money SKUs map 1:1; the personalised offers the game builds
 * on the fly (ids starting `offer:`) map to one product per price on the offer ladder.
 * docs/store-products-checklist.md lists the same ids for whoever creates them in the store consoles.
 */
export const offerTierId = (usd: number) => `ad_offer_${usd.toFixed(2).replace('.', '_')}`;

/** The product id the App Store and Google Play sell a plan under: a pack's own id, or its price's id for an offer. */
export function storeProductId(plan: { id: string; usd: number }): string {
  return plan.id.startsWith('offer:') ? offerTierId(plan.usd) : plan.id;
}

/** The current SKU for a ref that may still carry a pack's old id (an older save or game build). */
export const currentSkuRef = (ref: string): string => RETIRED_SKU.get(ref) ?? ref;

/** Every product the stores must carry. */
export const STORE_PRODUCT_IDS: readonly string[] = [
  ...CATALOG.filter((s) => s.price.kind === 'real').map((s) => storeProductId({ id: s.sku, usd: s.price.kind === 'real' ? s.price.usd : 0 })),
  ...PRICE_LADDER.map(offerTierId),
];
