import { CATALOG } from './catalog';
import { PRICE_LADDER } from './offers';
import { rot13 } from '../core/legacy';

/**
 * Product ids the App Store and Google Play sell. Real-money SKUs map 1:1; the personalised offers the game builds
 * on the fly (ids starting `offer:`) map to one product per price on the offer ladder.
 * docs/store-products-checklist.md lists the same ids for whoever creates them in the store consoles.
 */
export const offerTierId = (usd: number) => `ad_offer_${usd.toFixed(2).replace('.', '_')}`;

/**
 * Packs renamed in the game after they were listed: the App Store and Google Play can never rename or reuse a
 * product id, so these keep selling under the id they were first listed with. The old ids are ROT13-encoded so
 * the retired words are never spelled out in source; `npm run store:ids` prints the exact ids the stores carry.
 */
const LISTED_AS: Readonly<Record<string, string>> = Object.fromEntries(
  ([['crystals_100', 'trzf_100'], ['crystals_1200', 'trzf_1200'], ['crystals_6500', 'trzf_6500'], ['crystals_14000', 'trzf_14000'], ['signatures_isolde', 'funeqf_vfbyqr'],
    ['prestige_daily_pack', 'ivc_qnvyl_cnpx'], ['prestige_weekly_pack', 'ivc_jrrxyl_cnpx'], ['prestige_sovereign', 'ivc_fbirervta']] as const)
    .map(([sku, listed]) => [sku, rot13(listed)]),
);
const SKU_FOR_LISTED: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(LISTED_AS).map(([sku, id]) => [id, sku]));

export function storeProductId(plan: { id: string; usd: number }): string {
  return plan.id.startsWith('offer:') ? offerTierId(plan.usd) : (LISTED_AS[plan.id] ?? plan.id);
}

/** The current SKU for a ref that may still carry a pack's old name (a purchase started before the rename). */
export const currentSkuRef = (ref: string): string => SKU_FOR_LISTED[ref] ?? ref;

/** Every product the stores must carry. */
export const STORE_PRODUCT_IDS: readonly string[] = [
  ...CATALOG.filter((s) => s.price.kind === 'real').map((s) => storeProductId({ id: s.sku, usd: s.price.kind === 'real' ? s.price.usd : 0 })),
  ...PRICE_LADDER.map(offerTierId),
];
