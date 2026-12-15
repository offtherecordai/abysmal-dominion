/** The Abyssal Exchange and its purchase pop-ups, loaded on first use (ui/lazy.ts). */
import { CREATOR_SKIN, isCreator, visibleSkins } from '../core/creator';
import { SKIN_BY_ID } from '../data/dome';
import { passPanel } from './abyssalpass';
import * as A from '../core/actions';
import { fmtCompact, fmtNum, fmtTime } from '../core/format';
import { stockShelf } from '../core/dailystock';
import { isMember } from '../core/covenant';
import { CRUCIBLE_SHOP } from '../core/ops/crucible';
import { DIVE_SHOP, diveCycle } from '../core/ops/rogueliteDive';
import { ops } from '../core/ops/state';
import { boughtToday, meritLeft } from '../core/territory';
import { QM_ITEMS } from '../data/territory';
import type { ResourceId } from '../data/resources';
import { DAY, dayIndex, type ActiveOffer, type GameState } from '../core/state';
import { SKU_BY_ID, type Grant, type Sku, type StoreCategory } from '../monetization/catalog';
import * as E from '../core/economy';
import { paidRandomAllowed } from '../monetization/compliance';
import { activeOffers } from '../monetization/offers';
import { purchasesRemaining, skuGrants, type StoreService } from '../monetization/store';
import { grantValue, valuePct } from '../monetization/valuation';
import { PRESTIGE_TIERS, nextPrestigeTier, prestigeLevel, prestigePerks } from '../monetization/prestige';
import { veilStore } from './veil';
import { skinAction } from './skinview';
import { LOOK_ITEMS, MAX_DECOS, lookOf, ownsLook, type LookItem, type LookKind } from '../core/fleetlook';
import { autoPassRow, chainLadder } from './loopsui';
import { skinArtUrl } from './skinfx';
import { CRY, PRL, PRS, SUPC, SUPE, esc, priceHtml, resIcon, sprite, uiSprite } from './html';
import { grantFace, rIcons } from './compact';
import { chips, grantLabel, legalLinks } from './common';
import type { ExTab, ShopTab, UiState } from './types';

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

// ---------------- Shop ----------------
const SHOP_TABS: [ShopTab, string][] = [['stock', 'Quartermaster'], ['exchange', 'Exchange'], ['crucible', 'Crucible Shop'], ['covenant', 'Covenant Shop'], ['depths', 'Depths Shop'], ['skins', 'Skins'], ['crystals', 'Crystal Packs']];
const EX_TABS: [ExTab, string][] = [['packs', 'Packs'], ['cards', 'Supply Cards'], ['pass', 'Abyssal Pass'], ['prestige', 'Prestige'], ['veil', 'Ghost Veil']];

