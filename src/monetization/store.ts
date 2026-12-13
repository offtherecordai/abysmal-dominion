import { SURGE_PACKS } from '../core/storm';
import { PACK_GIFT_MIN_USD, receivePackGift } from '../core/loops';
import { applyGrants } from '../core/grants';
import { prestigeChestGrants } from '../core/progress';
import { DAY, PERMANENT, dayIndex, log, type ActiveOffer, type GameState } from '../core/state';
import { CATALOG, FREE_DAILY_SKU, SKU_BY_ID, type Grant, type Sku } from './catalog';
import { paidRandomAllowed } from './compliance';
import { AcceptAllValidator, MockPaymentProvider, type PaymentProvider, type ReceiptValidator } from './payments';
import { PRESTIGE_POINTS_PER_USD, prestigeLevel } from './prestige';
import { currentSkuRef, storeProductId } from './storeids';
import { MARCH_MAX, marchSlots } from '../core/actions';

export type StoreEvent =
  | { type: 'purchase_start'; sku: string } | { type: 'purchase_success'; sku: string; usd: number; receiptId: string }
  | { type: 'purchase_fail'; sku: string; reason: string } | { type: 'offer_shown'; offer: string; trigger: string; usd: number };

export type FailReason = 'unknown_sku' | 'limit_reached' | 'insufficient_crystals' | 'payment_failed' | 'payment_cancelled' | 'payment_pending' | 'store_unavailable' | 'invalid_receipt' | 'locked' | 'spend_cap' | 'region_restricted' | 'expired' | 'requires_payment';
export type PurchaseOutcome = { ok: true; name: string } | { ok: false; reason: FailReason };

export function purchasesRemaining(s: GameState, sku: Sku): number {
  if (!sku.limit) return Infinity;
  const c = s.purchaseCounters[sku.sku];
  if (!c) return sku.limit.count;
  const w = sku.limit.window;
  if (w === 'daily' && c.windowStart !== dayIndex(s.now)) return sku.limit.count;
  if (w === 'weekly' && s.now - c.windowStart >= 7 * DAY) return sku.limit.count;
  if (w === 'season' && c.windowStart !== s.seasonPass.season) return sku.limit.count;
  return Math.max(0, sku.limit.count - c.count);
}
/** Count one purchase of a limited SKU (owner tools mark March Packs owned with it too). */
export function markBought(s: GameState, sku: Sku) { bump(s, sku); }
function bump(s: GameState, sku: Sku) {
  if (!sku.limit) return;
  const fresh = purchasesRemaining(s, sku) === sku.limit.count;
  const ws = sku.limit.window === 'daily' ? dayIndex(s.now) : sku.limit.window === 'season' ? s.seasonPass.season : s.now;
  const prev = s.purchaseCounters[sku.sku];
  s.purchaseCounters[sku.sku] = fresh || !prev ? { count: 1, windowStart: ws } : { count: prev.count + 1, windowStart: prev.windowStart };
}

/** Supply Chain: has this step been bought (or claimed) in its current window? Each step opens the next. */
export function chainStepDone(s: GameState, skuId: string): boolean {
  const prev = SKU_BY_ID[skuId];
  return !!prev && purchasesRemaining(s, prev) === 0;
}
/** The Supply Chain's five steps, in order. */
export const chainSkus = () => CATALOG.filter((x) => x.category === 'chain');
/** A March Pack is not sold once every march queue (8) is open: it would buy nothing. */
const marchPackUseless = (s: GameState, sku: Sku) => sku.grants.some((g) => g.type === 'marchQueue') && marchSlots(s) >= MARCH_MAX;
export function skuVisible(s: GameState, sku: Sku): boolean {
  if (sku.random && sku.price.kind === 'real' && !paidRandomAllowed(s.compliance)) return false;
  if (sku.requires?.prestige && prestigeLevel(s.prestigePoints) < sku.requires.prestige) return false;
  if (sku.requires?.tutorialDone && !s.tutorial.done) return false;
  if (sku.category === 'builder' && sku.sku !== 'builder_drone_rent' && s.builderDroneUntil === PERMANENT) return false;
  if (sku.sku === 'builder_drone_intro' && !s.offers.some((o) => o.id === 'sku:builder_drone_intro' && o.expiresAt > s.now)) return false;
  if (sku.category === 'pass' && s.seasonPass.premium) return false;
  if (sku.category === 'skins' && sku.grants.every((g) => g.type === 'skin' && s.skins.owned.includes(g.skinId))) return false;
  if (sku.limit?.window === 'lifetime' && purchasesRemaining(s, sku) === 0) return false;
  if (marchPackUseless(s, sku)) return false;
  return true;
}

