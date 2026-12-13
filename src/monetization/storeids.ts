import { CATALOG } from './catalog';
import { EXTRA_OFFER_PRICES, PRICE_LADDER } from './offers';
import { RETIRED_SKU } from '../core/legacy';

/**
 * Product ids the App Store and Google Play sell. Real-money SKUs map 1:1; the personalised offers the game builds
 * on the fly (ids starting `offer:`) map to one product per price on the offer ladder.
 * docs/store-products-checklist.md lists the same ids for whoever creates them in the store consoles.
 */
export const offerTierId = (usd: number) => `ad_offer_${usd.toFixed(2).replace('.', '_')}`;

/**
 * The product id the App Store, Google Play and Stripe sell a plan under: `ad_` + the pack's id (a few packs carry a
 * cleaner store name), or its price's id for an offer. Stable for good: a product id can never be reused in a console.
 */
const STORE_ALIAS: Record<string, string> = { relic_pass: 'ad_abyssal_pass', card_basic: 'ad_supply_card', card_elite: 'ad_elite_supply_card' };
export function storeProductId(plan: { id: string; usd: number }): string {
  return plan.id.startsWith('offer:') ? offerTierId(plan.usd) : STORE_ALIAS[plan.id] ?? `ad_${plan.id}`;
}
/** The id a pack sold under before the `ad_` names (Dec 2026): receipts for those products are still honoured. */
export const legacyProductId = (plan: { id: string; usd: number }) => (plan.id.startsWith('offer:') ? offerTierId(plan.usd) : plan.id);

/** The current SKU for a ref that may still carry a pack's old id (an older save or game build). */
export const currentSkuRef = (ref: string): string => RETIRED_SKU.get(ref) ?? ref;

/** Every product the stores must carry. */
export const STORE_PRODUCT_IDS: readonly string[] = [
  ...CATALOG.filter((s) => s.price.kind === 'real').map((s) => storeProductId({ id: s.sku, usd: s.price.kind === 'real' ? s.price.usd : 0 })),
  ...PRICE_LADDER.map(offerTierId),
  ...EXTRA_OFFER_PRICES.map(offerTierId),
];

/** A store product id back to the game's pack ref (for a purchase that comes back with no remembered ref). */
export function refFromProductId(productId: string): string {
  for (const [ref, id] of Object.entries(STORE_ALIAS)) if (id === productId) return ref;
  return productId.startsWith('ad_') && !productId.startsWith('ad_offer_') ? productId.slice(3) : productId;
}