type Face = { icon: string; amount: string; tier: string; name: string };
interface Card { badge?: string; hot?: boolean; face: Face; name?: string; limit?: string; sold?: boolean; btn: string; act: string; v: string; attrs?: string; off?: boolean; cls?: string; iconAct?: [string, string] }
/** One square shop card: corner badge, icon with its amount, the limit line and the price button. No description. */
function card(c: Card): string {
  return `<div class="sc${c.sold ? ' sold' : ''}${c.cls ? ` ${c.cls}` : ''}">${c.badge ? `<i class="sc-badge${c.hot ? ' hot' : ''}">${esc(c.badge)}</i>` : ''}
    <button class="sc-ico t-${c.face.tier}" data-act="${c.iconAct?.[0] ?? 'tip'}" data-v="${esc(c.iconAct?.[1] ?? c.face.name)}" aria-label="${esc(c.face.name)}">${c.face.icon}${c.face.amount ? `<b>${esc(c.face.amount)}</b>` : ''}</button>
    ${c.name ? `<small class="sc-name">${esc(c.name)}</small>` : ''}<small class="sc-lim">${c.sold ? 'Sold out' : c.limit ?? '&nbsp;'}</small>
    <button class="btn sm sc-buy" data-act="${c.act}" data-v="${esc(c.v)}" ${c.attrs ?? ''} ${c.sold || c.off ? 'disabled' : ''}>${c.btn}</button></div>`;
}
const grid = (cards: string[]) => `<div class="shop-grid">${cards.join('')}</div>`;
const honorIcon = '<span class="st-g" aria-hidden="true">✦</span>';
const tokenIcon = () => `<img class="sc-cur" src="${uiSprite('act_crucible')}" alt="" draggable="false">`;
/** The art team's Oxygen bundles: a framed reserve tank and a rack of tanks. Single canisters use their own item art. */
const O2_ART: Record<string, string> = { battery_crate: 'o2_reserve', battery_cells: 'o2_reserve', battery_reactor: 'o2_bank' };
/** A pack's picture: its store art if it has some, else its most valuable item. */
function packFace(sku: { sku: string; category: StoreCategory; name: string }, grants: Grant[]): Face {
  const art = sku.category === 'storm' ? sprite(`storm/${sku.sku}.webp`) : O2_ART[sku.sku] ? uiSprite(`prem_${O2_ART[sku.sku]}`) : premArt(grants) ? uiSprite(`prem_${premArt(grants)}`) : null;
  const top = [...grants].sort((x, y) => grantValue(y) - grantValue(x));
  const f = grantFace(top);
  return art ? { icon: `<img class="sc-art" src="${art}" alt="" draggable="false">`, amount: grants.length === 1 ? f.amount : '', tier: 'epic', name: f.name } : { ...f, amount: grants.length === 1 ? f.amount : `+${grants.length - 1}` };
}
const shortBadge = (b: string | undefined, vp: number) => { const m = b && /(\d+)% VALUE/.exec(b); return m ? `${m[1]}%` : b ?? (vp >= 300 ? `${vp}%` : undefined); };
const WINDOW: Record<string, string> = { daily: '/day', weekly: '/week', season: '/season', lifetime: '' };

function stockTab(s: GameState): string {
  const sh = stockShelf(s);
  return grid(sh.lots.map((l) => {
    const pay = l.pay === 'crystals' ? `${CRY}${fmtNum(l.price)}` : `${resIcon(l.pay as ResourceId)}${fmtCompact(l.price)}`;
    const short = (l.pay === 'crystals' ? s.crystals : s.resources[l.pay as ResourceId]) < l.price;
    return card({ badge: l.off ? `-${l.off}%` : l.hot ? 'HOT' : undefined, hot: !l.off, face: grantFace(l.grants), limit: 'Limit: 1', sold: l.sold, btn: pay, act: 'stockbuy', v: String(l.slot), off: short });
  }));
}

