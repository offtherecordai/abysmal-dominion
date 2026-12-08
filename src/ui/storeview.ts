/** The Abyssal Exchange and its purchase pop-ups, loaded on first use (ui/lazy.ts). */
import { DOME_SKINS } from '../data/dome';
import * as A from '../core/actions';
import { fmtNum, fmtTime } from '../core/format';
import { type ActiveOffer, type GameState } from '../core/state';
import { SKU_BY_ID, type Grant, type Sku, type StoreCategory } from '../monetization/catalog';
import * as E from '../core/economy';
import { paidRandomAllowed } from '../monetization/compliance';
import { activeOffers } from '../monetization/offers';
import { PASS_LEVELS, PASS_TRACK, XP_PER_LEVEL, passLevel } from '../monetization/seasonPass';
import { purchasesRemaining, skuGrants, type StoreService } from '../monetization/store';
import { valuePct } from '../monetization/valuation';
import { PRESTIGE_TIERS, nextPrestigeTier, prestigeLevel, prestigePerks } from '../monetization/prestige';
import { veilStore } from './veil';
import { CRY, esc, priceHtml, sprite, uiSprite } from './html';
import { chips, grantLabel, legalLinks, pane } from './common';
import type { UiState } from './types';

// ---------------- Store ----------------
/** Batch 9 store art for a pack, chosen by what it holds (passes, cards and drones first). */
function premArt(grants: Grant[]): string | null {
  const has = (t: Grant['type']) => grants.find((g) => g.type === t);
  if (has('seasonPass')) return 'relic_pass';
  if (has('depthPass')) return 'deep_sea_pass';
  const card = has('monthlyCard'); if (card && card.type === 'monthlyCard') return card.tier === 'elite' ? 'supply_card_elite' : 'supply_card';
  if (has('builderDrone')) return 'builder_drone';
  if (has('gearChest')) return 'gear_chest';
  if (has('prestigePoints') && grants.every((g) => g.type === 'prestigePoints' || g.type === 'crystals')) return 'prestige';
  return null;
}
const premImg = (grants: Grant[]) => { const k = premArt(grants); return k ? `<img class="offer-art prem" src="${uiSprite(`prem_${k}`)}" alt="" draggable="false">` : ''; };
export function offerCard(s: GameState, o: ActiveOffer, store: StoreService) {
  void store;
  return `<div class="offer hot"><span class="tag badge">${o.valuePct}% VALUE!</span>${premImg(o.grants)}<h4>${esc(o.title)}</h4><p>${esc(o.subtitle)}</p>${chips(o.grants)}
    <div class="meta">Expires in <b data-until="${o.expiresAt}">${fmtTime((o.expiresAt - s.now) / 1000)}</b></div>
    <button class="btn" data-act="buyoffer" data-v="${o.id}">${esc(store.offerPrice(o.usd))}</button></div>`;
}

function skuCard(s: GameState, sku: Sku, store: StoreService) {
  const rem = purchasesRemaining(s, sku);
  const grants = skuGrants(s, sku);
  const vp = sku.price.kind === 'real' ? valuePct(grants, sku.price.usd) : 0;
  return `<div class="offer">${sku.badge || vp >= 300 ? `<span class="tag badge">${esc(sku.badge ?? `${vp}% VALUE`)}</span>` : ''}${sku.category === 'storm' ? `<img class="offer-art" src="${sprite(`storm/${sku.sku}.webp`)}" alt="" draggable="false">` : premImg(grants)}<h4>${esc(sku.name)}</h4><p>${esc(sku.description)}</p>${chips(grants)}
    ${sku.random && s.compliance.showOdds ? '<button class="linkbtn" data-act="odds">View odds</button>' : ''}
    ${sku.limit ? `<div class="meta">${rem ? `${rem} of ${sku.limit.count} left` : 'Sold out'} ${({ daily: 'today', weekly: 'this week', season: 'this season', lifetime: '· one-time purchase' } as Record<string, string>)[sku.limit.window] ?? ''}</div>` : ''}
    <button class="btn ${sku.price.kind !== 'real' ? 'glow' : ''}" data-act="buy" data-v="${sku.sku}" ${rem > 0 ? '' : 'disabled'}>${priceHtml(store.displayPrice(sku))}</button></div>`;
}

