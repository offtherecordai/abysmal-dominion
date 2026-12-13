import { RESOURCES, RESOURCE_IDS, type ResourceBag, type ResourceId } from '../data/resources';
import { domeTierFor } from '../data/dome';
import { magmaCoreLevel } from '../core/economy';
import { dayIndex, uid, type ActiveOffer, type GameState, type OfferTrigger } from '../core/state';
import type { Grant } from './catalog';
import { SKU_BY_ID } from './catalog';
import { HERO_BY_ID } from '../data/heroes';
import { paidRandomAllowed } from './compliance';
import { CRYSTAL_VALUE, valuePct } from './valuation';

/**
 * Context-triggered offer engine.
 *  - Fires on bottleneck moments (resource shortfall, multi-hour timer, lost battle, new Magma Core tier, ...).
 *  - Price climbs a ladder ($0.99 → $4.99 → $19.99 → $49.99 → $99.99) based on the player's spend history.
 *  - Contents are composed to a target value and the "XXX% Value" label is computed from real contents.
 *  - Frequency-capped (per trigger cooldown, global cooldown, daily cap) to avoid pop-up fatigue.
 */
export const PRICE_LADDER = [0.99, 4.99, 19.99, 49.99, 99.99] as const;
const DEFAULT_VALUE_TARGET = [7, 6, 5, 4.5, 4];
let VALUE_TARGET = [...DEFAULT_VALUE_TARGET];
/** Live-ops hook: value multipliers per ladder rung (clamped so offers can never be priced below 1x or absurdly high). */
export function setValueTargets(v: number[] | null) {
  VALUE_TARGET = DEFAULT_VALUE_TARGET.map((d, i) => Math.min(12, Math.max(1, Number(v?.[i] ?? d) || d)));
}
export const valueTargets = () => [...VALUE_TARGET];
const TRIGGER_COOLDOWN_H: Record<OfferTrigger, number> = {
  resource_shortfall: 3, long_timer: 4, battle_lost: 2, magmacore_tier: 0, tutorial_done: 0, builder_busy: 12, stamina_empty: 4, chapter_done: 0, leviathan_down: 6,
  depths_lost: 6, hero_apex: 0, core_milestone: 0,
};
const OFFER_TTL_H: Record<OfferTrigger, number> = {
  resource_shortfall: 2, long_timer: 2, battle_lost: 1, magmacore_tier: 6, tutorial_done: 24, builder_busy: 24, stamina_empty: 2, chapter_done: 6, leviathan_down: 6,
  depths_lost: 2, hero_apex: 2, core_milestone: 2,
};
/**
 * Friction → relief packs at a fixed price, live for 2 hours: a Squad Boost after a Depths defeat, a Hero Ascension
 * pack for a newly recruited Apex hero, and a Dominion Milestone pack at Magma Core Lv 5, 10, 15 and 20.
 */
export const FIXED_PRICE: Partial<Record<OfferTrigger, (ctx: TriggerCtx) => number>> = {
  depths_lost: () => 2.99, hero_apex: () => 4.99, core_milestone: (c) => ((c.level ?? 5) >= 15 ? 9.99 : 4.99),
};
/** Prices offers use beyond the ladder: each needs its own store product (storeids.ts). */
export const EXTRA_OFFER_PRICES = [2.99, 9.99] as const;
export const MILESTONE_LEVELS = [5, 10, 15, 20] as const;

export interface TriggerCtx { short?: ResourceBag; seconds?: number; enemyPower?: number; tier?: number; heroId?: string; level?: number }