function exchangeTab(s: GameState, ui: UiState, store: StoreService): string {
  const ex = ui.exTab ?? 'packs';
  const lvl = prestigeLevel(s.prestigePoints), perks = prestigePerks(s), nxt = nextPrestigeTier(s.prestigePoints);
  const all = store.listOffers(s);
  const skuCardOf = (sku: Sku) => {
    const rem = purchasesRemaining(s, sku), grants = skuGrants(s, sku);
    const vp = sku.price.kind === 'real' ? valuePct(grants, sku.price.usd) : 0;
    return card({ badge: shortBadge(sku.badge, vp), hot: true, face: packFace(sku, grants), name: sku.name, limit: sku.limit ? `Limit: ${rem}${WINDOW[sku.limit.window] ?? ''}` : undefined, sold: !!sku.limit && rem <= 0,
      btn: sku.price.kind === 'free' ? 'CLAIM' : priceHtml(store.displayPrice(sku)), act: 'buy', v: sku.sku });
  };
  let body = '';
  if (ex === 'packs') {
    // Four deal tabs: Daily Deals (the Free Daily Gift first, then offers, featured, storm and hero packs), March
    // Packs, Oxygen & Accelerators, and the Covenant Shop (its own shop tab).
    const deal = ui.dealTab ?? 'daily';
    const order: StoreCategory[] = deal === 'march' ? ['builder'] : deal === 'o2' ? ['batteries', 'accelerators'] : ['featured', 'offers', 'storm', 'heroes'];
    const offers = deal !== 'daily' ? [] : activeOffers(s).map((o) => card({ badge: `${o.valuePct}%`, hot: true, face: packFace({ sku: o.id, category: 'offers', name: o.title }, o.grants), name: o.title,
      limit: `⏳ <b data-until="${o.expiresAt}">${fmtTime((o.expiresAt - s.now) / 1000)}</b>`, btn: esc(store.offerPrice(o.usd)), act: 'buyoffer', v: o.id }));
    const gift = SKU_BY_ID.daily_free_gift, giftLeft = gift ? purchasesRemaining(s, gift) : 0;
    const giftRow = deal === 'daily' && gift ? `<div class="dd-gift${giftLeft ? ' ready' : ''}"><img src="${uiSprite(giftLeft ? 'chest_50' : 'chest_50_open')}" alt="" draggable="false"><div class="grow"><b>Free Daily Gift</b>${rIcons(gift.grants, 3)}</div>
      <button class="btn ${giftLeft ? 'glow' : 'ghost'}" data-act="buy" data-v="${gift.sku}" ${giftLeft ? '' : 'disabled'}>${giftLeft ? 'CLAIM' : '✓ Tomorrow'}</button></div>` : '';
    const skus = all.filter((x) => order.includes(x.category) && x.sku !== 'daily_free_gift').sort((x, y) => order.indexOf(x.category) - order.indexOf(y.category)).map(skuCardOf);
    const chip = (k: string, label: string, n = 0, act = 'dealtab') => `<button class="${deal === k && act === 'dealtab' ? 'on' : ''}" data-act="${act}" data-v="${k}">${label}${n ? '<i class="pip"></i>' : ''}</button>`;
    const chips = `<nav class="dd-tabs">${chip('daily', 'Daily Deals', giftLeft)}${chip('march', 'March Packs')}${chip('o2', 'Oxygen &amp; Accelerators')}${chip('covenant', 'Covenant Shop', 0, 'shoptab')}</nav>`;
    body = `${chips}${giftRow}${deal === 'daily' ? chainLadder(s, store) : ''}${grid([...offers, ...skus])}`;
  } else if (ex === 'cards') {
    const live = (['basic', 'elite'] as const).map((t) => A.cardActive(s, t) ? `<div class="crow sc-row"><span class="sc-rowico">${t === 'elite' ? SUPE : SUPC}</span><b class="cr-t">${t === 'elite' ? 'Elite ' : ''}Supply Card · ${Math.ceil((s.monthlyCards[t].until - s.now) / 86400000)}d</b><span class="cr-n">${CRY}${fmtNum(A.cardCollected(s, t))}</span>
      ${A.canClaimCard(s, t) ? `<button class="btn sm glow cr-btn" data-act="claimcard" data-v="${t}">CLAIM</button>` : '<span class="cr-done" aria-label="Claimed today">✓</span>'}</div>` : '').join('');
    body = `${live || autoPassRow(s) ? `<div class="crows">${live}${autoPassRow(s)}</div>` : ''}${grid(all.filter((x) => x.category === 'monthly').map(skuCardOf))}`;
  } else if (ex === 'pass') {
    body = passPanel(s);
  } else if (ex === 'prestige') {
    const perk = [perks.buildSpeedPct ? `Build +${perks.buildSpeedPct}%` : '', perks.researchSpeedPct ? `Research +${perks.researchSpeedPct}%` : '', perks.trainSpeedPct ? `Training +${perks.trainSpeedPct}%` : '', perks.productionPct ? `Production +${perks.productionPct}%` : '', perks.troopAttackPct ? `ATK +${perks.troopAttackPct}%` : '', perks.freeFinishMinutes ? `Free finish ≤${perks.freeFinishMinutes}m` : '', perks.extraMarches ? `+${perks.extraMarches} fleet slot${perks.extraMarches > 1 ? 's' : ''}` : '', perks.staminaCapBonus ? `+${perks.staminaCapBonus} O₂ cap` : '', perks.autoGatherPerHour ? `Auto-dredge ${fmtNum(perks.autoGatherPerHour)}/h` : '', perks.autoClaimIdle ? 'Auto-collect' : ''].filter(Boolean);
    body = `<div class="crow sc-row"><span class="sc-rowico">${PRS}</span><b class="cr-t">Prestige ${lvl}${lvl < 12 ? ` → ${lvl + 1}` : ' · MAX'}</b><div class="bar grow"><div style="width:${nxt ? Math.min(100, ((s.prestigePoints - PRESTIGE_TIERS[lvl].pointsRequired) / (nxt.pointsRequired - PRESTIGE_TIERS[lvl].pointsRequired)) * 100) : 100}%"></div></div><span class="cr-n">${fmtNum(s.prestigePoints)}${nxt ? `/${fmtNum(nxt.pointsRequired)}` : ''}</span></div>
      ${perk.length ? `<div class="chips sc-perks">${perk.map((x) => `<span>${x}</span>`).join('')}</div>` : ''}
      ${grid(all.filter((x) => x.category === 'prestige').map(skuCardOf))}
      <details class="sc-tiers"><summary>All 12 tiers</summary><table class="board">${PRESTIGE_TIERS.slice(1).map((t) => `<tr class="${t.level === lvl ? 'you' : ''}"><td>P${t.level}</td><td>${fmtNum(t.pointsRequired)}</td><td>+${t.buildSpeedPct}% build</td><td>+${t.extraMarches} fleet</td><td>${t.autoGatherPerHour ? fmtNum(t.autoGatherPerHour) + '/h' : '—'}</td></tr>`).join('')}</table></details>`;
  } else body = veilStore(s, store);
  return `<nav class="rk-pills shop-pills">${EX_TABS.map(([k, n]) => `<button data-act="extab" data-v="${k}" class="${ex === k ? 'on' : ''}">${n}</button>`).join('')}</nav>${body}
    ${legalLinks(`${store.providerId === 'mock' ? 'Demo store: no real charges. ' : ''}Purchases are final once delivered, except where the law or your app store gives you a refund right. Crystals and items have no cash value.${paidRandomAllowed(s.compliance) ? '' : ' Randomized items are hidden in your region.'}`)}`;
}

