/**
 * Ghost Veil screens: the HUD buff chip, the inventory (six item cards in silver bulkhead frames), the overwrite
 * and shatter prompts, the dome-popup status card and the store packs. Rules are in core/veil.ts; the map dome is
 * ui/veilfx.ts.
 */
import { nameplateHtml } from './profile';
import type { GameState } from '../core/state';
import { CITADEL_NAME } from '../core/world';
import {
  VEILS, VEIL_BOUNCE, VEIL_COOLDOWN_MIN, VEIL_TIERS, VEIL_WARNING, veilClock, veilCooldown, veilCount, veilLeft, veilName, veilSpan, veiled,
  type VeilDef, type VeilTier,
} from '../core/veil';
import { SKU_BY_ID } from '../monetization/catalog';
import { purchasesRemaining, type StoreService } from '../monetization/store';
import { consIcon, esc, priceHtml } from './html';
import { veilIcon } from './veilfx';

/** A live countdown the game loop keeps ticking (`HH:MM:SS`, or `DDd HHh` beyond a day). */
export const veilTimer = (s: GameState, until: number, cls = '') => `<b class="gv-clock ${cls}" data-veil="${until}">${veilClock(until - s.now)}</b>`;

/**
 * Compact buff indicator for the HUD: the veil glyph over its live countdown (or the recharge after a shatter).
 * It rides at the top of the right-edge alert rail, which has clear space on every screen.
 */
export function veilChip(s: GameState): string {
  const up = veiled(s), cd = !up && veilCooldown(s) > 0;
  if (!up && !cd) return '';
  const title = up ? `${veilName(s.pvp.veilKind)} active: raids, rallies and recon bounce off your dome` : 'Ghost Veil shattered: a new one can be raised when this runs out';
  return `<button class="al-chip gv-chip${cd ? ' cd' : ''}" data-act="veil" title="${esc(title)}" aria-label="${up ? 'Ghost Veil active' : 'Ghost Veil recharging'}">
    <span class="al-ico">${veilIcon()}</span>${veilTimer(s, up ? s.pvp.veilUntil : s.pvp.veilCooldownUntil)}<small>${up ? 'Ghost Veil' : 'Recharge'}</small></button>`;
}

/** What a veil allows and what breaks it. */
const RULES = `<ul class="gv-rules">
  <li class="ok"><b>Blocked:</b> Dome Sieges, Rallies and Scout probes against your dome. Fleets already on the way bounce off harmlessly.</li>
  <li class="ok"><b>Still yours:</b> hunt trench monsters, answer Stranded Pod beacons, dredge Strata Pockets, and sail in Covenant Hunts.</li>
  <li class="no"><b>Shatters the veil:</b> scouting or attacking another Commander, or marching on ${esc(CITADEL_NAME)} (${VEIL_COOLDOWN_MIN}-minute cooldown).</li></ul>`;

/** Status block: what is up, for how long, and what it does. */
export function veilStatus(s: GameState, compact = false): string {
  const up = veiled(s), cd = veilCooldown(s) > 0;
  const head = up ? `<span class="gv-state on">Active</span><h4>${esc(veilName(s.pvp.veilKind))}</h4>${veilTimer(s, s.pvp.veilUntil, 'big')}`
    : cd ? `<span class="gv-state cd">Shattered</span><h4>Recharging</h4>${veilTimer(s, s.pvp.veilCooldownUntil, 'big')}`
    : `<span class="gv-state off">Exposed</span><h4>No Ghost Veil</h4><b class="gv-clock big off">--:--:--</b>`;
  const note = up ? 'Your dome is hidden from raids, rallies and recon.' : cd ? 'A new Ghost Veil can be raised when the cooldown ends.' : 'Rival Commanders can scout and raid your dome.';
  return `<div class="gv-status${up ? ' on' : cd ? ' cd' : ''}${compact ? ' compact' : ''}"><div class="gv-emblem">${consIcon('ghost_veil', 'gv-item-art')}</div><div class="gv-st-body">${head}<p>${note}</p></div></div>`;
}

const ownedTag = (n: number) => `<span class="gv-own${n ? '' : ' none'}">×${n}</span>`;
const artOf = (d: VeilDef) => `<div class="gv-art t-${d.tier}">${consIcon('ghost_veil', 'gv-item-art')}<span class="gv-badge">${d.badge}</span></div>`;

/** One inventory item in its silver bulkhead frame. */
function itemCard(s: GameState, d: VeilDef, store: StoreService): string {
  const n = veilCount(s, d.tier), cd = veilCooldown(s) > 0;
  const sku = SKU_BY_ID[d.sku], left = sku ? purchasesRemaining(s, sku) : 0;
  const use = `<button class="btn sm glow" data-act="veiluse" data-v="${d.tier}" ${cd ? 'disabled' : ''}>${cd ? 'Recharging' : 'Activate'}</button>`;
  const buy = sku ? `<button class="btn sm${n ? ' ghost' : ''}" data-act="buy" data-v="${sku.sku}" ${left > 0 ? '' : 'disabled'} title="${esc(sku.name)}">${n ? '+1 · ' : ''}${priceHtml(store.displayPrice(sku))}</button>` : '';
  return `<div class="bulkhead gv-item${n ? ' owned' : ''}">${artOf(d)}<h5>${esc(d.name.replace(' Ghost Veil', ''))}<small>Ghost Veil</small></h5>${ownedTag(n)}
    ${d.pack ? `<em class="gv-pack">${esc(d.pack)}</em>` : ''}<div class="gv-acts">${n ? use : ''}${buy}</div></div>`;
}