export const skuGrants = (s: GameState, sku: Sku): Grant[] => (sku.sku === FREE_DAILY_SKU ? prestigeChestGrants(s) : sku.grants);

/** Synchronous checks shared by client and server; null means the SKU may be bought now. */
export function purchaseBlock(s: GameState, sku: Sku): FailReason | null {
  if (sku.random && sku.price.kind === 'real' && !paidRandomAllowed(s.compliance)) return 'region_restricted';
  if ((sku.requires?.prestige && prestigeLevel(s.prestigePoints) < sku.requires.prestige) || (sku.requires?.tutorialDone && !s.tutorial.done)) return 'locked';
  if (sku.requires?.after && !chainStepDone(s, sku.requires.after)) return 'locked';
  if (purchasesRemaining(s, sku) <= 0) return 'limit_reached';
  if (marchPackUseless(s, sku)) return 'limit_reached';
  return null;
}

/** Free and crystal-priced SKUs. Real-money SKUs return `requires_payment` (they go through a payment provider + receipt check). */
export function purchaseSoft(s: GameState, skuId: string): PurchaseOutcome {
  const sku = SKU_BY_ID[skuId];
  if (!sku) return { ok: false, reason: 'unknown_sku' };
  const block = purchaseBlock(s, sku);
  if (block) return { ok: false, reason: block };
  const grants = skuGrants(s, sku);
  if (sku.price.kind === 'free') { applyGrants(s, grants); bump(s, sku); return { ok: true, name: sku.name }; }
  if (sku.price.kind === 'crystals') {
    if (s.crystals < sku.price.amount) return { ok: false, reason: 'insufficient_crystals' };
    s.crystals -= sku.price.amount; applyGrants(s, grants); bump(s, sku);
    return { ok: true, name: sku.name };
  }
  return { ok: false, reason: 'requires_payment' };
}

/** What a real-money purchase would deliver, without charging. `ref` is a SKU id or an active offer id. */
export interface PaidPlan { id: string; usd: number; name: string; grants: Grant[]; commit: () => void }
export function planPaid(s: GameState, ref: string): PaidPlan | { fail: FailReason } {
  if (ref.startsWith('sku:')) ref = ref.slice(4);
  ref = currentSkuRef(ref);
  const sku = SKU_BY_ID[ref];
  if (sku) {
    if (sku.price.kind !== 'real') return { fail: 'unknown_sku' };
    const block = purchaseBlock(s, sku);
    if (block) return { fail: block };
    return { id: sku.sku, usd: sku.price.usd, name: sku.name, grants: skuGrants(s, sku), commit: () => { bump(s, sku); const o = s.offers.find((x) => x.id === `sku:${sku.sku}`); if (o) o.purchased = true; } };
  }
  const o = s.offers.find((x) => x.id === ref);
  if (!o) return { fail: 'unknown_sku' };
  if (o.purchased || o.expiresAt <= s.now) return { fail: 'expired' };
  return { id: `offer:${o.trigger}:${o.usd}`, usd: o.usd, name: o.title, grants: o.grants, commit: () => { o.purchased = true; } };
}