function crucibleTab(s: GameState): string {
  const o = ops(s).crucible, week = Math.floor((s.now + 3 * DAY) / (7 * DAY)), bought = o.shop.week === week ? o.shop.bought : {};
  return grid(CRUCIBLE_SHOP.map((it) => { const n = bought[it.id] ?? 0;
    return card({ face: grantFace(it.grants), limit: `Limit: ${it.limit - n}`, sold: n >= it.limit, btn: `${tokenIcon()}${fmtNum(it.cost)}`, act: 'ocrucibleshop', v: it.id, off: o.tokens < it.cost }); }));
}
function covenantTab(s: GameState): string {
  if (!isMember(s)) return `<div class="shop-empty"><b>Covenant members only</b><button class="btn glow" data-act="tab" data-v="covenant">JOIN A COVENANT</button></div>`;
  const merit = meritLeft(s);
  return grid(QM_ITEMS.map((it) => { const n = boughtToday(s, it.id);
    return card({ face: grantFace([it.grant]), limit: `Limit: ${it.perDay - n}`, sold: n >= it.perDay, btn: `${honorIcon}${fmtNum(it.honor)}`, act: 'qmbuy', v: it.id, off: merit < it.honor }); }));
}
function depthsTab(s: GameState): string {
  const d = ops(s).dive, bought = d.shop.cycle === diveCycle(s.now) ? d.shop.bought : {};
  return grid(DIVE_SHOP.map((it) => { const n = bought[it.id] ?? 0;
    return card({ face: grantFace(it.grants), limit: `Limit: ${it.limit - n}`, sold: n >= it.limit, btn: `${PRL}${fmtNum(it.cost)}`, act: 'odiveshop', v: it.id, off: d.pearls < it.cost }); }));
}
/** Dome skins: the art team's painting of each dome; tap it for the animated preview, the button equips, unlocks or buys. */
function skinsTab(s: GameState, store: StoreService): string {
  return creatorShelf(s) + grid(visibleSkins(s).filter((sk) => sk.source !== 'creator').map((sk) => {
    const a = skinAction(s, store, sk), owned = a.state === 'equipped' || a.state === 'owned';
    const pal = { ...E.domeTier(s).palette, ...(sk.palette ?? {}) };
    const icon = sk.art ? `<img class="sc-art sk-thumb" src="${skinArtUrl(sk, true)}" alt="" draggable="false" loading="lazy">` : `<span class="swatch" style="--f:${pal.frame};--fh:${pal.frameHi};--g:${pal.glass};--l:${pal.light}"><span></span></span>`;
    const face: Face = { icon, amount: '', tier: owned ? 'epic' : 'common', name: sk.name };
    return card({ cls: 'sk-card', badge: a.state === 'equipped' ? 'ON' : undefined, face, name: sk.name, btn: a.label, act: a.act, v: a.v, off: a.off, iconAct: ['skinview', sk.id] });
  })) + fleetLookShelves(s);
}
/**
 * The Creator Exclusive shelf: seen by the creator's own account only (never by anyone else, never with a price). One
 * card with the castle, a crown, its rarity, 1 of 1, permanent ownership, Equip / Unequip and the full preview.
 */
