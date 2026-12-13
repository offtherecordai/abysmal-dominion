/** Small pieces every screen shares: reward chips, badges, the pane frame, queue bars and the legal links. */
import { BADGE_BY_ID } from '../data/cosmetics';
import { MATERIALS, materialName } from '../data/materials';
import { SKIN_BY_ID } from '../data/dome';
import { BEACON_NAME, GEAR_DEFS, GEAR_TIERS, gearTier, HERO_BY_ID, RARITY_NAME } from '../data/heroes';
import { heroTagName } from '../core/heroes';
import { RESOURCE_IDS } from '../data/resources';
import * as A from '../core/actions';
import { fmtNum, fmtTime } from '../core/format';
import * as P from '../core/progress';
import { inCovenant } from '../core/covenant';
import { MARCH_PACK_MAX, type GameState, type QueueItem } from '../core/state';
import { type Grant } from '../monetization/catalog';
import * as G from '../core/veil';
import { BCD, BCN, BPR, GCH, PRS, DRN, RLP, DSP, SUPC, SUPE, FUEL, SRM, TPR, TPX, resAmt, BTG, CBM, CELL, CRY, GVL, HYD, PACK, PFL, PRL, SKM, SLC, esc, haTime, itemIcon, matIcon } from './html';
import type { ExTab, ShopTab, Tab, UiState } from './types';