/** Ladder rung for this player: non-spenders start at the bottom; spenders are offered the next step up. */
export function ladderIndex(s: GameState, trigger: OfferTrigger, ctx: TriggerCtx): number {
  if (trigger === 'magmacore_tier') return Math.min(4, Math.max(1, (ctx.tier ?? 2) - 1));
  const maxPaid = Math.max(0, ...s.purchases.map((p) => p.usd));
  let idx = PRICE_LADDER.findIndex((p) => p > maxPaid + 0.001);
  if (idx < 0) idx = PRICE_LADDER.length - 1;
  if (s.totalSpendUsd === 0) {
    // Non-payers: $0.99 until they've ignored a few offers, then $4.99.
    const ignored = s.offers.filter((o) => !o.purchased && o.expiresAt <= s.now).length;
    idx = ignored >= 3 ? 1 : 0;
  }
  return Math.min(idx, PRICE_LADDER.length - 1);
}

function round(n: number) {
  if (n >= 10000) return Math.round(n / 1000) * 1000;
  if (n >= 1000) return Math.round(n / 100) * 100;
  if (n >= 100) return Math.round(n / 10) * 10;
  return Math.max(1, Math.round(n));
}

function compose(s: GameState, trigger: OfferTrigger, ctx: TriggerCtx, usd: number, budget: number): { title: string; subtitle: string; grants: Grant[] } {
  const keysOk = paidRandomAllowed(s.compliance);
  const res = (r: ResourceId, value: number): Grant => ({ type: 'resources', bag: { [r]: round(value / CRYSTAL_VALUE.resource[r]) } });
  const speed = (value: number): Grant => ({ type: 'acceleratorMinutes', amount: round(value / CRYSTAL_VALUE.acceleratorMinute) });
  const crystals = (value: number): Grant => ({ type: 'crystals', amount: round(value) });
  const keysOrSignatures = (value: number): Grant => keysOk
    ? { type: 'goldKeys', amount: Math.max(1, Math.round(value / CRYSTAL_VALUE.goldKey)) }
    : { type: 'bioSignatures', heroId: 'universal', amount: round(value / CRYSTAL_VALUE.signature) };
  switch (trigger) {
    case 'resource_shortfall': {
      const r = (RESOURCE_IDS.find((x) => (ctx.short?.[x] ?? 0) > 0) ?? 'orichalcum') as ResourceId;
      return { title: `${RESOURCES[r].name.split(' / ')[0]} Emergency Supply`, subtitle: 'You are running short — refill now and keep going.',
        grants: [res(r, budget * 0.55), speed(budget * 0.25), crystals(budget * 0.2)] };
    }
    case 'long_timer': return { title: 'Time Warp Cache', subtitle: 'Skip the wait — finish that upgrade now.', grants: [speed(budget * 0.7), crystals(budget * 0.3)] };
    case 'battle_lost': return { title: 'War Chest: Revenge Bundle', subtitle: 'Extra supplies for the next push.',
      grants: [{ type: 'troops', squad: { ironclad: round(budget * 0.35 / CRYSTAL_VALUE.troop * 0.45), rifleman: round(budget * 0.35 / CRYSTAL_VALUE.troop * 0.35), sapper: round(budget * 0.35 / CRYSTAL_VALUE.troop * 0.2) } },
        { type: 'bioSignatures', heroId: 'universal', amount: round(budget * 0.25 / CRYSTAL_VALUE.signature) }, { type: 'relicEssence', amount: round(budget * 0.2 / CRYSTAL_VALUE.relicEssence) }, speed(budget * 0.2)] };
    case 'magmacore_tier': {
      const t = domeTierFor(magmaCoreLevel(s));
      const g: Grant[] = [speed(budget * 0.3), keysOrSignatures(budget * 0.2), res('orichalcum', budget * 0.2), crystals(budget * 0.15)];
      if (t.tier >= 4 && !s.skins.owned.includes('leviathan_bone')) g.push({ type: 'skin', skinId: 'leviathan_bone' });
      else g.push({ type: 'relicEssence', amount: round(budget * 0.15 / CRYSTAL_VALUE.relicEssence) });
      return { title: `${t.name} Celebration Pack`, subtitle: `Your dome has grown into the ${t.name}. Fill your new plots fast.`, grants: g };
    }
    case 'chapter_done': return { title: 'Chapter Victory Pack', subtitle: 'A chapter closed. Carry the momentum into the next one.',
      grants: [keysOrSignatures(budget * 0.3), { type: 'combatManuals', amount: round(budget * 0.25 / CRYSTAL_VALUE.combatManual) }, speed(budget * 0.25), crystals(budget * 0.2)] };
    case 'leviathan_down': return { title: 'Leviathan Spoils', subtitle: 'The gate is open. Gear up for the deeper stratum.',
      grants: [{ type: 'combatManuals', amount: round(budget * 0.3 / CRYSTAL_VALUE.combatManual) }, { type: 'skillManuals', amount: round(budget * 0.25 / CRYSTAL_VALUE.skillManual) }, { type: 'relicEssence', amount: round(budget * 0.2 / CRYSTAL_VALUE.relicEssence) }, crystals(budget * 0.25)] };
    case 'stamina_empty': return { title: 'Oxygen Surge', subtitle: 'Out of Oxygen? Keep hunting.', grants: [{ type: 'stamina', amount: round(budget * 0.6 / CRYSTAL_VALUE.stamina) }, crystals(budget * 0.4)] };
    case 'depths_lost': return { title: 'Squad Boost Pack', subtitle: 'Level the squad up and take the stage back.',
      grants: [{ type: 'combatManuals', amount: round(budget * 0.4 / CRYSTAL_VALUE.combatManual) }, { type: 'bioSignatures', heroId: 'universal', amount: round(budget * 0.3 / CRYSTAL_VALUE.signature) }, { type: 'material', id: 'rigPlating', amount: Math.max(2, Math.round(budget * 0.3 / 60)) }] };
    case 'hero_apex': {
      const id = ctx.heroId && HERO_BY_ID[ctx.heroId] ? ctx.heroId : 'korrath', name = HERO_BY_ID[id].name.split(' ').slice(-1)[0];
      return { title: `${name} Ascension Pack`, subtitle: `BioTags for ${name}: climb the stars while the hero is new.`,
        grants: [{ type: 'bioSignatures', heroId: id, amount: Math.max(10, round(budget * 0.65 / CRYSTAL_VALUE.mythicSignature)) }, { type: 'skillManuals', amount: round(budget * 0.2 / CRYSTAL_VALUE.skillManual) }, crystals(budget * 0.15)] };
    }
    case 'core_milestone': return { title: 'Dominion Milestone Pack', subtitle: `Magma Core Lv ${ctx.level ?? 5}: build on it fast.`,
      grants: [speed(budget * 0.4), res('orichalcum', budget * 0.3), { type: 'batteryPacks', amount: Math.max(1, Math.round(budget * 0.3 / CRYSTAL_VALUE.batteryPack)) }] };
    default: return { title: 'Special Offer', subtitle: '', grants: [crystals(budget)] };
  }
  void usd;
}