function creatorShelf(s: GameState): string {
  if (!isCreator(s)) return '';
  const on = s.skins.equipped === CREATOR_SKIN, sk = SKIN_BY_ID[CREATOR_SKIN];
  return `<h3 class="shop-h cr-h">♛ Creator Exclusive</h3>
    <div class="cr-card${on ? ' on' : ''}"><button class="cr-art" data-act="skinview" data-v="${CREATOR_SKIN}" aria-label="Full preview"><img src="${skinArtUrl(sk, true)}" alt="" draggable="false"></button>
      <div class="cr-info"><b class="cr-name">The Creator's Citadel</b><span class="cr-rar">Creator Exclusive · 1 of 1</span><span class="cr-own">♛ Permanently yours · cannot be traded or gifted</span>
        <div class="cr-acts"><button class="btn sm glow" data-act="equipskin" data-v="${on ? 'default' : CREATOR_SKIN}">${on ? 'Unequip' : 'Equip'}</button><button class="btn sm ghost" data-act="skinview" data-v="${CREATOR_SKIN}">Preview</button></div></div></div>`;
}
/** Fleet skins, wakes and Home Dome decorations (core/fleetlook.ts): Crystals, looks only. Tap the picture for its line. */
function fleetLookShelves(s: GameState): string {
  const l = lookOf(s);
  const art = (it: LookItem) => (it.kind === 'skin' ? sprite(`fleet/${it.id}_thumb.webp`) : it.kind === 'trail' ? sprite(`trails/${it.id}.webp`) : sprite(`decos/${it.id}.webp`));
  const shelf = (kind: LookKind, title: string, note: string) => `<h3 class="shop-h">${title}</h3><p class="meta">${note}</p>${grid(LOOK_ITEMS.filter((it) => it.kind === kind).map((it) => {
    const owned = ownsLook(s, it.id), on = it.kind === 'skin' ? l.skin === it.id : it.kind === 'trail' ? l.trail === it.id : l.decos.includes(it.id);
    const icon = `<img class="sc-art lk-${it.kind}" src="${art(it)}" alt="" draggable="false" loading="lazy">`;
    return card({ cls: `lk-card lk-${it.kind}`, badge: on ? 'ON' : undefined, face: { icon, amount: '', tier: owned ? 'epic' : 'common', name: `${it.name}: ${it.text}` }, name: it.name,
      btn: owned ? (on ? 'Take off' : 'Equip') : `${CRY} ${fmtNum(it.cost)}`, act: owned ? 'lookuse' : 'lookbuy', v: it.id, off: !owned && s.crystals < it.cost });
  }))}`;
  return shelf('skin', 'Fleet skins', 'Repaints all four submarine classes in battle and on the Fleet screen.')
    + shelf('trail', 'Fleet wakes', 'The trail your submarines leave as they sail the Trench Map.')
    + shelf('deco', 'Dome decorations', `Set round your Home Dome on the Trench Map, up to ${MAX_DECOS} at once.`);
}
function crystalsTab(s: GameState, store: StoreService): string {
  const packs = store.listOffers(s).filter((x) => x.category === 'crystals');
  return `<div class="shop-packs">${packs.map((sku, i) => { const g = skuGrants(s, sku), n = g.reduce((a, x) => a + (x.type === 'crystals' ? x.amount : 0), 0);
    return `<div class="sp t${Math.min(i, 3)}">${sku.badge ? `<i class="sc-badge hot">${esc(sku.badge)}</i>` : ''}<span class="sp-ico" data-act="tip" data-v="${esc(sku.name)}"><img src="${uiSprite('cur_crystal')}" alt="" draggable="false"><b>${fmtNum(n)}</b></span>${rIcons(g.filter((x) => x.type !== 'crystals'), 3)}
      <button class="btn sc-buy" data-act="buy" data-v="${sku.sku}">${priceHtml(store.displayPrice(sku))}</button></div>`; }).join('')}</div>
    ${legalLinks(`${store.providerId === 'mock' ? 'Demo store: no real charges. ' : ''}Purchases are final once delivered, except where the law or your app store gives you a refund right. Crystals and items have no cash value.`)}`;
}