/** A sub with a plus: a permanent extra march queue. */
export const MQ_ICON = '<svg class="ic-mq" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 14c2-3 6-4 10-4h3l3-2v8l-3-2h-3c-4 0-8-1-10-4z"/><path d="M18 3v5M15.5 5.5h5"/></svg>';
/** Roulette Chip and Auto-Dredge Pass icons (inline, so they work wherever a grant label goes). */
export const CHIP_ICON = '<svg class="ri" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="#7c3aed" stroke="#e9d5ff" stroke-width="1.6"/><circle cx="12" cy="12" r="5.6" fill="#0b1830" stroke="#fde68a" stroke-width="1.4"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" stroke="#fde68a" stroke-width="2"/><path d="M12 8.6l1 2.2 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z" fill="#fde68a"/></svg>';
export const AUTO_ICON = '<svg class="ri" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 15h18l-2.5 4h-13z" fill="#0ea5e9" stroke="#bae6fd" stroke-width="1.2"/><path d="M8 15V9h6l2 3v3" fill="#1e3a5f" stroke="#7dd3fc" stroke-width="1.2"/><circle cx="17.5" cy="6" r="3.4" fill="none" stroke="#fde68a" stroke-width="1.6"/><path d="M17.5 4.2V6l1.3 1" stroke="#fde68a" stroke-width="1.4" fill="none"/></svg>';
export const grantLabel = (g: Grant): string => {
  switch (g.type) {
    case 'crystals': return `${CRY}${fmtNum(g.amount)} Crystals`;
    case 'batteryPacks': return `${PACK}${g.amount} Large Oxygen Canister${g.amount > 1 ? 's' : ''}`;
    case 'batteryCells': return `${CELL}${g.amount} Small Oxygen Canister${g.amount > 1 ? 's' : ''}`;
    case 'resources': return RESOURCE_IDS.filter((r) => g.bag[r]).map((r) => resAmt(r, g.bag[r]!)).join(' · ');
    case 'acceleratorMinutes': return `${HYD}${haTime(g.amount)} Hydro-Accelerators`;
    case 'silverKeys': return `${BCN}${g.amount} ${BEACON_NAME.silver}${g.amount > 1 ? 's' : ''}`;
    case 'goldKeys': return `${BCD}${g.amount} ${BEACON_NAME.gold}${g.amount > 1 ? 's' : ''}`;
    case 'bioSignatures': return g.heroId === 'universal' ? `${BTG}${g.amount} Standard Blank BioTag${g.amount === 1 ? '' : 's'}` : `${BTG}${g.amount} ${heroTagName(g.heroId)}${g.amount === 1 ? '' : 's'}`;
    case 'blankTags': return `${BTG}${g.amount} ${RARITY_NAME[g.rarity]} Blank BioTag${g.amount === 1 ? '' : 's'}`;
    case 'tagDraw': return `${BTG}${g.amount} ${RARITY_NAME[g.rarity]} BioTag${g.amount === 1 ? '' : 's'}`;
    case 'heroUnlock': return `${RARITY_NAME[HERO_BY_ID[g.heroId].rarity].toUpperCase()} hero ${HERO_BY_ID[g.heroId].name}`;
    case 'gear': return `${GEAR_TIERS[gearTier(g.level) - 1].name} ${GEAR_DEFS[g.slot].label} +${g.level}${g.stars ? ` ${g.stars}★` : ''}`;
    case 'stamina': return `${SLC}${g.amount} Oxygen (O₂)`;
    case 'skillManuals': return `${SKM}${g.amount} Skill Manual${g.amount === 1 ? '' : 's'}`;
    case 'combatManuals': return `${CBM}${g.amount} Combat Manual${g.amount === 1 ? '' : 's'}`;
    case 'fuelCells': return `${FUEL}${g.amount} Core Fuel Cell${g.amount === 1 ? '' : 's'}`;
    case 'relicEssence': return `${PFL}${g.amount} Pulse Filament${g.amount === 1 ? '' : 's'}`;
    case 'troops': return `${fmtNum(Object.values(g.squad).reduce((a, n) => a + (n ?? 0), 0))} rescued subs`;
    case 'prestigePoints': return `${PRS}${g.amount} Prestige pts`;
    case 'marchQueue': return `${MQ_ICON}+${g.amount} March Queue${g.amount === 1 ? '' : 's'} (permanent)`;
    case 'builderDrone': return `${DRN}${g.days === 'permanent' ? 'Permanent Builder Drone' : `Builder Drone ${g.days}d`}`;
    case 'monthlyCard': return `${g.tier === 'elite' ? SUPE : SUPC}${g.days}-day ${g.tier === 'elite' ? 'Elite ' : 'Monthly '}Crystal Card`;
    case 'seasonPass': return `${RLP}Abyssal Pass Premium`;
    case 'expManuals': return `${SRM}${fmtNum(g.amount)} Sortie Manual${g.amount === 1 ? '' : 's'}`;
    case 'blueprints': return `${BPR}${fmtNum(g.amount)} Gear Blueprint${g.amount === 1 ? '' : 's'}`;
    case 'gearChest': return `${GCH}Gear Chest (+${g.level})`;
    case 'depthPass': return `${DSP}Deep-Sea Pass`;
    case 'skin': return `Dome skin: ${SKIN_BY_ID[g.skinId].name}`;
    case 'teleport': return `${g.kind === 'exact' ? TPX : TPR}${g.amount > 1 ? `${g.amount}× ` : ''}${g.kind === 'exact' ? 'Exact Teleport' : 'Random Teleport'}`;
    case 'veil': return `${GVL}${g.amount > 1 ? `${g.amount}× ` : ''}${G.VEILS[g.tier]?.name ?? 'Ghost Veil'}`;
    case 'shield': return `${GVL}${G.VEILS[G.tierForHours(g.hours)].name}`;
    case 'material': return `${matIcon(MATERIALS[g.id].art)}${fmtNum(g.amount)} ${materialName(g.id, g.amount)}`;
    case 'pearls': return `${PRL}${fmtNum(g.amount)} Abyssal Pearl${g.amount === 1 ? '' : 's'}`;
    case 'frame': return `Frame: ${BADGE_BY_ID[g.id]?.name ?? 'Portrait Frame'}`;
    case 'autoPass': return `${AUTO_ICON}${g.days}-day Auto-Dredge Pass`;
    case 'chips': return `${CHIP_ICON}${fmtNum(g.amount)} Roulette Chip${g.amount === 1 ? '' : 's'}`;
  }
};
/** A reward's name as plain text (tooltips, aria labels): grantLabel without its inline currency icons. */
export const grantText = (g: Grant): string => grantLabel(g).replace(/<[^>]*>/g, '').trim();
/** How rare a reward reads on a victory panel: border colour and shimmer. Cool palette only. */
export type TileTier = 'common' | 'rare' | 'epic' | 'legendary';
export function grantTier(g: Grant): TileTier {
  switch (g.type) {
    case 'frame': return 'legendary';
    case 'pearls': return 'epic';
    case 'heroUnlock': case 'goldKeys': case 'depthPass': case 'skin': case 'seasonPass': case 'builderDrone': case 'marchQueue': case 'monthlyCard': case 'autoPass': return 'legendary';
    case 'blankTags': case 'tagDraw': return g.rarity === 'mythic' ? 'legendary' : g.rarity === 'epic' ? 'epic' : 'rare';
    case 'crystals': case 'bioSignatures': case 'gear': case 'gearChest': case 'blueprints': case 'relicEssence': return 'epic';
    case 'skillManuals': case 'combatManuals': case 'expManuals': case 'material': case 'silverKeys': case 'fuelCells': case 'acceleratorMinutes': return 'rare';
    default: return 'common';
  }
}
/** Animated reward cells: one tile per item (a resource bag splits into its resources), staggered in, rarity-bordered. */
export const rewardCells = (gs: Grant[]) => {
  const parts: { label: string; tier: TileTier }[] = [];
  for (const g of gs) {
    if (g.type === 'resources') for (const r of RESOURCE_IDS) { if (g.bag[r]) parts.push({ label: resAmt(r, g.bag[r]!), tier: 'common' }); }
    else parts.push({ label: grantLabel(g), tier: grantTier(g) });
  }
  return `<div class="rcells">${parts.map((p, i) => {
    // A leading count becomes the tile's big number (an icon in front of it is kept with the label).
    const m = /^((?:<[^>]+>|[^\w<\s])*)\s*([\d.,]+[KMB]?×?)\s+(.+)$/u.exec(p.label);
    const big = m ? m[2] : '', rest = m ? `${m[1]}${m[1] ? ' ' : ''}${m[3]}` : p.label;
    return `<span class="rtile t-${p.tier}" style="--d:${i * 90}ms">${big ? `<b>${big}</b>` : ''}<small>${rest}</small></span>`;
  }).join('')}</div>`;
};
export const chips = (gs: Grant[]) => `<div class="chips">${gs.map((g) => `<span>${g.type === 'fuelCells' ? itemIcon('fuel_cell') : ''}${grantLabel(g)}</span>`).join('')}</div>`;
export const dot = (n: number) => (n > 0 ? `<i class="dot">${n > 9 ? '9+' : n}</i>` : '');
export const tutClass = (ui: UiState, s: GameState, key: string) => (!s.tutorial.done && P.TUTORIAL[s.tutorial.step]?.target === key && ui.tab === P.TUTORIAL[s.tutorial.step]?.tab ? ' tut-target' : '');