/** A new commander's first minutes are sale-free: offers made then wait on the Offer chip instead of popping up. */
export const OFFER_GRACE_MS = 20 * 60_000;
export const inOfferGrace = (s: GameState) => !s.tutorial.done || s.now - s.createdAt < OFFER_GRACE_MS;

function canPopup(s: GameState, trigger: OfferTrigger): boolean {
  const c = s.compliance;
  if (s.popups.day !== dayIndex(s.now)) s.popups = { day: dayIndex(s.now), count: 0, lastAt: s.popups.lastAt, queue: s.popups.queue };
  if (s.popups.count >= c.popupDailyCap && trigger !== 'tutorial_done' && trigger !== 'magmacore_tier') return false;
  if (s.now - s.popups.lastAt < c.popupGlobalCooldownMin * 60_000 && trigger !== 'magmacore_tier') return false;
  const last = s.offerLog[trigger];
  if (last != null && s.now - last < TRIGGER_COOLDOWN_H[trigger] * 3_600_000) return false;
  return true;
}

/**
 * Offers pop up only at happy moments (tutorial done, a new Dome tier, a chapter closed, a Leviathan down). Ones made
 * at a frustrating moment (a defeat, a shortfall, empty Oxygen, a long wait, a busy builder) never pop up:
 * they wait on the Offer chip. A sale thrown at a setback reads as the game blocking the player to sell the fix.
 */