export function storeView(s: GameState, ui: UiState, store: StoreService): string {
  const tab = ui.shopTab ?? 'stock', sh = stockShelf(s);
  const title = SHOP_TABS.find(([k]) => k === tab)![1];
  const body = tab === 'stock' ? stockTab(s) : tab === 'exchange' ? exchangeTab(s, ui, store) : tab === 'crucible' ? crucibleTab(s) : tab === 'covenant' ? covenantTab(s) : tab === 'depths' ? depthsTab(s) : tab === 'skins' ? skinsTab(s, store) : crystalsTab(s, store);
  const cur = (icon: string, n: number, tip: string) => `<button class="shop-c" data-act="tip" data-v="${esc(tip)}">${icon}<b>${fmtCompact(n)}</b></button>`;
  const counters = [cur(CRY, s.crystals, `${fmtNum(s.crystals)} Crystals`),
    tab === 'crucible' ? cur(tokenIcon(), ops(s).crucible.tokens, `${fmtNum(ops(s).crucible.tokens)} Crucible Tokens`) : '',
    tab === 'covenant' ? cur(honorIcon, meritLeft(s), `${fmtNum(meritLeft(s))} Honor to spend`) : '',
    tab === 'depths' ? cur(PRL, ops(s).dive.pearls, `${fmtNum(ops(s).dive.pearls)} Abyssal Pearls`) : ''].join('');
  const nextDay = (dayIndex(s.now) + 1) * DAY;
  const refresh = tab === 'stock' ? `<button class="btn sm ${sh.freeRefresh ? 'glow' : 'ghost'} shop-refresh" data-act="stockrefresh" ${sh.canRefresh && s.crystals >= sh.refreshCost ? '' : 'disabled'}>${sh.freeRefresh ? 'FREE REFRESH' : `↻ ${CRY}${sh.refreshCost}`}</button>` : '';
  return `<div class="pane cpane shop"><header class="shop-head" style="--art:url('${uiSprite('shop_yard')}')"><img class="shop-keeper" src="${sprite('heroes/tobin.webp')}" alt="" draggable="false">
      <div class="shop-id"><h2>${esc(title)}</h2>${tab === 'stock' ? `<small>Restocks in <b data-until="${nextDay}">${fmtTime((nextDay - s.now) / 1000)}</b></small>` : ''}</div>
      <div class="shop-cur">${counters}</div>${refresh}</header>
    <div class="pane-body cp-body shop-body" data-keep="pane">${body}</div>
    <nav class="shop-tabs" data-keep="shoptabs" aria-label="Shops">${SHOP_TABS.map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-act="shoptab" data-v="${k}">${n}</button>`).join('')}</nav></div>`;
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