/** Where a store category lives in the Shop (links from other screens name categories). */
export function shopRoute(cat: string): { tab: ShopTab; ex?: ExTab } {
  return cat === 'skins' ? { tab: 'skins' } : cat === 'crystals' ? { tab: 'crystals' } : cat === 'stock' ? { tab: 'stock' } : cat === 'monthly' ? { tab: 'exchange', ex: 'cards' } : cat === 'pass' ? { tab: 'exchange', ex: 'pass' }
    : cat === 'prestige' ? { tab: 'exchange', ex: 'prestige' } : cat === 'veils' ? { tab: 'exchange', ex: 'veil' } : { tab: 'exchange', ex: 'packs' };
}

/** The top-level screens: the two places (Dominion, Trench) and the six tabs on the bottom dock. Every other screen has a Back button. */
export const DOCK_TABS: Tab[] = ['base', 'map', 'heroes', 'sublevel', 'quests', 'covenant', 'events', 'store'];
/** The six tab icons on the dock, left to right. The seventh button swaps between the Dominion and the Trench. */
export const DOCK_ROW: Tab[] = ['heroes', 'sublevel', 'quests', 'covenant', 'events', 'store'];

/**
 * When every march queue is busy (and fewer than 8 are open): where more come from, one tap away. Fleet
 * Coordination I and II in the Research tree, and the March Packs in the Shop.
 */
