/**
 * Dome skin preview: tap a skin in Shop → Skins (or on the Commander profile) to see the full painting, animated, with
 * what it does and the button to equip, unlock or buy it.
 */
import { DOME_SKINS, SKIN_BY_ID, type DomeSkin } from '../data/dome';
import type { GameState } from '../core/state';
import { fmtNum } from '../core/format';
import type { StoreService } from '../monetization/store';
import { CRY, esc, priceHtml } from './html';
import { skinPreview } from './profile';
import { skinStage } from './skinfx';
import { CREATOR_QUOTE, ownsSkin, visibleSkins } from '../core/creator';

/** What the skin's button does for this commander: equip it, unlock it with Crystals, buy it, or go to the Abyssal Pass. */
export interface SkinAction { label: string; act: string; v: string; off: boolean; state: 'equipped' | 'owned' | 'crystals' | 'store' | 'pass' }
export function skinAction(s: GameState, store: StoreService, sk: DomeSkin): SkinAction {
  const owned = ownsSkin(s, sk.id), eq = s.skins.equipped === sk.id;
  // The Creator's Citadel: Equip / Unequip for its owner; nothing at all (no price, no route) for anyone else.
  if (sk.source === 'creator') return owned ? (eq ? { label: 'UNEQUIP', act: 'equipskin', v: 'default', off: false, state: 'equipped' } : { label: 'EQUIP', act: 'equipskin', v: sk.id, off: false, state: 'owned' }) : { label: 'PERMANENTLY UNOBTAINABLE', act: 'none', v: '', off: true, state: 'owned' };
  if (owned) return eq ? { label: 'EQUIPPED', act: 'equipskin', v: sk.id, off: true, state: 'equipped' } : { label: 'EQUIP', act: 'equipskin', v: sk.id, off: false, state: 'owned' };
  if (sk.source === 'crystals' && sk.crystals) return { label: `${CRY}${fmtNum(sk.crystals)}`, act: 'skinunlock', v: sk.id, off: s.crystals < sk.crystals, state: 'crystals' };
  const sku = sk.sku ? store.listOffers(s).find((x) => x.sku === sk.sku) : undefined;
  if (sku) return { label: priceHtml(store.displayPrice(sku)), act: 'buy', v: sku.sku, off: false, state: 'store' };
  return { label: 'ABYSSAL PASS', act: 'gotostore', v: 'pass', off: false, state: 'pass' };
}
const SOURCE: Record<DomeSkin['source'], string> = { default: 'Standard issue', store: 'Shop exclusive', pass: 'Abyssal Pass exclusive', event: 'Event reward', crystals: 'Crystal unlock', exclusive: 'Enforcer exclusive', creator: 'Creator Exclusive · 1 of 1 · Permanently unobtainable' };

export function skinModal(s: GameState, store: StoreService, id: string): string {
  const sk = SKIN_BY_ID[id] ?? DOME_SKINS[0], a = skinAction(s, store, sk);
  const list = visibleSkins(s);
  const i = Math.max(0, list.findIndex((k) => k.id === sk.id)), prev = list[(i - 1 + list.length) % list.length], next = list[(i + 1) % list.length];
  const stat = sk.bonus ? `<span class="skv-buff">${esc(sk.bonus)}</span>` : '<span class="skv-buff none">Looks only · no stats</span>';
  return `<div class="skv${sk.source === 'creator' ? ' creator' : ''}">
    <div class="skv-stage">${skinStage(sk, 'big') || skinPreview(sk)}
      <button class="skv-nav l" data-act="skinview" data-v="${prev.id}" aria-label="Previous skin">‹</button><button class="skv-nav r" data-act="skinview" data-v="${next.id}" aria-label="Next skin">›</button>
      ${a.state === 'equipped' ? '<i class="skv-on">EQUIPPED</i>' : ''}</div>
    <h2 class="skv-name">${esc(sk.name)}</h2>
    <p class="skv-src">${SOURCE[sk.source]}</p>
    <div class="skv-buffs">${stat}<span class="skv-buff">Shows on your Home Dome on the Trench Map</span></div>
    <p class="skv-desc">${esc(sk.description)}</p>${sk.source === 'creator' ? `<blockquote class="skv-quote">“${esc(CREATOR_QUOTE)}”</blockquote><p class="skv-owner">♛ Permanently owned · bound to this account · cannot be traded or gifted</p>` : ''}
    <button class="btn ${a.off && a.state !== 'equipped' ? '' : 'glow'} skv-cta" data-act="${a.act}" data-v="${esc(a.v)}" ${a.off ? 'disabled' : ''}>${a.label}</button>
    <p class="skv-dots">${list.map((k) => `<i class="${k.id === sk.id ? 'on' : ''}"></i>`).join('')}</p></div>`;
}
