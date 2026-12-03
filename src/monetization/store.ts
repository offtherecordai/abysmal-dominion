import { grant as grantResources } from '../core/economy';
import { PERMANENT, dayIndex, log, type GameState } from '../core/state';
import { addShards } from '../core/heroes';
import { CATALOG, SKU_BY_ID, type Grant, type Sku } from './catalog';
import { MockPaymentProvider, AcceptAllValidator, type PaymentProvider, type ReceiptValidator } from './payments';
import { ELITE_BONUS_LEVELS, XP_PER_LEVEL } from './seasonPass';
import { VIP_POINTS_PER_USD } from './vip';

export type StoreEvent =
  | { type: 'store_view'; category?: string }
  | { type: 'purchase_start'; sku: string }
  | { type: 'purchase_success'; sku: string; usd: number; receiptId: string }
  | { type: 'purchase_fail'; sku: string; reason: string };

export type PurchaseOutcome =
  | { ok: true; sku: Sku }
  | { ok: false; reason: 'unknown_sku' | 'limit_reached' | 'insufficient_gems' | 'payment_failed' | 'invalid_receipt' | 'already_owned'; detail?: string };

const WINDOW_MS = { daily: 86_400_000, weekly: 7 * 86_400_000 } as const;

export function applyGrant(state: GameState, g: Grant) {
  switch (g.type) {
    case 'gems': state.gems += g.amount; break;
    case 'resources': grantResources(state, g.bag); break;
    case 'speedupMinutes': state.speedupMinutes += g.amount; break;
    case 'abyssKeys': state.abyssKeys += g.amount; break;
    case 'heroShards':
      if (g.heroId === 'universal') state.universalShards += g.amount;
      else addShards(state, g.heroId, g.amount);
      break;
    case 'vipPoints': state.vipPoints += g.amount; break;
    case 'secondBuilder':
      if (g.days === 'permanent') state.secondBuilderUntil = PERMANENT;
      else if (state.secondBuilderUntil !== PERMANENT)
        state.secondBuilderUntil = Math.max(state.secondBuilderUntil, state.now) + g.days * 86_400_000;
      break;
    case 'monthlyCard':
      state.monthlyCard.until = Math.max(state.monthlyCard.until, state.now) + g.days * 86_400_000;
      break;
    case 'seasonPass':
      state.seasonPass.premium = true;
      if (g.tier === 'elite') state.seasonPass.xp += ELITE_BONUS_LEVELS * XP_PER_LEVEL;
      break;
  }
}

export function purchasesRemaining(state: GameState, sku: Sku): number {
  if (!sku.limit) return Infinity;
  const c = state.purchaseCounters[sku.sku];
  if (!c) return sku.limit.count;
  const w = sku.limit.window;
  if (w === 'daily' || w === 'weekly') {
    if (state.now - c.windowStart >= WINDOW_MS[w]) return sku.limit.count;
  }
  if (w === 'season' && c.windowStart !== state.seasonPass.season) return sku.limit.count;
  return Math.max(0, sku.limit.count - c.count);
}

function bumpCounter(state: GameState, sku: Sku) {
  if (!sku.limit) return;
  const key = sku.sku;
  const fresh = purchasesRemaining(state, sku) === sku.limit.count;
  const windowStart = sku.limit.window === 'season' ? state.seasonPass.season
    : sku.limit.window === 'daily' ? dayIndex(state.now) * 86_400_000 : state.now;
  const prev = state.purchaseCounters[key];
  state.purchaseCounters[key] = fresh || !prev ? { count: 1, windowStart } : { count: prev.count + 1, windowStart: prev.windowStart };
}

export class StoreService {
  private listeners: ((e: StoreEvent) => void)[] = [];
  constructor(
    private readonly provider: PaymentProvider = new MockPaymentProvider(),
    private readonly validator: ReceiptValidator = new AcceptAllValidator(),
  ) {}

  /** Analytics / telemetry hook. */
  onEvent(fn: (e: StoreEvent) => void) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter((l) => l !== fn); }; }
  private emit(e: StoreEvent) { for (const l of this.listeners) l(e); }

  displayPrice(sku: Sku) { return this.provider.displayPrice(sku); }

  /** Offers visible right now (hides sold-out lifetime offers and owned permanents). */
  listOffers(state: GameState): Sku[] {
    return CATALOG.filter((s) => {
      if (s.sku === 'builder2_perm' && state.secondBuilderUntil === PERMANENT) return false;
      if (s.category === 'pass' && state.seasonPass.premium) return false;
      if (s.limit?.window === 'lifetime' && purchasesRemaining(state, s) === 0) return false;
      return true;
    });
  }

  async purchase(state: GameState, skuId: string): Promise<PurchaseOutcome> {
    const sku = SKU_BY_ID[skuId];
    if (!sku) return { ok: false, reason: 'unknown_sku' };
    this.emit({ type: 'purchase_start', sku: skuId });
    if (purchasesRemaining(state, sku) <= 0) return this.fail(skuId, 'limit_reached');
    if (sku.category === 'pass' && state.seasonPass.premium) return this.fail(skuId, 'already_owned');

    if (sku.price.kind === 'gems') {
      if (state.gems < sku.price.amount) return this.fail(skuId, 'insufficient_gems');
      state.gems -= sku.price.amount;
      this.fulfil(state, sku, `gems-${Date.now().toString(36)}`, 'gems');
      return { ok: true, sku };
    }

    const result = await this.provider.charge(sku);
    if (!result.ok || !result.receiptId) return this.fail(skuId, 'payment_failed', result.error);
    const valid = await this.validator.validate(this.provider.id, skuId, result.receiptId);
    if (!valid) return this.fail(skuId, 'invalid_receipt');
    this.fulfil(state, sku, result.receiptId, this.provider.id);
    state.vipPoints += Math.round(sku.price.usd * VIP_POINTS_PER_USD);
    this.emit({ type: 'purchase_success', sku: skuId, usd: sku.price.usd, receiptId: result.receiptId });
    return { ok: true, sku };
  }

  private fulfil(state: GameState, sku: Sku, receiptId: string, provider: string) {
    for (const g of sku.grants) applyGrant(state, g);
    bumpCounter(state, sku);
    state.purchases.push({ sku: sku.sku, at: state.now, receiptId, provider });
    log(state, `Store: ${sku.name} delivered.`);
  }

  private fail(sku: string, reason: Exclude<PurchaseOutcome, { ok: true }>['reason'], detail?: string): PurchaseOutcome {
    this.emit({ type: 'purchase_fail', sku, reason });
    return { ok: false, reason, detail };
  }
}