export function storeView(s: GameState, ui: UiState, store: StoreService): string {
  const lvl = prestigeLevel(s.prestigePoints), perks = prestigePerks(s), nxt = nextPrestigeTier(s.prestigePoints);
  const cats: { id: StoreCategory | 'all'; n: string }[] = [
    { id: 'featured', n: 'Featured' }, { id: 'offers', n: 'Limited' }, { id: 'storm', n: 'Surge Supply' }, { id: 'prestige', n: 'Prestige' }, { id: 'builder', n: 'Builder' }, { id: 'monthly', n: 'Supply Cards' },
    { id: 'pass', n: 'Relic Pass' }, { id: 'skins', n: 'Dome Skins' }, { id: 'veils', n: 'Ghost Veil' }, { id: 'heroes', n: 'Heroes' }, { id: 'accelerators', n: 'Hydro-Accelerators' }, { id: 'batteries', n: 'Batteries' }, { id: 'crystals', n: 'Crystals' }, { id: 'all', n: 'All' },
  ];
  const show = (c: StoreCategory) => ui.storeCat === 'all' || ui.storeCat === c;
  const offers = activeOffers(s);
  const skus = store.listOffers(s).filter((x) => show(x.category) && x.category !== 'skins' && x.category !== 'veils');
  const pl = passLevel(s.seasonPass.xp);
  const prestigeCard = `<div class="card"><h3>Prestige ${lvl}${lvl < 12 ? ` → ${lvl + 1}` : ' · MAX'}</h3>
    <div class="row-flex"><div class="bar grow"><div style="width:${nxt ? Math.min(100, ((s.prestigePoints - PRESTIGE_TIERS[lvl].pointsRequired) / (nxt.pointsRequired - PRESTIGE_TIERS[lvl].pointsRequired)) * 100) : 100}%"></div></div><span class="meta">${fmtNum(s.prestigePoints)}${nxt ? `/${fmtNum(nxt.pointsRequired)}` : ''}</span></div>
    <div class="meta mt">${[perks.buildSpeedPct ? `Build +${perks.buildSpeedPct}%` : '', perks.researchSpeedPct ? `Research +${perks.researchSpeedPct}%` : '', perks.trainSpeedPct ? `Training +${perks.trainSpeedPct}%` : '', perks.productionPct ? `Production +${perks.productionPct}%` : '', perks.troopAttackPct ? `ATK +${perks.troopAttackPct}%` : '', perks.freeFinishMinutes ? `Free finish ≤${perks.freeFinishMinutes}m` : '', perks.extraMarches ? `+${perks.extraMarches} fleet slot${perks.extraMarches > 1 ? 's' : ''}` : '', perks.staminaCapBonus ? `+${perks.staminaCapBonus} Searchlight Charge cap` : '', perks.autoGatherPerHour ? `Auto-dredge ${fmtNum(perks.autoGatherPerHour)}/h` : '', perks.autoClaimIdle ? 'Auto-collect' : ''].filter(Boolean).join(' · ') || 'No perks yet: real-money purchases earn Prestige points.'}</div>
    ${nxt ? `<div class="meta">Next: ${nxt.autoGatherPerHour && !perks.autoGatherPerHour ? '<b>Auto-dredge drones</b> · ' : ''}${nxt.extraMarches > perks.extraMarches ? '<b>+1 march queue</b> · ' : ''}build +${nxt.buildSpeedPct}%, free finish ≤${nxt.freeFinishMinutes}m</div>` : ''}
    <details class="mt"><summary class="meta">All 12 Prestige tiers</summary><table class="board">${PRESTIGE_TIERS.slice(1).map((t) => `<tr class="${t.level === lvl ? 'you' : ''}"><td>Prestige ${t.level}</td><td>${fmtNum(t.pointsRequired)} pts</td><td>+${t.buildSpeedPct}% build</td><td>+${t.extraMarches} march</td><td>${t.autoGatherPerHour ? fmtNum(t.autoGatherPerHour) + '/h' : '—'}</td></tr>`).join('')}</table></details></div>`;
  const cards = (['basic', 'elite'] as const).map((t) => A.cardActive(s, t) ? `<div class="card"><h3>${t === 'elite' ? 'Elite ' : ''}Supply Card</h3><div class="meta">${Math.ceil((s.monthlyCards[t].until - s.now) / 86400000)} days left</div><div class="card-sofar">${CRY}<b>${fmtNum(A.cardCollected(s, t))}</b> Crystals collected so far</div>${s.monthlyCards[t].until - s.now < 3 * 86400000 ? `<button class="btn sm ghost mt" data-act="buy" data-v="card_${t}">Renew for 30 more days</button>` : ''}${A.canClaimCard(s, t) ? `<button class="btn sm glow mt" data-act="claimcard" data-v="${t}">Claim today</button>` : '<div class="meta">Claimed today</div>'}</div>` : '').join('');
  const pass = show('pass') ? `<div class="card mt"><h3>Season Relic Pass · S${s.seasonPass.season} ${s.seasonPass.premium ? '<span class="tag badge">PREMIUM</span>' : ''}</h3>
    <div class="row-flex"><b>Lv ${pl}/${PASS_LEVELS}</b><div class="bar grow"><div style="width:${pl >= PASS_LEVELS ? 100 : s.seasonPass.xp % XP_PER_LEVEL}%"></div></div><span class="meta">ends in ${fmtTime((s.seasonPass.startedAt + 30 * 86400000 - s.now) / 1000)}</span></div>
    ${(() => { const n = s.seasonPass.premium ? 0 : PASS_TRACK.filter((p) => pl >= p.level && !s.seasonPass.claimedPremium.includes(p.level)).length;
      return n ? `<p class="pass-wait">You have already earned <b>${n} Premium reward${n === 1 ? '' : 's'}</b>. Unlock the pass and claim them all at once.</p>` : ''; })()}
    <div class="pass-track mt">${PASS_TRACK.map((p) => { const r = pl >= p.level, cf = s.seasonPass.claimedFree.includes(p.level), cp = s.seasonPass.claimedPremium.includes(p.level); const skin = p.premium.some((g) => g.type === 'skin');
      return `<div class="pass-lv ${r ? 'reached' : ''} ${skin ? 'skin' : ''}"><b>Lv ${p.level}</b><span>${p.free.map(grantLabel).join(', ')}</span><button class="btn sm ghost" data-act="passclaim" data-v="${p.level}" data-track="free" ${r && !cf ? '' : 'disabled'}>${cf ? '✓' : 'Free'}</button>
        <span class="prem">${p.premium.map(grantLabel).join(', ')}</span><button class="btn sm" data-act="passclaim" data-v="${p.level}" data-track="premium" ${r && !cp && s.seasonPass.premium ? '' : 'disabled'}>${cp ? '✓' : s.seasonPass.premium ? 'Claim' : 'Locked'}</button></div>`; }).join('')}</div></div>` : '';
  const skins = show('skins') ? `<h3 class="sect">Dome Skins · visible in base & on the world map</h3><div class="grid">${DOME_SKINS.filter((sk) => sk.source !== 'exclusive' || s.skins.owned.includes(sk.id)).map((sk) => {
    const owned = s.skins.owned.includes(sk.id), eq = s.skins.equipped === sk.id;
    const pal = { ...E.domeTier(s).palette, ...(sk.palette ?? {}) };
    const sw = `<div class="swatch" style="--f:${pal.frame};--fh:${pal.frameHi};--g:${pal.glass};--l:${pal.light}"><span></span></div>`;
    const cta = owned ? `<button class="btn sm ${eq ? 'ghost' : 'glow'}" data-act="equipskin" data-v="${sk.id}" ${eq ? 'disabled' : ''}>${eq ? 'Equipped' : 'Equip'}</button>`
      : sk.source === 'pass' ? '<span class="meta">Season Relic Pass reward</span>' : sk.source === 'crystals' && sk.crystals ? `<button class="btn sm" data-act="skinunlock" data-v="${sk.id}" ${s.crystals < sk.crystals ? 'disabled' : ''}>${CRY}${fmtNum(sk.crystals)}</button>` : sk.sku ? `<button class="btn sm" data-act="buy" data-v="${sk.sku}">${store.displayPrice(store.listOffers(s).find((x) => x.sku === sk.sku) ?? ({ price: { kind: 'free' } } as Sku))}</button>` : '';
    return `<div class="tile-card skin">${sw}<h4>${esc(sk.name)}</h4><div class="meta">${esc(sk.description)}</div>${sk.bonus ? `<div class="meta">${esc(sk.bonus)}</div>` : ''}${cta}</div>`;
  }).join('')}</div>` : '';
  return pane(ui, `Abyssal Exchange`, `${store.providerId === 'mock' ? 'Demo store: no real charges.' : 'Supplies for your dominion.'}${paidRandomAllowed(s.compliance) ? '' : ' Randomized items are hidden in your region.'}`, `
    <div class="store-cats" data-keep="storecats">${cats.map((c) => `<button data-act="storecat" data-v="${c.id}" class="${ui.storeCat === c.id ? 'active' : ''}">${c.n}</button>`).join('')}</div>
    ${show('offers') && offers.length ? `<h3 class="sect">⏳ Limited-time offers</h3><div class="grid">${offers.map((o) => offerCard(s, o, store)).join('')}</div>` : ''}
    ${show('prestige') || show('monthly') ? `<div class="two-col">${show('prestige') ? prestigeCard : ''}<div>${show('monthly') ? cards : ''}</div></div>` : ''}
    ${show('veils') ? veilStore(s, store) : ''}
    <div class="grid mt">${skus.map((x) => skuCard(s, x, store)).join('') || ''}</div>
    ${pass}${skins}
    ${legalLinks('Purchases are final once delivered, except where the law or your app store gives you a refund right. Crystals and items have no cash value.')}`);
}