/** The Ghost Veil inventory: status, the six tiers, and the way to the store packs. */
export function veilModal(s: GameState, store: StoreService): string {
  return `<h2 class="gv-title">${veilIcon()}Ghost Veil</h2><p class="gv-owner">${nameplateHtml(s)}</p>${veilStatus(s)}
    <h3 class="sect">Inventory</h3><div class="gv-grid">${VEIL_TIERS.map((t) => itemCard(s, VEILS[t], store)).join('')}</div>
    <p class="meta gv-foot">Raising a Ghost Veil replaces the one that is up: its timer is overwritten, not extended.</p>
    <h3 class="sect">Rules of the veil</h3>${RULES}
    <button class="btn ghost gv-more" data-act="gotostore" data-v="veils">Ghost Veil packs in the Exchange</button>`;
}

/** Raising a veil over an active one: confirm that the timer is overwritten. */
export function veilOverwriteModal(s: GameState, tier: VeilTier): string {
  const d = VEILS[tier], left = veilLeft(s);
  return `<div class="bulkhead gv-prompt"><div class="gv-emblem">${veilIcon('xl')}</div><h2>Overwrite Ghost Veil?</h2>
    <p>Your <b>${esc(veilName(s.pvp.veilKind))}</b> still has ${veilTimer(s, s.pvp.veilUntil)} left. Raising the <b>${esc(d.name)}</b> overwrites that timer with a fresh <b>${veilSpan(d.ms)}</b>: the time left is not added.</p>
    ${d.ms < left ? '<p class="gv-warn">The new veil is shorter than the time you have left.</p>' : ''}
    <div class="gv-btns"><button class="btn ghost" data-act="veil">Cancel</button><button class="btn glow" data-act="veiloverwrite" data-v="${tier}">Overwrite timer</button></div></div>`;
}

/** The warning before a veiled Commander scouts, attacks, or marches on the Citadel. */
export function veilShatterModal(): string {
  return `<div class="bulkhead gv-prompt shatter"><div class="gv-emblem crack">${veilIcon('xl')}</div><h2>Shatter Ghost Veil?</h2>
    <p>${esc(VEIL_WARNING)}</p>
    <div class="gv-btns"><button class="btn ghost" data-act="closemodal">CANCEL</button><button class="btn shatter" data-act="veilproceed">SHATTER &amp; PROCEED</button></div></div>`;
}

/** Dome inspection popup (your Home Dome): the buff, its countdown and the way into the inventory. */
export function veilHomeCard(s: GameState): string {
  return `<div class="card mt gv-card"><h3>Ghost Veil</h3>${veilStatus(s, true)}<button class="btn sm" data-act="veil">${veiled(s) ? 'Manage Ghost Veil' : 'Raise a Ghost Veil'}</button></div>`;
}
/** Dome inspection popup (someone else's dome under a veil). */
export const veilRivalRow = (s: GameState, until: number) => `<div class="gv-row">${veilIcon()}<span><b>${VEIL_BOUNCE}</b><small>No sieges, rallies or recon until it fades</small></span>${veilTimer(s, until)}</div>`;

/** A store pack in its silver bulkhead frame, with the spectral dome and a duration badge. */
function packCard(s: GameState, d: VeilDef, store: StoreService): string {
  const sku = SKU_BY_ID[d.sku]; if (!sku) return '';
  const left = purchasesRemaining(s, sku), n = veilCount(s, d.tier);
  return `<div class="bulkhead gv-pack-card${d.pack ? ' premium' : ''}">${artOf(d)}<div class="gv-pk-body"><h4>${esc(sku.name)}</h4>
      <p>${esc(sku.description)}</p>${d.pack ? `<span class="gv-inc">Includes the ${esc(d.name)}</span>` : ''}
      <span class="meta">Owned ×${n}${sku.limit && Number.isFinite(left) ? ` · ${left}/${sku.limit.count} ${esc(sku.limit.window)}` : ''}</span></div>
    <button class="btn${sku.price.kind === 'real' ? '' : ' glow'}" data-act="buy" data-v="${sku.sku}" ${left > 0 ? '' : 'disabled'}>${priceHtml(store.displayPrice(sku))}</button></div>`;
}
/** The store's Ghost Veil shelf: all six tiers. */
export function veilStore(s: GameState, store: StoreService): string {
  return `<h3 class="sect gv-sect">${veilIcon()}Ghost Veil packs</h3>
    <p class="meta">Packs go to your inventory. Raise one from the Ghost Veil panel whenever you need it.</p>
    <div class="gv-packs">${VEIL_TIERS.map((t) => packCard(s, VEILS[t], store)).join('')}</div>
    <button class="btn sm ghost mt" data-act="veil">Open Ghost Veil inventory</button>`;
}