// A lost Depths push is a setback too (Master Directive, Phase 12): its Squad Boost Pack waits on the rail, never pops up.
export const QUIET_TRIGGERS: readonly OfferTrigger[] = ['battle_lost', 'depths_lost', 'resource_shortfall', 'stamina_empty', 'long_timer', 'builder_busy'];
const quiet = (s: GameState, trigger: OfferTrigger) => inOfferGrace(s) || QUIET_TRIGGERS.includes(trigger);

export function maybeTrigger(s: GameState, trigger: OfferTrigger, ctx: TriggerCtx): ActiveOffer | null {
  if (!canPopup(s, trigger)) return null;
  let offer: ActiveOffer | null = null;
  if (trigger === 'tutorial_done' || trigger === 'builder_busy') {
    const sku = SKU_BY_ID[trigger === 'tutorial_done' ? 'first_topup' : 'builder_drone_intro'];
    if (s.purchaseCounters[sku.sku] || (trigger === 'builder_busy' && s.builderDroneUntil > s.now)) return null;
    if (s.offers.some((o) => o.id === `sku:${sku.sku}` && o.expiresAt > s.now)) return null;
    const usd = sku.price.kind === 'real' ? sku.price.usd : 0;
    offer = { id: `sku:${sku.sku}`, trigger, title: sku.name, subtitle: sku.description, usd, grants: sku.grants, valuePct: valuePct(sku.grants, usd),
      createdAt: s.now, expiresAt: s.now + OFFER_TTL_H[trigger] * 3_600_000, purchased: false };
  } else {
    const existing = s.offers.find((o) => o.trigger === trigger && !o.purchased && o.expiresAt > s.now);
    if (existing) { if (!quiet(s, trigger)) s.popups.queue.push(existing.id); s.offerLog[trigger] = s.now; return existing; }
    const fixed = FIXED_PRICE[trigger]?.(ctx);
    const idx = fixed ? Math.max(0, PRICE_LADDER.findIndex((p) => p >= fixed)) : ladderIndex(s, trigger, ctx);
    const usd = fixed ?? PRICE_LADDER[idx];
    const { title, subtitle, grants } = compose(s, trigger, ctx, usd, usd * 100 * VALUE_TARGET[idx]);
    offer = { id: uid('offer'), trigger, title, subtitle, usd, grants, valuePct: valuePct(grants, usd), createdAt: s.now,
      expiresAt: s.now + OFFER_TTL_H[trigger] * 3_600_000, purchased: false };
  }
  s.offers = s.offers.filter((o) => o.expiresAt > s.now - 86_400_000).concat(offer);
  s.offerLog[trigger] = s.now;
  // In the grace period the offer is made (it waits on the Offer chip) but does not pop up or use up the day's pop-ups.
  if (!quiet(s, trigger)) { s.popups.count++; s.popups.lastAt = s.now; s.popups.queue.push(offer.id); }
  return offer;
}

/**
 * The pop-up for `id` has been shown: take it, and anything stale, off the queue. Sent as a command so the server's
 * copy of the save drops it too (otherwise every sync hands the client the same queue back and it pops again).
 */
export function offerSeen(s: GameState, id: string) {
  s.popups.queue = s.popups.queue.filter((q) => q !== id && s.offers.some((o) => o.id === q && !o.purchased && o.expiresAt > s.now));
}

export const activeOffers = (s: GameState) => s.offers.filter((o) => !o.purchased && o.expiresAt > s.now);