/** Body of the limited-offer pop-up; empty if the offer has gone. */
export function offerModal(s: GameState, id: string, store: StoreService): string {
  const o = s.offers.find((x) => x.id === id);
  if (!o) return '';
  // A store pack's words come from the catalog as it is now, not the copy saved when the offer was made.
  const sku = o.id.startsWith('sku:') ? SKU_BY_ID[o.id.slice(4)] : undefined;
  return `<div class="popup"><div class="burst">${o.valuePct}%<small>VALUE!</small></div><h2>${esc(sku?.name ?? o.title)}</h2><p class="sub">${esc(sku?.description ?? o.subtitle)}</p>${chips(o.grants)}
      <div class="meta mt">Offer ends in <b data-until="${o.expiresAt}">${fmtTime((o.expiresAt - s.now) / 1000)}</b></div>
      <button class="btn big mt" data-act="buyoffer" data-v="${o.id}">Buy ${esc(store.offerPrice(o.usd))}</button><button class="linkbtn mt" data-act="closemodal">Maybe later</button></div>`;
}

/** Body of the purchase confirmation; empty if the item no longer exists. */
export function confirmBuyModal(s: GameState, ref: string, offer: boolean, store: StoreService): string {
  const o = offer ? s.offers.find((x) => x.id === ref) : undefined;
  const sku = o ? undefined : SKU_BY_ID[ref.startsWith('sku:') ? ref.slice(4) : ref];
  if (!o && !sku) return '';
  const name = o ? o.title : sku!.name, grants = o ? o.grants : sku!.grants;
  const price = o ? esc(store.offerPrice(o.usd)) : priceHtml(store.displayPrice(sku!));
  const note = o ? o.subtitle : sku!.description;
  return `<div class="confirm-buy"><small class="cb-eyebrow">Confirm purchase</small><h2>${esc(name)}</h2>${note ? `<p class="sub">${esc(note)}</p>` : ''}
    <h4>You receive</h4><ul class="cb-items">${grants.map((g) => `<li>${grantLabel(g)}</li>`).join('')}</ul>
    <div class="cb-price"><span>Price</span><b>${price}</b></div>
    <div class="cb-acts"><button class="btn ghost" data-act="closemodal">Cancel</button><button class="btn big glow" data-act="confirmbuy" data-v="${esc(ref)}">Confirm Purchase</button></div></div>`;
}