export function minorSpendCapHit(s: GameState, usd: number) {
  const c = s.compliance;
  if (!c.isMinor || c.minorMonthlyCapUsd == null) return false;
  const monthAgo = s.now - 30 * DAY;
  const spent = s.purchases.filter((p) => p.at >= monthAgo).reduce((a, p) => a + p.usd, 0);
  return spent + usd > c.minorMonthlyCapUsd;
}

/**
 * Owner tools, Free Shop Packs: hand over everything a Shop pack or personal offer delivers, for nothing. Counts
 * toward the pack's purchase limit like a buy (so March Packs, one-time packs and offers behave as owned), but
 * records no payment, no spend and no Prestige points. The owner check is the caller's (core/enforcer.ts).
 */
export function claimFree(s: GameState, ref: string): PurchaseOutcome {
  if (ref.startsWith('sku:')) ref = ref.slice(4);
  ref = currentSkuRef(ref);
  const sku = SKU_BY_ID[ref];
  if (sku) {
    const block = purchaseBlock(s, sku);
    if (block) return { ok: false, reason: block };
    applyGrants(s, skuGrants(s, sku)); bump(s, sku);
    const o = s.offers.find((x) => x.id === `sku:${sku.sku}`); if (o) o.purchased = true;
    return { ok: true, name: sku.name };
  }
  const plan = planPaid(s, ref);
  if ('fail' in plan) return { ok: false, reason: plan.fail };
  applyGrants(s, plan.grants); plan.commit();
  return { ok: true, name: plan.name };
}

/** Deliver a verified real-money purchase. Receipts are single-use. */
export function deliverPaid(s: GameState, plan: PaidPlan, receiptId: string, provider: string): PurchaseOutcome {
  if (s.purchases.some((p) => p.receiptId === receiptId)) return { ok: false, reason: 'invalid_receipt' };
  applyGrants(s, plan.grants);
  s.prestigePoints += Math.round(plan.usd * PRESTIGE_POINTS_PER_USD);
  s.totalSpendUsd = Math.round((s.totalSpendUsd + plan.usd) * 100) / 100;
  s.purchases.push({ sku: plan.id, at: s.now, receiptId, provider, usd: plan.usd });
  plan.commit();
  log(s, `Store: ${plan.name} delivered.`);
  // Covenant Pack Gift Chest: a $4.99+ pack drops a chest for the buyer here; the game server drops one for every other member.
  if (plan.usd >= PACK_GIFT_MIN_USD && s.covenant?.id) receivePackGift(s, s.commander || 'You', plan.name, plan.usd);
  // Covenant Supply Beacon: the simulated Covenant gets its crates here; real members are served by the game server.
  if (SURGE_PACKS.includes(plan.id) && s.covenant?.id) log(s, `Covenant Supply Beacon lit: every member of [${s.covenant.tag}] ${s.covenant.name} received a free Covenant Supply Crate from your ${plan.name}.`);
  return { ok: true, name: plan.name };
}