export function marchUnlock(s: GameState, out: number, slots: number, cls = 'slot-locked'): string {
  if (out < slots || slots >= A.MARCH_MAX) return '';
  const next = !(s.research.fleet_coord_1 ?? 0) ? 'fleet_coord_1' : !(s.research.fleet_coord_2 ?? 0) ? 'fleet_coord_2' : '';
  const packs = (s.marchPacks ?? 0) < MARCH_PACK_MAX;
  return `<div class="${cls} m-unlock"><span>All ${slots} march queues busy · unlock more (up to ${A.MARCH_MAX})</span><span class="m-unlock-acts">${next ? `<button class="btn sm sapphire" data-act="researchnode" data-v="${next}">+ Research</button>` : ''}${packs ? `<button class="btn sm glow" data-act="marchpacks">+ March Packs</button>` : ''}</span></div>`;
}

export function queueBox(s: GameState, q: QueueItem, label: string) {
  const total = q.endAt - q.startAt, left = Math.max(0, q.endAt - s.now);
  const free = A.canFreeFinish(s, q);
  return `<div class="queue"><div class="row"><span>${label}</span><b data-until="${q.endAt}">${fmtTime(left / 1000)}</b></div>
    <div class="bar"><div data-bar="${q.startAt},${q.endAt}" style="width:${total > 0 ? Math.min(100, ((total - left) / total) * 100) : 100}%"></div></div>
    <div class="acts">${free ? `<button class="btn sm glow" data-act="freefinish" data-v="${q.id}">Free finish</button>` : ''}
      ${q.kind !== 'train' && inCovenant(s) && !q.helpRequested ? `<button class="btn sm ally" data-act="help" data-v="${q.id}">🤝 Help</button>` : q.helpRequested ? `<span class="meta">🤝 ${q.helpsReceived ?? 0}/${A.maxHelps(s)}</span>` : ''}
      <button class="btn sm ghost" data-act="accelerator" data-v="${q.id}" data-min="60" ${s.acceleratorMinutes ? '' : 'disabled'}>-1h</button>
      <button class="btn sm" data-act="crystalfinish" data-v="${q.id}"><i class="cry" aria-hidden="true"></i> ${A.crystalsToFinish(left / 1000)}</button></div></div>`;
}

/** Busy / total across builders, the Archive, the Drydock, the Medbay and march queues. */

/** Pinned header plus an internally scrolling body: the only thing that scrolls on list screens. */
export function pane(ui: UiState, title: string, sub: string, body: string, extra = ''): string {
  const back = DOCK_TABS.includes(ui.tab) ? '' : `<button class="ph-back" data-act="tab" data-v="base" title="Back to your Dominion" aria-label="Back">«</button>`;
  return `<div class="pane"><header class="pane-head">${back}<div class="ph-t"><h2>${title}</h2>${sub ? `<p class="sub" title="${esc(sub.replace(/<[^>]+>/g, ''))}">${sub}</p>` : ''}</div>${extra}</header>
    <div class="pane-body" data-keep="pane">${body}</div></div>`;
}


/** Links to the legal pages (static files in public/legal). They open outside the game so play is not interrupted. */
export function legalLinks(lead = ''): string {
  const a = (file: string, label: string) => `<a href="/legal/${file}" target="_blank" rel="noopener">${label}</a>`;
  return `<p class="legal-links">${lead ? `<span>${lead}</span> ` : ''}<span class="ll-row">${a('terms.html', 'Terms of Service')}${a('purchases.html', 'Purchases and Refunds')}${a('privacy.html', 'Privacy Policy')}${a('conduct.html', 'Community Rules')}</span></p>`;
}
