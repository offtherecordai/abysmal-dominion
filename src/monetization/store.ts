import { applyGrants } from '../core/grants';
import { vipChestGrants } from '../core/progress';
import { DAY, PERMANENT, dayIndex, log, type ActiveOffer, type GameState } from '../core/state';
import { CATALOG, SKU_BY_ID, type Grant, type Sku } from './catalog';
import { paidRandomAllowed } from './compliance';
import { AcceptAllValidator, MockPaymentProvider, type PaymentProvider, type ReceiptValidator } from './payments';
import { VIP_POINTS_PER_USD, vipLevel } from './vip';

export type StoreEvent =
  | { type: 'purchase_start'; sku: string } | { type: 'purchase_success'; sku: string; usd: number; receiptId: string }
  | { type: 'purchase_fail'; sku: string; reason: string } | { type: 'offer_shown'; offer: string; trigger: string; usd: number };

export type FailReason = 'unknown_sku' | 'limit_reached' | 'insufficient_gems' | 'payment_failed' | 'invalid_receipt' | 'locked' | 'spend_cap' | 'region_restricted' | 'expired';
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
function bump(s: GameState, sku: Sku) {
  if (!sku.limit) return;
  const fresh = purchasesRemaining(s, sku) === sku.limit.count;
  const ws = sku.limit.window === 'daily' ? dayIndex(s.now) : sku.limit.window === 'season' ? s.seasonPass.season : s.now;
  const prev = s.purchaseCounters[sku.sku];
  s.purchaseCounters[sku.sku] = fresh || !prev ? { count: 1, windowStart: ws } : { count: prev.count + 1, windowStart: prev.windowStart };
}

export function skuVisible(s: GameState, sku: Sku): boolean {
  if (sku.random && sku.price.kind === 'real' && !paidRandomAllowed(s.compliance)) return false;
  if (sku.requires?.vip && vipLevel(s.vipPoints) < sku.requires.vip) return false;
  if (sku.requires?.tutorialDone && !s.tutorial.done) return false;
  if (sku.category === 'builder' && sku.sku !== 'builder_drone_rent' && s.builderDroneUntil === PERMANENT) return false;
  if (sku.sku === 'builder_drone_intro' && !s.offers.some((o) => o.id === 'sku:builder_drone_intro' && o.expiresAt > s.now)) return false;
  if (sku.category === 'pass' && s.seasonPass.premium) return false;
  if (sku.category === 'skins' && sku.grants.every((g) => g.type === 'skin' && s.skins.owned.includes(g.skinId))) return false;
  if (sku.limit?.window === 'lifetime' && purchasesRemaining(s, sku) === 0) return false;
  return true;
}

export const skuGrants = (s: GameState, sku: Sku): Grant[] => (sku.sku === 'vip_daily_free' ? vipChestGrants(s) : sku.grants);

export class StoreService {
  private listeners: ((e: StoreEvent) => void)[] = [];
  constructor(private readonly provider: PaymentProvider = new MockPaymentProvider(), private readonly validator: ReceiptValidator = new AcceptAllValidator()) {}
  onEvent(fn: (e: StoreEvent) => void) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter((l) => l !== fn); }; }
  emit(e: StoreEvent) { for (const l of this.listeners) l(e); }
  displayPrice(sku: Sku) { return sku.price.kind === 'free' ? 'FREE' : this.provider.displayPrice(sku); }
  listOffers(s: GameState) { return CATALOG.filter((x) => skuVisible(s, x)); }

  private spendCapHit(s: GameState, usd: number) {
    const c = s.compliance;
    if (!c.isMinor || c.minorMonthlyCapUsd == null) return false;
    const monthAgo = s.now - 30 * DAY;
    const spent = s.purchases.filter((p) => p.at >= monthAgo).reduce((a, p) => a + p.usd, 0);
    return spent + usd > c.minorMonthlyCapUsd;
  }

  private async charge(s: GameState, id: string, usd: number, name: string, grants: Grant[]): Promise<PurchaseOutcome & { receiptId?: string }> {
    if (this.spendCapHit(s, usd)) return this.fail(id, 'spend_cap');
    const pseudo = { sku: id, name, category: 'offers', description: '', price: { kind: 'real', usd }, grants } as Sku;
    const r = await this.provider.charge(pseudo);
    if (!r.ok || !r.receiptId) return this.fail(id, 'payment_failed');
    if (!(await this.validator.validate(this.provider.id, id, r.receiptId))) return this.fail(id, 'invalid_receipt');
    applyGrants(s, grants);
    s.vipPoints += Math.round(usd * VIP_POINTS_PER_USD);
    s.totalSpendUsd = Math.round((s.totalSpendUsd + usd) * 100) / 100;
    s.purchases.push({ sku: id, at: s.now, receiptId: r.receiptId, provider: this.provider.id, usd });
    log(s, `Store: ${name} delivered.`);
    this.emit({ type: 'purchase_success', sku: id, usd, receiptId: r.receiptId });
    return { ok: true, name, receiptId: r.receiptId };
  }

  async purchase(s: GameState, skuId: string): Promise<PurchaseOutcome> {
    const sku = SKU_BY_ID[skuId];
    if (!sku) return { ok: false, reason: 'unknown_sku' };
    this.emit({ type: 'purchase_start', sku: skuId });
    if (sku.random && sku.price.kind === 'real' && !paidRandomAllowed(s.compliance)) return this.fail(skuId, 'region_restricted');
    if ((sku.requires?.vip && vipLevel(s.vipPoints) < sku.requires.vip) || (sku.requires?.tutorialDone && !s.tutorial.done)) return this.fail(skuId, 'locked');
    if (purchasesRemaining(s, sku) <= 0) return this.fail(skuId, 'limit_reached');
    const grants = skuGrants(s, sku);
    if (sku.price.kind === 'free') { applyGrants(s, grants); bump(s, sku); return { ok: true, name: sku.name }; }
    if (sku.price.kind === 'gems') {
      if (s.gems < sku.price.amount) return this.fail(skuId, 'insufficient_gems');
      s.gems -= sku.price.amount; applyGrants(s, grants); bump(s, sku);
      return { ok: true, name: sku.name };
    }
    const r = await this.charge(s, skuId, sku.price.usd, sku.name, grants);
    if (r.ok) { bump(s, sku); this.markOfferBought(s, `sku:${skuId}`); }
    return r;
  }

  async purchaseOffer(s: GameState, offerId: string): Promise<PurchaseOutcome> {
    if (offerId.startsWith('sku:')) return this.purchase(s, offerId.slice(4));
    const o = s.offers.find((x) => x.id === offerId);
    if (!o || o.purchased || o.expiresAt <= s.now) return { ok: false, reason: 'expired' };
    const r = await this.charge(s, `offer:${o.trigger}:${o.usd}`, o.usd, o.title, o.grants);
    if (r.ok) o.purchased = true;
    return r;
  }
  private markOfferBought(s: GameState, id: string) { const o = s.offers.find((x) => x.id === id); if (o) o.purchased = true; }
  trackShown(o: ActiveOffer) { this.emit({ type: 'offer_shown', offer: o.id, trigger: o.trigger, usd: o.usd }); }
  private fail(sku: string, reason: FailReason): PurchaseOutcome { this.emit({ type: 'purchase_fail', sku, reason }); return { ok: false, reason }; }
}