export class StoreService {
  private listeners: ((e: StoreEvent) => void)[] = [];
  constructor(private provider: PaymentProvider = new MockPaymentProvider(), private readonly validator: ReceiptValidator = new AcceptAllValidator()) {}
  /** The apps swap in the App Store / Google Play provider once the store plugin has loaded. */
  useProvider(p: PaymentProvider) { this.provider = p; }
  onEvent(fn: (e: StoreEvent) => void) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter((l) => l !== fn); }; }
  emit(e: StoreEvent) { for (const l of this.listeners) l(e); }
  get providerId() { return this.provider.id; }
  /** Owner tools, Free Shop Packs ON: every price reads FREE (the app sets this each render from freePacksOn). */
  freeForOwner = false;
  displayPrice(sku: Sku) { return sku.price.kind === 'free' || this.freeForOwner ? 'FREE' : this.provider.displayPrice(sku); }
  /** Price label for a personalised offer: the store's local price for its price tier when there is one. */
  offerPrice(usd: number) { return this.freeForOwner ? 'FREE' : this.provider.priceFor?.(storeProductId({ id: 'offer:', usd }), usd) ?? `$${usd.toFixed(2)}`; }
  /** What the game server should check for a payment made by chargeOnly. */
  receiptFor(receiptId: string) { return this.provider.receiptFor?.(receiptId) ?? receiptId; }
  /** Report the server's answer so the platform transaction can be closed. */
  settle(receiptId: string, res: { ok: boolean; reason?: string }) { return this.provider.settle?.(receiptId, res) ?? Promise.resolve(); }
  listOffers(s: GameState) { return CATALOG.filter((x) => skuVisible(s, x)); }

  /** Charge the platform for a real-money SKU or offer and return the receipt, without delivering (server mode delivers). */
  async chargeOnly(s: GameState, ref: string): Promise<{ ok: true; receiptId: string } | { ok: false; reason: FailReason }> {
    const plan = planPaid(s, ref);
    if ('fail' in plan) return this.fail(ref, plan.fail) as { ok: false; reason: FailReason };
    if (minorSpendCapHit(s, plan.usd)) return this.fail(ref, 'spend_cap') as { ok: false; reason: FailReason };
    const pseudo = { sku: plan.id, name: plan.name, category: 'offers', description: '', price: { kind: 'real', usd: plan.usd }, grants: plan.grants } as Sku;
    const r = await this.provider.charge(pseudo);
    if (!r.ok || !r.receiptId) {
      const why: FailReason = r.error === 'cancelled' ? 'payment_cancelled' : r.error === 'pending' ? 'payment_pending' : r.error === 'unavailable' ? 'store_unavailable' : 'payment_failed';
      return this.fail(ref, why) as { ok: false; reason: FailReason };
    }
    return { ok: true, receiptId: r.receiptId };
  }

  /** Offline / local mode: charge, validate and deliver on this device. */
  async purchase(s: GameState, ref: string): Promise<PurchaseOutcome> {
    if (ref.startsWith('sku:')) ref = ref.slice(4);
    this.emit({ type: 'purchase_start', sku: ref });
    const soft = purchaseSoft(s, ref);
    if (soft.ok || soft.reason !== 'requires_payment') return soft.ok ? soft : this.fail(ref, soft.reason);
    const r = await this.chargeOnly(s, ref);
    if (!r.ok) return r;
    if (!(await this.validator.validate(this.provider.id, ref, r.receiptId))) return this.fail(ref, 'invalid_receipt');
    const plan = planPaid(s, ref);
    if ('fail' in plan) return this.fail(ref, plan.fail);
    const out = deliverPaid(s, plan, r.receiptId, this.provider.id);
    if (out.ok) this.emit({ type: 'purchase_success', sku: plan.id, usd: plan.usd, receiptId: r.receiptId });
    return out;
  }

  async purchaseOffer(s: GameState, offerId: string): Promise<PurchaseOutcome> {
    if (offerId.startsWith('sku:')) return this.purchase(s, offerId.slice(4));
    const r = await this.chargeOnly(s, offerId);
    if (!r.ok) return r;
    if (!(await this.validator.validate(this.provider.id, offerId, r.receiptId))) return this.fail(offerId, 'invalid_receipt');
    const plan = planPaid(s, offerId);
    if ('fail' in plan) return this.fail(offerId, plan.fail);
    const out = deliverPaid(s, plan, r.receiptId, this.provider.id);
    if (out.ok) this.emit({ type: 'purchase_success', sku: plan.id, usd: plan.usd, receiptId: r.receiptId });
    return out;
  }
  trackShown(o: ActiveOffer) { this.emit({ type: 'offer_shown', offer: o.id, trigger: o.trigger, usd: o.usd }); }
  private fail(sku: string, reason: FailReason): PurchaseOutcome { this.emit({ type: 'purchase_fail', sku, reason }); return { ok: false, reason }; }
}
