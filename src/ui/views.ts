import { linkCoords } from './coords';
import { BUILDINGS } from '../data/buildings';
import { SEA_MONSTERS, INTRO_LORE, DAILY_MILESTONES, DAILY_QUESTS, LOGIN_REWARDS } from '../data/content';
import { DOME_SKINS, PLOT_BY_ID, SKIN_BY_ID } from '../data/dome';
import { GEAR_DEFS, GEAR_TIERS, gearTier, type GearSlot, HERO_BY_ID, KEY_ODDS, PITY } from '../data/heroes';
import { RESEARCH_BY_ID } from '../data/research';
import { RESOURCES, RESOURCE_IDS } from '../data/resources';
import { TROOPS, TROOP_CLASSES, squadSize, type Squad, type TroopClass } from '../data/troops';
import * as A from '../core/actions';
import { armyPower } from '../core/combat';
import * as E from '../core/economy';
import { fmtClock, fmtCompact, fmtEta, fmtNum, fmtTime } from '../core/format';
import * as P from '../core/progress';
import { leaderboard, type Board } from '../core/social';
import { unreadReports } from '../core/reports';
import { inCovenant } from '../core/covenant';
import { NODE_NAME, nodeById } from '../core/gather';
import { dayIndex, type ActiveOffer, type GameState, type QueueItem } from '../core/state';
import { canAttackTile, tileById, travelSeconds } from '../core/world';
import { SKU_BY_ID, type Grant, type Sku, type StoreCategory } from '../monetization/catalog';
import { paidRandomAllowed } from '../monetization/compliance';
import { activeOffers } from '../monetization/offers';
import { PASS_LEVELS, PASS_TRACK, XP_PER_LEVEL, passLevel } from '../monetization/seasonPass';
import { purchasesRemaining, skuGrants, type StoreService } from '../monetization/store';
import { valuePct } from '../monetization/valuation';
import { VIP_TIERS, nextVipTier, vipLevel, vipPerks } from '../monetization/vip';
import { artThumb, buildingArt, buildingIcon, domeScene } from './dome';
import { INTEL_ART as intelArt } from './art';
import { parseSpot } from './coords';
import { sea as seaGate } from './mapgate';
import { battleCard, citadelDrawer, lordTitleHtml, profileCard, spotCard, teleportCard } from './citadel';
import { youAreLordAbyss } from '../core/reign';
import { tilePos, toCoord } from '../core/mapgeo';
import { crownIcon } from './icons';
import type { EngUi } from './engineering';
import type { FleetUi } from './fleet';
import { beaconReady, gearModal, heroesScreen } from './heroui';
import { clampSquad, marchComposer, nodeDetail, nodeList, reportView, reportsList } from './command';
import { covenantScreen, expeditionScreen, playbackModal, vanguardModal, type CovTab } from './expcov';
import type { DoctrineId } from '../data/covenant';
import { heroPortrait, monsterArt } from './art';
import * as V from '../core/pvp';
import * as G from '../core/veil';
import { veilChip, veilHomeCard, veilModal, veilOverwriteModal, veilRivalRow, veilShatterModal, veilStatus, veilStore, veilTimer } from './veil';
import { breachChip, breachHomeCard, breachModal, breachNoticeModal } from './breach';
import { veilIcon } from './veilfx';
import * as I from '../core/intel';
import { LANGS, READY_LANGS, getLang, t } from '../platform/i18n';
import { audioPrefs } from '../platform/audio';
import { notificationsEnabled } from '../platform/notify';
import { activeMotd, pendingMail } from '../platform/liveops';
import { CRY, costHtml, esc, priceHtml, sprite } from './html';
import * as Pf from '../core/profile';
import * as Wd from '../core/warden';
import { enforcerKeyModal, enforcerModal, nameplateHtml, predatorIcon, profileModal, wardenDomeCard } from './profile';
export { beaconReady, clampSquad };

export type Tab = 'base' | 'quests' | 'events' | 'expedition' | 'heroes' | 'barracks' | 'research' | 'map' | 'raids' | 'covenant' | 'store';

export type Modal =
  | { kind: 'offer'; id: string } | { kind: 'confirmbuy'; ref: string; offer?: boolean } | { kind: 'preview' } | { kind: 'report' } | { kind: 'recruit'; results: { id?: string; name: string; rarity: string; dup: boolean; shards: number; pity: boolean; sprite: string }[] }
  | { kind: 'odds' } | { kind: 'beacon' } | { kind: 'intro' } | { kind: 'settings'; canInstall: boolean } | { kind: 'battery' } | { kind: 'radar' } | { kind: 'gear'; heroId: string; slot: GearSlot }
  | { kind: 'reports' } | { kind: 'reportview'; id: string } | { kind: 'playback'; id: string; round: number; speed: number } | { kind: 'vanguard' }
  /** Ghost Veil: the inventory, the overwrite prompt for a tier, and the shatter warning holding the hostile action it interrupted. */
  | { kind: 'veil' } | { kind: 'veilconfirm'; tier: G.VeilTier } | { kind: 'veilshatter'; act: string; v: string }
  | { kind: 'breach' } | { kind: 'breachnotice' } | { kind: 'profile' } | { kind: 'enforcer' } | { kind: 'enforcerkey' }
  /** Account recovery: this account's code (once fetched or made), a busy flag and the last error. */
  | { kind: 'recovery'; code?: string | null; busy?: boolean; err?: string } | null;

export interface UiState {
  /** Relocation preview mode: every tap on the Trench Map places the Exact Teleport footprint. */
  relocating: boolean;
  tab: Tab; selectedPlot: string; selectedTile: string | null; selectedHero: string; storeCat: StoreCategory | 'all';
  march: Squad; marchHero: string;
  /** Up to three heroes picked for the next fleet, lead first. */
  marchHeroes: string[]; selectedTarget: string | null; trainCount: Record<string, number>; board: Board; modal: Modal; timeScale: number; dev: boolean;
  /** Present only when playing against a game server. */
  net: NetUi | null;
  /** Text-field drafts (commander name, Covenant form, chat). */
  forms: { rename: string; covName: string; covTag: string; chat: string; domeName: string; devKey: string; recover: string };
  /** Locked-viewport overlays: the Queues drawer, the MOTD bubble, the Dominion building sheet and the Trench Map hunts sheet. */
  queuesOpen?: boolean; motdOpen?: boolean; sheet?: boolean; mapPanel?: 'hunts' | 'gather' | null;
  /** Trench Engineering overlay (the Research Archive's tree): open branch and the node whose drawer is up. */
  eng?: EngUi | null;
  /** Submarine Drydock / Trench Medbay overlay, and the Medbay batch slider. */
  fleet?: FleetUi | null; repairN?: number;
  /** HEROES tab: the roster grid, or one hero's detail view. */
  heroDetail?: boolean;
  /** Covenant hub: sub-tab, selected Doctrine and the open rally being joined. */
  covTab: CovTab; covDoctrine: DoctrineId; rallyJoin: string | null;
}
export interface LiveRow { rank: number; name: string; value: number; you: boolean }
export interface RealTarget { id: string; name: string; obelisk: number; power: number; protected: boolean; veilUntil?: number; alliance: string | null; inRange: boolean; travelSec: number }
export interface Intel { troops: Squad; defensePower: number; lootable: Partial<Record<string, number>>; at: number }
export interface CovenantInfo { id: string; name: string; tag: string; description: string; members: number; max: number }
export interface ChatMsg { id: string; senderId: string; name: string; text: string; at: number; you: boolean; tag: string }
export interface NetUi {
  status: 'connecting' | 'online' | 'offline';
  /** This account's id on the game server (shown in the owner panel only). */
  userId?: string;
  boards: Partial<Record<Board, { rows: LiveRow[]; you: LiveRow | null }>>;
  targets: RealTarget[] | null; intel: Record<string, Intel>;
  covenants: { mine: (CovenantInfo & { roster: { id: string; name: string; power: number; obelisk: number; role: string; you: boolean }[] }) | null; open: CovenantInfo[] } | null;
  chat: { channel: 'world' | 'alliance' | 'system'; messages: ChatMsg[] };
}

export const grantLabel = (g: Grant): string => {
  switch (g.type) {
    case 'gems': return `${CRY}${fmtNum(g.amount)} Crystals`;
    case 'batteryPacks': return `🔋 ${g.amount} Heavy Battery Pack${g.amount > 1 ? 's' : ''}`;
    case 'batteryCells': return `🔋 ${g.amount} Small Battery Cell${g.amount > 1 ? 's' : ''}`;
    case 'resources': return RESOURCE_IDS.filter((r) => g.bag[r]).map((r) => `${fmtNum(g.bag[r]!)} ${RESOURCES[r].short}`).join(' · ');
    case 'speedupMinutes': return `${fmtTime(g.amount * 60)} speed-ups`;
    case 'silverKeys': return `${g.amount} Silver Key${g.amount > 1 ? 's' : ''}`;
    case 'goldKeys': return `${g.amount} Gold Key${g.amount > 1 ? 's' : ''}`;
    case 'heroShards': return `${g.amount} ${g.heroId === 'universal' ? 'universal' : HERO_BY_ID[g.heroId].name.split(' ')[0]} shards`;
    case 'heroUnlock': return `${HERO_BY_ID[g.heroId].rarity.toUpperCase()} hero ${HERO_BY_ID[g.heroId].name}`;
    case 'gear': return `${GEAR_TIERS[gearTier(g.level) - 1].name} ${GEAR_DEFS[g.slot].label} +${g.level}${g.stars ? ` ${g.stars}★` : ''}`;
    case 'stamina': return `${g.amount} Searchlight Charge`;
    case 'skillManuals': return `${g.amount} skill manuals`;
    case 'combatManuals': return `${g.amount} Combat Manuals`;
    case 'relicEssence': return `${g.amount} Essence Stone${g.amount === 1 ? '' : 's'}`;
    case 'troops': return `${fmtNum(Object.values(g.squad).reduce((a, n) => a + (n ?? 0), 0))} rescued subs`;
    case 'vipPoints': return `${g.amount} VIP pts`;
    case 'builderDrone': return g.days === 'permanent' ? 'Permanent Builder Drone' : `Builder Drone ${g.days}d`;
    case 'monthlyCard': return `${g.days}-day ${g.tier === 'elite' ? 'Elite ' : ''}Supply Card`;
    case 'seasonPass': return 'Season Relic Pass';
    case 'skin': return `Dome skin: ${SKIN_BY_ID[g.skinId].name}`;
    case 'teleport': return `${g.amount > 1 ? `${g.amount}× ` : ''}${g.kind === 'exact' ? 'Exact Teleport' : 'Random Teleport'}`;
    case 'veil': return `${g.amount > 1 ? `${g.amount}× ` : ''}${G.VEILS[g.tier]?.name ?? 'Ghost Veil'}`;
    case 'shield': return G.VEILS[G.tierForHours(g.hours)].name;
  }
};
export const chips = (gs: Grant[]) => `<div class="chips">${gs.map((g) => `<span>${grantLabel(g)}</span>`).join('')}</div>`;
const dot = (n: number) => (n > 0 ? `<i class="dot">${n > 9 ? '9+' : n}</i>` : '');
const tutClass = (ui: UiState, s: GameState, key: string) => (!s.tutorial.done && P.TUTORIAL[s.tutorial.step]?.target === key && ui.tab === P.TUTORIAL[s.tutorial.step]?.tab ? ' tut-target' : '');

// ---------------- Chrome: locked mobile viewport ----------------
/** The six tabs on the fixed bottom dock. Barracks, Archive, Expedition, Raids and the Store open from the Dominion screen. */
export const DOCK_TABS: Tab[] = ['base', 'heroes', 'map', 'quests', 'covenant', 'events'];
const DOCK_ICON: Record<string, string> = {
  base: '<path d="M3 19h18M5 19v-5a7 7 0 0 1 14 0v5M12 7V4M9 19v-3h6v3"/>',
  heroes: '<path d="M12 3a5 5 0 0 1 5 5v2H7V8a5 5 0 0 1 5-5zM7 10l1 4h8l1-4M6 21c0-3 3-5 6-5s6 2 6 5"/>',
  map: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2"/>',
  quests: '<path d="M7 3h10v18H7z"/><path d="M10 8h4M10 12h4M10 16h2"/><path d="M4 6l1.5 1.5L8 5"/>',
  covenant: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
  events: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.6 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
};
const dockLabel = (tab: Tab) => t(`tab.${tab}` as Parameters<typeof t>[0]).split(/\s(?:&|y|e|und)\s/)[0];

export function hudTop(s: GameState, ui: UiState): string {
  const prod = E.productionPerHour(s), cap = E.storageCap(s);
  const order = ['ventgas', 'obsidian', 'orichalcum', 'rations'] as const;
  const res = order.map((r) => `<div class="hr r-${r}${s.resources[r] >= cap ? ' cap' : ''}${prod[r] < 0 ? ' neg' : ''}" title="${RESOURCES[r].name}: ${prod[r] >= 0 ? '+' : ''}${fmtNum(prod[r])}/h · cap ${fmtNum(cap)}">
    <i class="hr-dot" style="background:var(--${r})"></i><b data-res="${r}" data-compact>${fmtCompact(s.resources[r])}</b><small>${RESOURCES[r].short}</small></div>`).join('');
  const prot = G.veiled(s);
  const net = ui.net ? ` net-${ui.net.status}` : '';
  return `<header class="hud-top">
    <button class="hp-power" data-act="profile" title="Commander Profile · Total power · VIP ${vipLevel(s.vipPoints)}${prot ? ' · Ghost Veil active' : ''}">
      <span class="hp-ava"><span class="hp-core" style="${artThumb('p_obelisk')}" aria-hidden="true"></span><i>V${vipLevel(s.vipPoints)}</i>${prot ? `<em class="hp-veil" aria-label="Ghost Veil active">${veilIcon()}</em>` : ''}${youAreLordAbyss(s) ? `<u class="hp-crown" title="Lord Abyss">${crownIcon}</u>` : ''}</span>
      <span class="hp-num"><small>Power</small><b>${fmtNum(A.totalPower(s))}</b></span></button>
    <div class="hr cry-hr" title="Crystals: ${fmtNum(s.gems)}"><i class="cry-res"></i><b>${fmtCompact(s.gems)}</b></div>
    ${res}
    <button class="hr charge-hr" data-act="batteryprompt" title="Searchlight Charge: +1 every 5 minutes. Tap to recharge."><i class="ch-ico" aria-hidden="true"></i><b data-charge>${Math.floor(s.charge)}</b><small>/${E.chargeCap(s)}</small></button>
    <button class="hud-gear${net}" data-act="settings" title="Settings${ui.net ? ` · server ${ui.net.status}` : ''}" aria-label="Settings">⚙</button>
  </header>`;
}

/** Compact alert icons on the right edge of the screen: surges, raids and limited offers (these replace the old stacked banners). */
export function alertRail(s: GameState, ui: UiState): string {
  const out: string[] = [];
  // The rail floats over the two HUD screens only. On list screens it sat on top of tabs, values and buttons and took their taps.
  const hud = ui.tab === 'base' || ui.tab === 'map';
  // The Ghost Veil buff rides the rail on the two HUD screens; menu panes carry it on the avatar badge instead.
  const gv = ui.tab === 'base' || ui.tab === 'map' ? veilChip(s) : ''; if (gv) out.push(gv);
  // A burning dome: the burn timer and hull reading, on the same two screens.
  const tb = ui.tab === 'base' || ui.tab === 'map' ? breachChip(s) : ''; if (tb) out.push(tb);
  const sg = E.surgeAt(s), th = E.thermal(s);
  if (sg) out.push(`<button class="al-chip ${sg.active ? 'danger' : 'warn'}" data-act="selplotgo" data-v="p_furnace" title="${esc(sg.name)} ${sg.active ? 'is hitting the dome' : 'incoming'} · heat ${th.heat} vs demand ${th.demand}${th.balance < 0 ? ' · integrity dropping: upgrade the Magma Core or Magma Furnace' : ''}">
    <span class="al-ico" aria-hidden="true">❄</span><b data-until="${sg.active ? sg.endAt : sg.startAt}">${fmtTime(((sg.active ? sg.endAt : sg.startAt) - s.now) / 1000)}</b><small>${sg.active ? 'Surge' : 'Cold'}</small></button>`);
  else if (s.thermal.gasOut) out.push(`<button class="al-chip danger" data-act="selplotgo" data-v="o2" title="Hydrothermal Gas depleted: the Magma Core runs at 25% heat. Upgrade the Hydrothermal Gas Extractor."><span class="al-ico" aria-hidden="true">⚠</span><b>GAS</b><small>Empty</small></button>`);
  else if (th.balance < 0 || (s.thermal.integrity < 70 && !tb)) {
    const integ = Math.round(s.thermal.integrity);
    // Heat trouble points at the Magma Core; a hull that is merely damaged (after a breach) opens the repair screen.
    out.push(`<button class="al-chip ${integ < 40 ? 'danger' : 'warn'}" ${th.balance < 0 ? 'data-act="selplotgo" data-v="p_obelisk"' : 'data-act="breach"'} title="Heat ${th.heat} vs. cold/pressure demand ${th.demand} · Dome integrity ${integ}% · burning ${fmtNum(th.gasBurn)} GAS/h"><span class="al-ico" aria-hidden="true">❄</span><b>${th.balance < 0 ? `${th.heat}/${th.demand}` : `${integ}%`}</b><small>${th.balance < 0 ? 'Heat' : 'Hull'}</small></button>`);
  }
  const inc = s.pvp.incoming;
  if (inc && inc.arriveAt > s.now) out.push(`<button class="al-chip danger" data-act="tab" data-v="raids" title="Incoming raid: ${esc(inc.attacker)} [${esc(inc.alliance)}] · est. power ${fmtNum(armyPower(inc.squad, { tier: inc.tier, attackPct: 0, defensePct: 0, hpPct: 0 }))} vs garrison ${fmtNum(A.homePower(s))}"><span class="al-ico" aria-hidden="true">⚔</span><b data-until="${inc.arriveAt}">${fmtTime((inc.arriveAt - s.now) / 1000)}</b><small>Raid</small></button>`);
  for (const r of s.pvp.realIncoming ?? []) {
    if (r.arriveAt <= s.now) continue;
    out.push(`<button class="al-chip danger" data-act="tab" data-v="raids" title="Player raid: ${esc(r.attackerName)} · ${fmtNum(r.troops)} troops"><span class="al-ico" aria-hidden="true">⚔</span><b data-until="${r.arriveAt}">${fmtTime((r.arriveAt - s.now) / 1000)}</b><small>Raid</small></button>`);
  }
  for (const o of activeOffers(s).slice(-3)) out.push(`<button class="al-chip offer" data-act="openoffer" data-v="${o.id}" title="${esc(o.title)}"><span class="al-ico">${o.valuePct}%</span><b data-until="${o.expiresAt}">${fmtTime((o.expiresAt - s.now) / 1000)}</b><small>Offer</small></button>`);
  const dev = ui.dev ? `<div class="devclock dev-float">${[1, 60, 600].map((x) => `<button data-act="timescale" data-v="${x}" class="${ui.timeScale === x ? 'on' : ''}">×${x}</button>`).join('')}<button data-act="skip" data-v="3600">+1h</button></div>` : '';
  if (!hud) return dev;
  return (out.length ? `<div class="alert-rail">${out.join('')}</div>` : '') + dev;
}

/**
 * The alert slot of every list screen: a strip of fixed height under the HUD that is always there, so a raid warning,
 * a surge or an offer can appear and clear without moving the screen below it. (The Dominion and the Trench Map
 * float the same alerts over the scene instead.)
 */
export function alertBar(s: GameState, ui: UiState): string {
  if (ui.tab === 'base' || ui.tab === 'map') return '';
  const out: string[] = [];
  const inc = s.pvp.incoming;
  if (inc && inc.arriveAt > s.now) out.push(`<button class="ab-chip danger" data-act="tab" data-v="raids" title="Incoming raid: ${esc(inc.attacker)} [${esc(inc.alliance)}]"><span aria-hidden="true">⚔</span><small>Raid</small><b data-until="${inc.arriveAt}">${fmtTime((inc.arriveAt - s.now) / 1000)}</b></button>`);
  for (const r of s.pvp.realIncoming ?? []) {
    if (r.arriveAt <= s.now) continue;
    out.push(`<button class="ab-chip danger" data-act="tab" data-v="raids" title="Player raid: ${esc(r.attackerName)}"><span aria-hidden="true">⚔</span><small>Raid</small><b data-until="${r.arriveAt}">${fmtTime((r.arriveAt - s.now) / 1000)}</b></button>`);
  }
  const tb = breachChip(s);
  if (tb) out.push(`<button class="ab-chip danger" data-act="breach" title="Thermal Breach"><span aria-hidden="true">🔥</span><small>Breach</small></button>`);
  const sg = E.surgeAt(s);
  if (sg) out.push(`<button class="ab-chip ${sg.active ? 'danger' : 'warn'}" data-act="selplotgo" data-v="p_furnace" title="${esc(sg.name)} ${sg.active ? 'is hitting the dome' : 'incoming'}"><span aria-hidden="true">❄</span><small>${sg.active ? 'Surge' : 'Cold'}</small><b data-until="${sg.active ? sg.endAt : sg.startAt}">${fmtTime(((sg.active ? sg.endAt : sg.startAt) - s.now) / 1000)}</b></button>`);
  else if (s.thermal.gasOut) out.push(`<button class="ab-chip danger" data-act="selplotgo" data-v="o2" title="Hydrothermal Gas depleted"><span aria-hidden="true">⚠</span><small>Gas empty</small></button>`);
  for (const o of activeOffers(s).slice(-2)) out.push(`<button class="ab-chip offer" data-act="openoffer" data-v="${o.id}" title="${esc(o.title)}"><span>${o.valuePct}%</span><small>Offer</small><b data-until="${o.expiresAt}">${fmtTime((o.expiresAt - s.now) / 1000)}</b></button>`);
  return `<div class="alert-bar" role="status" aria-label="Alerts">${out.join('') || '<span class="ab-clear">No active alerts</span>'}</div>`;
}

/** An incoming or active surge whose heat demand the dome does not meet yet (null when it is covered). */
export function surgeShort(s: GameState): { name: string; active: boolean; heat: number; need: number } | null {
  const th = E.thermal(s), sg = th.surge;
  if (!sg) return null;
  const need = sg.active ? th.demand : Math.round(th.demand * sg.intensity);
  return th.heat < need ? { name: sg.name, active: sg.active, heat: th.heat, need } : null;
}
/** The floating Quest Tracker: the tutorial step, else the next chapter quest. The MOTD folds into its 📣 button. */
export function questPill(s: GameState, ui: UiState, bar = false): string {
  let label = '', text = '', title = '', btn = '';
  const st = !s.tutorial.done ? P.TUTORIAL[s.tutorial.step] : undefined;
  if (st) {
    label = `Step ${s.tutorial.step + 1}/${P.TUTORIAL.length}`; text = st.short; title = st.text;
    btn = `<button class="qp-go" data-act="questgo">GO <span aria-hidden="true">➜</span></button>`;
  } else if (surgeShort(s)) {
    // A surge the dome cannot yet hold outranks the chapter quest: send the player to the Magma Furnace first.
    const w = surgeShort(s)!;
    label = w.active ? 'Surge' : 'Surge soon'; text = `Heat ${w.heat}/${w.need}: upgrade the Magma Furnace`;
    title = `${w.name} ${w.active ? 'is hitting the dome' : 'is coming'}: it needs ${w.need} heat and the dome makes ${w.heat}. Upgrade the Magma Furnace (or the Magma Core) before integrity drops.`;
    btn = `<button class="qp-go claim" data-act="selplotgo" data-v="p_furnace">GO <span aria-hidden="true">➜</span></button>`;
  } else {
    const ch = P.currentChapter(s);
    const q = ch?.quests.find((x) => !s.quests.claimed.includes(x.id));
    if (ch && q) {
      const [a, b] = P.questProgress(s, q), done = a >= b;
      label = `Ch ${ch.n}`; text = q.text; title = `${ch.title}: ${q.text} (${fmtNum(Math.min(a, b))}/${fmtNum(b)})`;
      btn = done ? `<button class="qp-go claim" data-act="claimquest" data-v="${q.id}">CLAIM</button>` : `<button class="qp-go" data-act="tab" data-v="quests">${fmtNum(Math.min(a, b))}/${fmtNum(b)} <span aria-hidden="true">➜</span></button>`;
    } else if (ch && P.chapterChestReady(s)) {
      label = `Ch ${ch.n}`; text = 'Chapter Chest ready'; title = text;
      btn = `<button class="qp-go claim" data-act="chapterchest">OPEN</button>`;
    }
  }
  const motd = activeMotd(s);
  if (!text && !motd) return '';
  const bubble = motd && ui.motdOpen ? `<button class="qp-motd-bubble" data-act="motd" title="Close">${esc(motd)}</button>` : '';
  return `<div class="quest-pill${bar ? ' bar' : ''}">${bubble}<div class="qp-row">
    ${motd ? `<button class="qp-motd${ui.motdOpen ? ' on' : ''}" data-act="motd" title="Message of the day" aria-label="Message of the day">📣</button>` : ''}
    ${text ? `<span class="qp-text" title="${esc(title)}"><b>${label}:</b> ${esc(text)}</span>${btn}` : ''}</div></div>`;
}

export function bottomDock(s: GameState, ui: UiState, b: Record<string, number>): string {
  const tut = !s.tutorial.done ? P.TUTORIAL[s.tutorial.step]?.tab : undefined;
  return `<nav class="dock">${DOCK_TABS.map((tb) => `<button data-act="tab" data-v="${tb}" class="${ui.tab === tb ? 'active' : ''}${tut === tb && ui.tab !== tb ? ' tut-target' : ''}">
    <svg viewBox="0 0 24 24" aria-hidden="true">${DOCK_ICON[tb]}</svg><span>${esc(dockLabel(tb))}</span>${dot(b[tb] ?? 0)}</button>`).join('')}</nav>`;
}

function queueBox(s: GameState, q: QueueItem, label: string) {
  const total = q.endAt - q.startAt, left = Math.max(0, q.endAt - s.now);
  const free = A.canFreeFinish(s, q);
  return `<div class="queue"><div class="row"><span>${label}</span><b data-until="${q.endAt}">${fmtTime(left / 1000)}</b></div>
    <div class="bar"><div data-bar="${q.startAt},${q.endAt}" style="width:${total > 0 ? Math.min(100, ((total - left) / total) * 100) : 100}%"></div></div>
    <div class="acts">${free ? `<button class="btn sm glow" data-act="freefinish" data-v="${q.id}">Free finish</button>` : ''}
      ${q.kind !== 'train' && inCovenant(s) && !q.helpRequested ? `<button class="btn sm ally" data-act="help" data-v="${q.id}">🤝 Help</button>` : q.helpRequested ? `<span class="meta">🤝 ${q.helpsReceived ?? 0}/${A.maxHelps(s)}</span>` : ''}
      <button class="btn sm ghost" data-act="speedup" data-v="${q.id}" data-min="60" ${s.speedupMinutes ? '' : 'disabled'}>-1h</button>
      <button class="btn sm" data-act="gemfinish" data-v="${q.id}"><i class="cry" aria-hidden="true"></i> ${A.gemsToFinish(left / 1000)}</button></div></div>`;
}

/** Busy / total across builders, the Archive, the Drydock, the Medbay and march queues. */
export function queueCounts(s: GameState) {
  const marches = s.marches.filter((m) => m.returnAt > s.now).length;
  const busy = s.queues.build.length + (s.queues.research ? 1 : 0) + (s.queues.train ? 1 : 0) + (s.queues.repair ? 1 : 0) + marches;
  return { busy, total: A.builderSlots(s) + 3 + A.marchSlots(s) };
}
/** What a march is doing, for the queues drawer. */
function marchLabel(s: GameState, m: GameState['marches'][number]): string {
  if (m.target.type === 'dome') { const d = Wd.domeById(s, m.target.id); return `${m.guard?.mode === 'strike' ? 'Strike' : m.holdUntil && m.arriveAt <= s.now ? 'Guarding' : 'Guard'}: ${d?.name ?? m.targetName ?? 'dome'}`; }
  if (m.target.type === 'node') { const n = nodeById(s, m.target.id); return `Gathering: ${n ? NODE_NAME[n.kind] : 'node'}`; }
  if (m.rally) return `${m.rally.you ? 'Rally' : 'Joined rally'}: ${m.targetName ?? 'Trench Kraken'}`;
  if (m.target.type === 'intel') return `Intel: ${m.targetName ?? 'contact'}`;
  if (m.target.type === 'monster') return SEA_MONSTERS.find((b) => b.id === m.target.id)?.name ?? 'Hunt';
  if (m.target.type === 'player') return `Raid: ${V.targetById(s, m.target.id)?.name ?? 'commander'}`;
  if (m.target.type === 'realplayer') return `Raid: ${m.targetName ?? 'commander'}${!m.resolved && m.arriveAt <= s.now ? ' (battle…)' : ''}`;
  return tileById(s.world, m.target.id)?.name ?? 'March';
}

/** The drawer only slides in when it opens, not on every re-render. */
let drawerShown = false;
/** Floating "Queues (n/m)" button on the left edge and its slide-out drawer (Dominion and Trench Map only). */
export function queuesDrawer(s: GameState, ui: UiState): string {
  const { busy, total } = queueCounts(s);
  const idle = s.queues.build.length < A.builderSlots(s);
  const fab = `<button class="q-fab${ui.queuesOpen ? ' on' : ''}" data-act="queues" title="Builders, research, commissioning, repairs and marches"><span class="q-ico" aria-hidden="true">⚒</span><span>Queues</span><b>(${busy}/${total})</b>${idle ? '<i class="q-idle" title="A builder is idle"></i>' : ''}</button>`;
  if (!ui.queuesOpen) { drawerShown = false; return busy ? fab : ''; }
  const enter = drawerShown ? '' : ' enter';
  drawerShown = true;
  const builds = s.queues.build.map((q) => queueBox(s, q, `🔨 ${BUILDINGS[q.building!].name} → ${q.amount}`));
  const slots = A.builderSlots(s);
  for (let i = builds.length; i < slots; i++) builds.push(`<div class="slot-empty">Builder ${i + 1} idle</div>`);
  if (slots < 2) builds.push(`<div class="slot-locked"><span>🔒 Builder Drone</span><button class="btn sm" data-act="gotostore" data-v="builder">Unlock</button></div>`);
  const rq = s.queues.research ? queueBox(s, s.queues.research, `⚙ ${RESEARCH_BY_ID[s.queues.research.target]?.name ?? 'Project'} → Lv ${s.queues.research.amount}`) : `<div class="slot-empty">Engineering bay idle</div>`;
  const tq = s.queues.train ? queueBox(s, s.queues.train, `⚓ ${s.queues.train.amount}× ${TROOPS[s.queues.train.target as TroopClass]?.name ?? 'subs'}`) : `<div class="slot-empty">Drydock idle</div>`;
  const hq = s.queues.repair ? queueBox(s, s.queues.repair, `✚ Repairing ${fmtNum(s.queues.repair.amount)} subs`) : `<div class="slot-empty">Medbay idle${squadSize(s.wounded) ? ` · ${fmtNum(squadSize(s.wounded))} damaged` : ''}</div>`;
  const marches = s.marches.map((m) => {
    const name = marchLabel(s, m);
    const waiting = s.now < m.departAt, out = s.now < m.arriveAt, holding = !out && m.holdUntil != null && s.now < m.holdUntil;
    const at = waiting ? m.departAt : out ? m.arriveAt : holding ? m.holdUntil! : m.returnAt;
    // Outbound attacks use the breach sub, outbound hunts the recon sub; every march hauls loot home in the salvage sub.
    const sub = !out ? 'map_sub_salvage' : m.target.type === 'monster' ? 'map_sub_recon' : 'map_sub_breach';
    return `<div class="queue"><div class="row"><span class="march-name"><img class="march-sub" src="${sprite(sub)}" alt="">${waiting ? '⏳ ' : holding ? '⛏ ' : out ? '' : '⟲ '}${esc(name)}</span><b data-until="${at}">${fmtTime((at - s.now) / 1000)}</b></div><div class="bar"><div data-bar="${m.departAt},${m.returnAt}" style="width:0%"></div></div></div>`;
  }).join('') || `<div class="slot-empty">No marches (${A.marchSlots(s)} queues)</div>`;
  return `${fab}<div class="q-scrim" data-act="queues" aria-hidden="true"></div>
  <aside class="q-drawer${enter}" aria-label="Queues">
    <header class="q-head"><b>Queues</b><span class="meta">${busy}/${total} busy</span><button class="q-close" data-act="queues" aria-label="Close">✕</button></header>
    <div class="q-body" data-keep="queues">
      <section><h4>Builders ${s.queues.build.length}/${slots}</h4>${builds.join('')}</section>
      <section><h4>Trench Engineering</h4>${rq}</section>
      <section><h4>Submarine Drydock</h4>${tq}</section>
      <section><h4>Trench Medbay</h4>${hq}</section>
      <section><h4>Marches</h4>${marches}</section>
      <section><h4>Dispatches</h4><div class="log">${s.log.slice(0, 12).map((l) => `<div>${linkCoords(l.text)}</div>`).join('')}</div></section>
    </div>
  </aside>`;
}

/** Pinned header plus an internally scrolling body: the only thing that scrolls on list screens. */
function pane(ui: UiState, title: string, sub: string, body: string, extra = ''): string {
  const back = DOCK_TABS.includes(ui.tab) ? '' : `<button class="ph-back" data-act="tab" data-v="base" title="Back to your Dominion" aria-label="Back">«</button>`;
  return `<div class="pane"><header class="pane-head">${back}<div class="ph-t"><h2>${title}</h2>${sub ? `<p class="sub" title="${esc(sub.replace(/<[^>]+>/g, ''))}">${sub}</p>` : ''}</div>${extra}</header>
    <div class="pane-body" data-keep="pane">${body}</div></div>`;
}

// ---------------- Dominion (dome base) ----------------
/** Buildings that open their own screen from the building sheet. */
const BUILDING_SCREEN: Partial<Record<string, { act: string; v: string; label: string }>> = {
  barracks: { act: 'openfleet', v: 'drydock', label: 'Commission Subs' }, dome: { act: 'openfleet', v: 'medbay', label: 'Repair Bay' },
  archive: { act: 'tab', v: 'research', label: '⚙ Trench Engineering' }, subdock: { act: 'tab', v: 'expedition', label: 'Expedition' },
  hall: { act: 'radar', v: '', label: '📡 Sonar Radar' }, relicbeacon: { act: 'tab', v: 'heroes', label: 'Heroes' },
};
/** The building sheet only slides up when it opens or the building changes. */
let sheetShown = '';

function buildingSheet(s: GameState, ui: UiState): string {
  if (!ui.sheet) { sheetShown = ''; return ''; }
  const pl = PLOT_BY_ID[ui.selectedPlot], st = s.plots[ui.selectedPlot];
  if (!pl || !st) return '';
  const enter = sheetShown === pl.id ? '' : ' enter';
  sheetShown = pl.id;
  const b = st.building ?? pl.fixed;
  const close = `<button class="bs-close" data-act="closesheet" aria-label="Close">✕</button>`;
  let head = '', body = '';
  if (!b) {
    const choices = A.openPlotChoices(s);
    head = `<div class="bs-ico pad">＋</div><div class="bs-title"><h3>Open plot</h3><span class="meta">Choose a structure for this plot</span></div>`;
    body = `<div class="bs-choices">${choices.map((c) => { const chk = A.buildCheck(s, pl.id, c); return `<div class="bs-choice">${buildingArt(c) ? `<img class="bs-art" src="${buildingArt(c)}" alt="" draggable="false">` : ''}<b>${esc(BUILDINGS[c].name)}</b><small class="bs-why">${esc(BUILDINGS[c].description.split(/(?<=\.)\s/)[0])}</small><small class="bs-time">⏱ ${fmtTime(E.buildingTime(s, c, 1))}</small>${costHtml(s, E.buildingCost(c, 1))}
      <button class="btn sm" data-act="buildnew" data-v="${pl.id}" data-b="${c}" ${chk.ok || chk.short ? '' : 'disabled'}>Build</button></div>`; }).join('')}</div>`;
  } else {
    const d = BUILDINGS[b], next = st.level + 1, chk = A.buildCheck(s, pl.id);
    const stats: string[] = [];
    const canUp = next <= d.maxLevel;
    /** Current value, plus the next level's in cyan when an upgrade is available. */
    const stat = (label: string, at: (l: number) => string) => stats.push(`<span><small>${label}</small><b>${at(st.level)}${canUp ? ` <em class="bs-next">→ ${at(next)}</em>` : ''}</b></span>`);
    const out = (l: number) => d.produces!.perHour * l * (1 + 0.1 * (l - 1));
    if (d.produces) stat('Output', (l) => `${fmtNum(out(l))}${l === st.level ? ` ${RESOURCES[d.produces!.resource].short}/h` : ''}`);
    if (d.heatPerLevel) stat('Heat', (l) => `+${d.heatPerLevel! * l}`);
    if (d.storagePerLevel) stat('Storage', (l) => `+${fmtCompact(d.storagePerLevel! * l)}`);
    if (d.gasBurnPerLevel) stats.push(`<span><small>Gas burn</small><b>${d.gasBurnPerLevel * st.level}/h</b></span>`);
    if (next <= d.maxLevel) stats.push(`<span><small>Upgrade</small><b>${fmtTime(E.buildingTime(s, b, next))}</b></span>`);
    const busy = s.queues.build.find((q) => q.target === pl.id);
    const scr = BUILDING_SCREEN[b];
    const pv = b === 'obelisk' ? A.tierPreview(s) : null;
    const art = buildingArt(b), thumb = artThumb(pl.id);
    head = `${art ? `<img class="bs-ico sprite" src="${art}" alt="" draggable="false">` : thumb ? `<span class="bs-ico art" style="${thumb}" aria-hidden="true"></span>` : ''}<div class="bs-title"><h3>${esc(d.name)}</h3><span class="meta">Level ${st.level} / ${d.maxLevel}${busy ? ` · upgrading <b data-until="${busy.endAt}">${fmtTime((busy.endAt - s.now) / 1000)}</b>` : ''}</span></div>`;
    body = `<p class="bs-desc">${esc(d.description)}</p>
      ${stats.length ? `<div class="bs-stats">${stats.join('')}</div>` : ''}
      ${busy ? `<div class="bs-busy">${queueBox(s, busy, `🔨 ${st.level ? `Upgrading to Lv ${busy.amount}` : 'Under construction'}`)}</div>` : next <= d.maxLevel ? `<div class="bs-cost">${costHtml(s, E.buildingCost(b, next))}</div>` : ''}
      <div class="bs-acts">
        ${busy ? '' : canUp ? `<button class="btn upg${tutClass(ui, s, `build-${pl.id}`)}" data-act="build" data-v="${pl.id}" ${chk.ok || chk.short || chk.reason === 'All builders busy' ? '' : 'disabled'}>${st.level ? `▲ Upgrade · Lv ${next}` : 'Construct'}</button>` : '<span class="meta">Max level</span>'}
        ${scr && st.level ? `<button class="btn sapphire" data-act="${scr.act}" data-v="${scr.v}">${scr.label}</button>` : ''}
        ${pv?.next ? `<button class="btn ghost" data-act="preview" title="Next tier: ${esc(pv.next.name)} at Lv ${pv.next.minObelisk}">✦ Tier Preview</button>` : ''}
      </div>
      ${next <= d.maxLevel && !chk.ok && !busy ? `<div class="reason">${esc(chk.reason)}</div>` : ''}`;
  }
  return `<div class="sheet-scrim" data-act="closesheet" aria-hidden="true"></div>
    <section class="bsheet${enter}" aria-label="Building"><header class="bs-head">${head}${close}</header><div class="bs-body" data-keep="sheet">${body}</div></section>`;
}

export function baseView(s: GameState, ui: UiState, badges: Record<string, number> = {}): string {
  const tier = E.domeTier(s);
  const queueTargets = new Set(s.queues.build.map((q) => q.target));
  const upgradable = new Set(A.unlockedPlots(s).filter((p) => s.plots[p.id].building && A.buildCheck(s, p.id).ok).map((p) => p.id));
  const tut = !s.tutorial.done ? P.TUTORIAL[s.tutorial.step]?.target : undefined;
  const scene = domeScene(s, { tier, skin: s.skins.equipped, selectedPlot: ui.sheet ? ui.selectedPlot : null, tutTarget: tut, queueTargets, upgradable });
  // A slim row on the empty dome glass, top-left: only the shortcuts with no building of their own in the city
  // (Barracks and Archive open from their buildings), clear of the structures along the right edge.
  const side = ([['store', '🛒', 'Store'], ['expedition', '⚔', 'Expedition'], ['raids', '🗡', 'Raids']] as const)
    .map(([tab, ico, label]) => `<button class="city-btn${!s.tutorial.done && P.TUTORIAL[s.tutorial.step]?.tab === tab ? ' tut-target' : ''}" data-act="tab" data-v="${tab}" title="${label}${badges[tab] ? ` · ${badges[tab]} new` : ''}"><span aria-hidden="true">${ico}</span><small>${label}</small>${badges[tab] ? '<i class="pip" aria-hidden="true"></i>' : ''}</button>`).join('');
  return `<div class="city-screen">
    <div class="city-blur" style="background-image:url('${sprite('dome_interior.jpg')}')" aria-hidden="true"></div>
    <div class="city" data-keep="city">${scene}</div>
    <nav class="city-hud tl" aria-label="Shortcuts">${side}</nav>
    ${buildingSheet(s, ui)}
  </div>`;
}

export function previewModal(s: GameState): string {
  const pv = A.tierPreview(s);
  if (!pv.next) return `<h2>Sovereign Abyssal Metropolis</h2><p class="sub">You've reached the final dome tier. Customize it with Dome Skins.</p>`;
  const n = pv.next;
  const scene = domeScene(s, { tier: n, skin: s.skins.equipped, preview: true });
  const cur = domeScene(s, { tier: pv.current, skin: s.skins.equipped, preview: true, markNew: false });
  return `<h2>Next Dome Tier: ${esc(n.name)}</h2><p class="sub">${esc(n.description)}</p>
    <div class="preview-grid"><div><div class="meta">NOW · Tier ${pv.current.tier}</div>${cur}</div><div><div class="meta" style="color:var(--glow)">AT MAGMA CORE LV ${n.minObelisk} · Tier ${n.tier}</div>${scene}</div></div>
    <div class="row-flex mt"><div class="grow"><div class="chips">${n.features.map((f) => `<span>${esc(f)}</span>`).join('')}</div>
      ${pv.newBuildings.length ? `<div class="pv-new">${pv.newBuildings.map((b) => `<span class="pv-b">${buildingIcon(b, 'pv-ico')}<b>${esc(BUILDINGS[b].name)}</b></span>`).join('')}</div>` : ''}
      <div class="meta mt">Unlocks ${pv.newPlots} plots${pv.newBuildings.length ? ', including the structures above' : ''}. ${pv.levelsToGo} Magma Core level${pv.levelsToGo === 1 ? '' : 's'} to go.</div></div>
      <button class="btn" data-act="closemodal-selob">Upgrade Magma Core</button></div>`;
}

// ---------------- Quests ----------------
export function questsView(s: GameState, ui: UiState): string {
  const ch = P.currentChapter(s);
  const chapter = ch ? `<div class="card"><h3>Chapter ${ch.n}: ${esc(ch.title)}</h3>${ch.lore ? `<p class="lore">${esc(ch.lore)}</p>` : ''}
    ${ch.quests.map((q) => { const [a, b] = P.questProgress(s, q); const claimed = s.quests.claimed.includes(q.id); const done = a >= b;
      return `<div class="quest ${claimed ? 'claimed' : done ? 'ready' : ''}"><div class="grow"><b>${esc(q.text)}</b><div class="bar"><div style="width:${(a / b) * 100}%"></div></div>${chips(q.reward)}</div>
        <span class="meta">${fmtNum(a)}/${fmtNum(b)}</span><button class="btn sm${tutClass(ui, s, `quest-${q.id}`)}" data-act="claimquest" data-v="${q.id}" ${done && !claimed ? '' : 'disabled'}>${claimed ? '✓' : 'Claim'}</button>${done && !claimed ? dot(1) : ''}</div>`; }).join('')}
    <div class="quest chest ${P.chapterChestReady(s) ? 'ready' : ''}"><div class="grow"><b>📦 Chapter Chest</b>${chips(ch.chest)}</div><button class="btn sm glow" data-act="chapterchest" ${P.chapterChestReady(s) ? '' : 'disabled'}>Open</button></div></div>`
    : `<div class="card"><h3>All chapters complete</h3><p class="meta">More chapters arrive with new seasons.</p></div>`;
  const dp = P.dailyPoints(s);
  const daily = `<div class="card"><h3>Daily Quests · resets in <span data-until="${(dayIndex(s.now) + 1) * 86400000}">${fmtTime(((dayIndex(s.now) + 1) * 86400000 - s.now) / 1000)}</span></h3>
    <div class="milestones">${DAILY_MILESTONES.map((m, i) => { const ok = dp >= m.points, c = s.daily.milestonesClaimed.includes(i);
      return `<button class="milestone ${ok && !c ? 'ready' : ''} ${c ? 'claimed' : ''}" data-act="dailymilestone" data-v="${i}" ${ok && !c ? '' : 'disabled'}><b>${m.points}</b><span>${grantLabel(m.reward[0])}</span></button>`; }).join('')}</div>
    <div class="bar mt"><div style="width:${dp}%"></div></div>
    ${DAILY_QUESTS.map((q) => { const p = P.dailyProgress(s, q.id), c = s.daily.claimed.includes(q.id);
      return `<div class="quest ${c ? 'claimed' : p >= q.count ? 'ready' : ''}"><div class="grow"><b>${esc(q.text)}</b> <span class="meta">+${q.points} activity</span></div><span class="meta">${p}/${q.count}</span>
        <button class="btn sm" data-act="claimdaily" data-v="${q.id}" ${p >= q.count && !c ? '' : 'disabled'}>${c ? '✓' : 'Claim'}</button></div>`; }).join('')}</div>`;
  const nd = P.nextLoginDay(s);
  const login = `<div class="card"><h3>Login Streak · Day ${P.loginClaimable(s) ? nd + 1 : s.login.streak} of 7</h3><p class="meta">Miss a day and the streak resets.</p>
    <div class="login-row">${LOGIN_REWARDS.map((g, i) => { const claimedToday = !P.loginClaimable(s) && i < s.login.streak; const today = P.loginClaimable(s) && i === nd;
      return `<div class="login-day ${today ? 'today' : ''} ${claimedToday || (P.loginClaimable(s) && i < nd) ? 'claimed' : ''} ${i === 6 ? 'big' : ''}"><b>Day ${i + 1}</b><span>${g.map(grantLabel).join(' + ')}</span></div>`; }).join('')}</div>
    <button class="btn glow mt" data-act="claimlogin" ${P.loginClaimable(s) ? '' : 'disabled'}>${P.loginClaimable(s) ? `Claim Day ${nd + 1}` : 'Come back tomorrow'}</button></div>`;
  const chest = `<div class="card"><h3>Free Supply Drop</h3><div class="row-flex"><span class="grow">${chips(P.supplyChestContents(s))}</span>
    ${P.supplyChestReady(s) ? '<button class="btn glow" data-act="supply">Open free chest</button>' : `<span class="meta">Next in <b data-until="${s.chests.supplyReadyAt}">${fmtTime((s.chests.supplyReadyAt - s.now) / 1000)}</b></span>`}</div></div>`;
  const mail = pendingMail(s).map((m) => `<div class="quest ready"><div class="grow"><b>✉ ${esc(m.title)}</b><div class="meta">${linkCoords(m.body)}</div>${chips(m.grants)}</div><button class="btn sm glow" data-act="claimmail" data-v="${esc(m.id)}">Claim</button></div>`).join('');
  return pane(ui, 'Quests & Rewards', 'Chapters, daily tasks and streak rewards.', `${mail ? `<div class="card"><h3>Mailbox</h3>${mail}</div>` : ''}
    <div class="two-col"><div>${chapter}${daily}</div><div>${login}${chest}</div></div>`);
}

// ---------------- Events ----------------
export function eventsView(s: GameState, ui: UiState): string {
  const evs = P.eventWindows(s).map((w) => {
    const pts = Math.floor(s.events.points[w.key] ?? 0);
    const claimed = s.events.claimed[w.key] ?? [];
    return `<div class="tile-card event ${w.active ? 'live' : ''}"><h4>${esc(w.def.name)} ${w.active ? '<span class="tag live">LIVE</span>' : '<span class="tag">SOON</span>'}</h4>
      <div class="meta">${esc(w.def.blurb)}</div><div class="meta">${esc(w.def.scoring)}</div>
      <div class="meta">${w.active ? 'Ends' : 'Starts'} in <b data-until="${w.active ? w.endAt : w.startAt}">${fmtTime(((w.active ? w.endAt : w.startAt) - s.now) / 1000)}</b> · Your points: <b>${fmtNum(pts)}</b></div>
      ${w.def.tiers.map((t, i) => `<div class="quest ${claimed.includes(i) ? 'claimed' : pts >= t.points ? 'ready' : ''}"><div class="grow"><b>${fmtNum(t.points)} pts</b>${chips(t.reward)}</div>
        <button class="btn sm" data-act="eventclaim" data-v="${w.def.id}" data-i="${i}" ${w.active && pts >= t.points && !claimed.includes(i) ? '' : 'disabled'}>${claimed.includes(i) ? '✓' : 'Claim'}</button></div>`).join('')}</div>`;
  }).join('');
  const bounties = A.activeBounties(s).map((b) => {
    const done = s.bounties.done.includes(b.id);
    const ep = armyPower(b.enemy, { tier: b.tier, attackPct: 0, defensePct: 0, hpPct: 0 });
    const resetAt = (A.bountyWindow(s, b.window) + 1) * (b.window === '8h' ? 8 * 3600000 : 86400000);
    return `<div class="tile-card ${done ? 'claimed' : ''}"><h4>${esc(b.name)} <span class="tag">${b.window}</span></h4><div class="meta">Enemy power ${fmtNum(ep)} · ⚡${b.stamina}</div>${chips(b.reward)}
      <div class="meta">Rotates in <b data-until="${resetAt}">${fmtTime((resetAt - s.now) / 1000)}</b></div>
      <button class="btn sm" data-act="bounty" data-v="${b.id}" ${done ? 'disabled' : ''}>${done ? '✓ Done' : 'Hunt'}</button></div>`;
  }).join('');
  const th = E.thermal(s), sg = E.surgeAt(s);
  return pane(ui, `Events`, `Timed events, bounties and the next surge.`, `
    <div class="card"><h3>Thermal Forecast</h3><div class="meta">${sg ? `${esc(sg.name)} ${sg.active ? 'ACTIVE' : 'incoming'} — demand ×${sg.intensity.toFixed(2)}` : `Next surge in ${fmtTime((E.nextSurgeStart(s) - s.now) / 1000)}`}. Current heat ${th.heat} vs demand ${th.demand}. Surges come every 6h and grow stronger — keep your Magma Core, furnaces and Thermal Weave research ahead of them.</div></div>
    <h3 class="sect">Server Events</h3><div class="grid">${battleCard(s)}${evs}</div>
    <h3 class="sect">Bounty Board · 8h & 24h rotations</h3><div class="grid">${bounties}</div>${reportCard(s)}`);
}

// ---------------- Expedition ----------------
export function expeditionView(s: GameState, _ui: UiState): string { return expeditionScreen(s, 'base'); }

function reportCard(s: GameState) {
  const r = s.reports?.[0];
  if (!r) return '';
  return `<div class="card mt"><h3>Last battle · ${linkCoords(r.title)}</h3><div class="report"><div class="${r.won ? 'win' : 'loss'}">${r.won ? 'VICTORY' : 'DEFEAT'} in ${r.battle.rounds.length} rounds · power ${fmtNum(r.battle.attackerPower)} vs ${fmtNum(r.battle.defenderPower)}</div></div><button class="btn sm mt" data-act="reportview" data-v="${r.id}">Read report</button></div>`;
}

// ---------------- Heroes ----------------
/** Recharge Searchlight: battery items from inventory, the Instant Crystal Refill, and the supply-pack shortcut. */
function batteryModal(s: GameState): string {
  const cap = E.chargeCap(s), c = Math.floor(s.charge), tm = E.chargeTimers(s), ref = E.refillInfo(s);
  const pct = Math.min(100, (s.charge / cap) * 100);
  const item = (ico: string, name: string, gain: string, owned: string, btn: string) => `<div class="cp-item"><span class="cp-ico" aria-hidden="true">${ico}</span>
    <span class="cp-txt"><b>${name}</b><small>${gain}</small><em>${owned}</em></span>${btn}</div>`;
  const use = (kind: 'cell' | 'pack', n: number) => `<button class="btn" data-act="usebattery" data-v="${kind}" ${n > 0 ? '' : 'disabled'}>Use</button>`;
  const refillBtn = ref.cost == null
    ? '<button class="btn" disabled>Used up</button>'
    : `<button class="btn glow" data-act="crystalrefill" ${s.gems >= ref.cost ? '' : 'disabled'}>${CRY}${ref.cost}</button>`;
  return `<div class="batt-prompt charge">
    <div class="cp-head"><div class="bp-cell" aria-hidden="true"><i style="height:${pct.toFixed(0)}%"></i></div>
      <div><h2>Recharge Searchlight</h2><div class="cp-amount"><b>${c}</b>/${cap} <span>Charge</span></div>
      <div class="cp-bar"><i style="width:${pct.toFixed(1)}%"></i></div>
      <p class="cp-timer">${s.charge > cap ? `Over the cap · +1 regen resumes below ${cap}` : s.charge >= cap ? 'Fully charged' : `+1 in <b>${fmtClock(tm.next)}</b> · Full in <b>${fmtEta(tm.full)}</b>`}</p></div></div>
    <p class="cp-costs">Scan <b>${E.SCAN_COST}</b> · SWEEP <b>${E.SWEEP_COST}</b> · +1 Charge every ${E.CHARGE_REGEN_SEC / 60} min</p>
    <div class="cp-list">
      ${item('🔋', 'Small Battery Cell', `+${E.CELL_CHARGE} Charge`, `Owned ×${s.batteryCells}`, use('cell', s.batteryCells))}
      ${item('<span class="cp-heavy">🔋</span>', 'Heavy Battery Pack', `+${E.HEAVY_CHARGE} Charge`, `Owned ×${s.batteryPacks}`, use('pack', s.batteryPacks))}
      ${item(`<span class="cp-cry">${CRY}</span>`, 'Instant Crystal Refill', `+${E.REFILL_CHARGE} Charge`, `Refills today ${ref.used}/${E.REFILL_COSTS.length}${ref.cost != null && ref.used ? ' · price rises each refill' : ' · resets 00:00 UTC'}`, refillBtn)}
    </div>
    <button class="btn ghost mt cp-store" data-act="gotostore" data-v="batteries">Battery Supply Packs</button></div>`;
}

export function heroesView(s: GameState, ui: UiState): string {
  const tut = !s.tutorial.done && P.TUTORIAL[s.tutorial.step]?.target === 'recruit-silver';
  return heroesScreen(s, ui.selectedHero, !!ui.heroDetail, tut);
}

/** Sonar Beacon drawer: the Relic Key recruitment that used to sit on top of the hero screen. */
function beaconModal(s: GameState, ui: UiState) {
  const odds = (k: 'silver' | 'gold') => `${Math.round(KEY_ODDS[k].rare * 1000) / 10}% Rare · ${Math.round(KEY_ODDS[k].epic * 1000) / 10}% Epic · ${Math.round(KEY_ODDS[k].mythic * 1000) / 10}% Mythic`;
  return `<div class="beacon"><h2>📡 Sonar Beacon</h2><p class="sub">Ping the abyss with Relic Keys to recruit new commanders. Published odds and pity below.</p>
    <div class="recruit-row">
      <div class="card key silver"><h3>Silver Relic Key · ${s.silverKeys}</h3><div class="meta">${odds('silver')}</div><div class="meta">Epic guaranteed every ${PITY.silverEpic} · ${s.pity.silverEpic}/${PITY.silverEpic}</div>
        <div class="row-flex mt"><button class="btn big${tutClass(ui, s, 'recruit-silver')}" data-act="recruit" data-v="silver" data-n="1" ${s.silverKeys ? '' : 'disabled'}>Recruit ×1</button><button class="btn big" data-act="recruit" data-v="silver" data-n="10" ${s.silverKeys >= 10 ? '' : 'disabled'}>×10</button>
        ${P.beaconFreeReady(s) ? '<button class="btn glow big" data-act="beaconfree">Free daily key</button>' : ''}</div></div>
      <div class="card key gold"><h3>Gold Relic Key · ${s.goldKeys}</h3><div class="meta">${odds('gold')}</div><div class="meta">Mythic guaranteed by pull ${PITY.goldMythic} · ${s.pity.goldMythic}/${PITY.goldMythic}</div>
        <div class="row-flex mt"><button class="btn glow big" data-act="recruit" data-v="gold" data-n="1" ${s.goldKeys ? '' : 'disabled'}>Recruit ×1</button><button class="btn glow big" data-act="recruit" data-v="gold" data-n="10" ${s.goldKeys >= 10 ? '' : 'disabled'}>×10</button>
        <button class="btn ghost big" data-act="gotostore" data-v="heroes">Get keys</button></div></div></div></div>`;
}

// ---------------- Sonar Radar (Intel) ----------------
const INTEL_ICON: Record<I.IntelKind, string> = { hunt: '🎯', rescue: '🛟', salvage: '⚓', kraken: '🐙' };
const intelPower = (c: I.IntelContact) => armyPower(c.enemy, { tier: c.tier, attackPct: 0, defensePct: 0, hpPct: 0 });
function intelStatus(c: I.IntelContact): { badge: string; cls: string } {
  if (c.status === 'ready') return { badge: 'CLAIM REWARD', cls: 'ready' };
  if (c.status === 'done') return { badge: 'COMPLETE', cls: 'done' };
  if (c.status === 'active') return { badge: 'IN PROGRESS', cls: 'active' };
  return { badge: c.seen ? 'LOCATED' : 'NEW', cls: c.seen ? 'seen' : 'new' };
}
function intelAction(s: GameState, c: I.IntelContact, inModal: boolean): string {
  const m = c.marchId ? s.marches.find((x) => x.id === c.marchId) : undefined;
  if (c.status === 'ready') return `<button class="btn intel-claim" data-act="intelclaim" data-v="${c.id}">Claim Reward</button>`;
  if (c.status === 'done') return '<span class="intel-done">✓ Rewards claimed</span>';
  if (c.status === 'active') return `<div class="intel-eta">${m ? `Arrives in <b data-until="${m.arriveAt}">${fmtTime((m.arriveAt - s.now) / 1000)}</b>` : 'On the way'}</div>${inModal ? `<button class="btn ghost sm" data-act="intellocate" data-v="${c.id}">Track</button>` : ''}`;
  return inModal ? `<button class="btn sm" data-act="intellocate" data-v="${c.id}">${c.kind === 'kraken' ? 'Locate · Rally' : 'Locate · Dispatch'}</button>` : '';
}
function intelCard(s: GameState, c: I.IntelContact): string {
  const st = intelStatus(c);
  const meta = c.kind === 'hunt' || c.kind === 'kraken' ? `Lv ${c.level} · ⚔ ${fmtNum(intelPower(c))}${c.kind === 'kraken' ? ' · 4 allies join' : ''}` : `No battle · ${fmtTime(I.intelTravel(s, c))} away`;
  return `<div class="intel-card r-${c.rarity} st-${st.cls}">
    <div class="ic-top"><span class="ic-rarity">${I.RARITY_NAME[c.rarity]}</span><span class="ic-badge ${st.cls}">${st.badge}</span></div>
    <div class="ic-body"><div class="ic-art"><img src="${sprite(intelArt(c))}" alt="" draggable="false"></div>
      <div class="ic-txt"><small>${INTEL_ICON[c.kind]} ${I.KIND_NAME[c.kind]}</small><b>${esc(c.name)}</b><span class="meta">${meta}</span></div></div>
    ${chips(c.reward)}
    <div class="ic-act">${intelAction(s, c, true)}</div></div>`;
}
/** Sonar Radar: Radar Array level, refresh countdown, force refresh, and the contact cards. */
function radarModal(s: GameState): string {
  const it = s.intel, need = I.intelXpNeed(it.level), maxed = it.level >= I.INTEL_MAX_LEVEL;
  const cost = I.forceRefreshCost(s);
  const refresh = cost.beacon
    ? `<button class="btn" data-act="intelrefresh">Refresh now · 1 Sonar Beacon <small>(×${it.beacons})</small></button>`
    : cost.gems == null ? '<button class="btn" disabled>No refreshes left today</button>'
      : `<button class="btn" data-act="intelrefresh" ${s.gems >= cost.gems ? '' : 'disabled'}>Refresh now · ${CRY}${cost.gems}</button>`;
  const order: Record<I.IntelStatus, number> = { ready: 0, active: 1, new: 2, done: 3 };
  const cards = [...it.contacts].sort((a, b) => order[a.status] - order[b.status]).map((c) => intelCard(s, c)).join('');
  return `<div class="radar-modal">
    <div class="rm-head"><div class="rm-dish" aria-hidden="true"><i></i></div>
      <div class="rm-title"><h2>Sonar Radar</h2><div class="rm-level"><span class="rm-lv">Radar Array Lv. ${it.level}</span>${maxed ? '<small>Max level</small>' : `<small>${it.xp}/${need} dispatches to Lv. ${it.level + 1}</small>`}</div>
        <div class="rm-xp"><i style="width:${maxed ? 100 : (it.xp / need) * 100}%"></i></div></div></div>
    <div class="rm-refresh"><span>Fresh contacts in <b data-until="${I.nextIntelRefresh(s)}">${fmtTime((I.nextIntelRefresh(s) - s.now) / 1000)}</b></span>${refresh}</div>
    <p class="rm-note">Locating a contact costs no Searchlight Charge: tap one to pan the map to it and dispatch a sub. ${it.contacts.length} contacts on the scope · ${it.done} dispatches completed.</p>
    <div class="intel-grid">${cards || '<p class="meta">The scope is quiet. Fresh contacts arrive with the next refresh.</p>'}</div></div>`;
}
/** Map side panel for a selected Intel contact. */
function intelDetail(s: GameState, ui: UiState, c: I.IntelContact): string {
  const st = intelStatus(c);
  const combat = c.kind === 'hunt' || c.kind === 'kraken';
  const head = `<div class="card intel-detail r-${c.rarity}"><div class="ic-top"><span class="ic-rarity">${I.RARITY_NAME[c.rarity]}</span><span class="ic-badge ${st.cls}">${st.badge}</span></div>
    <div class="row-flex"><img src="${sprite(intelArt(c))}" style="width:72px;height:72px;object-fit:contain" alt=""><div><h3>${esc(c.name)}</h3><div class="meta">${INTEL_ICON[c.kind]} ${I.KIND_NAME[c.kind]}${combat ? ` · Lv ${c.level}` : ''}</div></div></div>
    <p class="meta">${esc(c.blurb)}</p>
    <dl class="kv">${combat ? `<dt>Power</dt><dd>⚔ ${fmtNum(intelPower(c))}</dd>` : '<dt>Battle</dt><dd>None</dd>'}<dt>Travel</dt><dd>${fmtTime(I.intelTravel(s, c))}</dd><dt>Charge</dt><dd>0 · radar fix</dd>${c.kind === 'kraken' ? '<dt>Rally</dt><dd>4 covenant allies join your Rally Vessel</dd>' : ''}</dl>
    ${chips(c.reward)}<div class="ic-act mt">${intelAction(s, c, false)}</div></div>`;
  return head + (c.status === 'new' ? `<div class="card mt">${marchComposer(s, ui, { act: 'inteldispatch', target: c.id, travel: I.intelBaseTravel(s, c), label: c.kind === 'kraken' ? 'Start Rally · free' : 'Dispatch · free', rally: c.kind === 'kraken', reason: c.kind === 'kraken' && !inCovenant(s) ? 'Join a Covenant to lead Kraken rallies' : undefined })}</div>` : '');
}

const monsterPower = (b: (typeof SEA_MONSTERS)[number]) => armyPower(b.enemy, { tier: b.tier, attackPct: 0, defensePct: 0, hpPct: 0 });
/** Leviathan / Kraken sheet: a hunt costs its Searchlight Charge; a Kraken is a 5-minute covenant rally. */
function monsterDetail(s: GameState, ui: UiState, b: (typeof SEA_MONSTERS)[number], spawnId?: string): string {
  const travel = b.rally ? 60 + b.level * 5 : 30 + b.level * 8;
  return `<div class="card md-head"><div class="row-flex"><img class="md-art" src="${sprite(monsterArt(b))}" alt=""><div><h3>${esc(b.name)}</h3><div class="meta">${b.rally ? 'Trench Kraken · Covenant rally' : 'Trench Leviathan'} · Lv ${b.level}</div></div></div>
    <dl class="kv"><dt>Power</dt><dd>⚔ ${fmtNum(monsterPower(b))}</dd><dt>Charge</dt><dd>⚡ ${b.stamina}</dd>${b.rally ? '<dt>Rally</dt><dd>Gathers 5:00 · members join with Rally Vessels</dd>' : ''}</dl>${chips(b.reward)}</div>
    <div class="card mt">${marchComposer(s, ui, { act: 'monster', target: spawnId ? `${b.id}:${spawnId}` : b.id, charge: b.stamina, travel, label: b.rally ? '📯 Start Rally' : '🎯 Hunt', rally: b.rally, enemyPower: b.rally ? undefined : monsterPower(b), reason: b.rally && !inCovenant(s) ? 'Join a Covenant to lead Kraken rallies' : undefined })}</div>`;
}

export function mapView(s: GameState, ui: UiState): string {
  const w = s.world;
  const skin = SKIN_BY_ID[s.skins.equipped];
  const homeColor = skin?.palette?.accent ?? E.domeTier(s).palette.accent;
  const color = (o: string) => (o === 'player' ? w.playerAlliance.color : w.alliances.find((a) => a.id === o)?.color);
  const tagOf = (o: string) => (o === 'player' ? (s.covenant?.id ? s.covenant.tag : '') : w.alliances.find((a) => a.id === o)?.tag ?? '');
  const sea = !seaGate.mod ? '<div class="seamap map-loading" role="status"><span class="btn-spin" aria-hidden="true"></span>Charting the trench…</div>' : seaGate.mod.seaMapHtml(s, { selectedTile: ui.selectedTile, homeColor, ownerColor: (o) => color(o), ownerTag: (o) => (tagOf(o) ? `[${tagOf(o)}]` : ''), intelAlerts: I.intelAlerts(s), relocating: ui.relocating });
  const placeBar = ui.relocating ? `<div class="tp-banner" role="status"><span><b>Exact Teleport</b><small>Tap the seabed to place your dome, or tap the coordinates to type X, Y.</small></span><button class="btn sm ghost" data-act="tpmode" data-v="">Cancel</button></div>` : '';
  const monsters = SEA_MONSTERS.map((b) => `<button class="hunt-row${b.rally ? ' kraken' : ''}" data-act="locatemonster" data-v="${b.id}"><img src="${sprite(monsterArt(b))}" alt="">
    <span class="grow"><b>${esc(b.name)}</b><small>${b.rally ? 'Kraken rally' : 'Leviathan'} · Lv ${b.level} · ⚔ ${fmtNum(monsterPower(b))}</small></span><span class="hunt-cost">⚡${b.stamina}</span></button>`).join('');
  const t = ui.selectedTile ? tileById(w, ui.selectedTile) : null;
  const pickedIntel = ui.selectedTile?.startsWith('intel:') ? I.contactById(s, ui.selectedTile.slice(6)) : undefined;
  const pickedMonster = ui.selectedTile?.startsWith('monster:') ? SEA_MONSTERS.find((b) => b.id === ui.selectedTile!.split(':')[1]) : undefined;
  const pickedNode = ui.selectedTile?.startsWith('node:') ? nodeById(s, ui.selectedTile.slice(5)) : undefined;
  const pickedSpot = parseSpot(ui.selectedTile);
  const pickedDome = ui.selectedTile?.startsWith('wd:') ? Wd.domeById(s, ui.selectedTile.slice(3)) : undefined;
  const pickedReal = ui.selectedTile?.startsWith('rd:') ? s.sector?.domes.find((d) => `rd:${d.id}` === ui.selectedTile) : undefined;
  let detail = '';
  if (pickedReal) detail = `<div class="card"><h3>${pickedReal.tag ? `[${esc(pickedReal.tag)}] ` : ''}${esc(pickedReal.name)}</h3><dl class="kv"><dt>Coordinates</dt><dd>(${pickedReal.X}, ${pickedReal.Y})</dd><dt>Commander</dt><dd>Another commander's dome</dd></dl><p class="meta">Scout or raid commanders from the Raids screen.</p><button class="btn sm ghost" data-act="tab" data-v="raids">Open Raids</button></div>`;
  else if (pickedDome) detail = wardenDomeCard(s, ui, pickedDome);
  else if (pickedIntel) detail = intelDetail(s, ui, pickedIntel);
  else if (pickedMonster) detail = monsterDetail(s, ui, pickedMonster, ui.selectedTile!.split(':')[2]);
  else if (pickedNode) detail = nodeDetail(s, ui, pickedNode.id);
  else if (pickedSpot) detail = spotCard(s, pickedSpot.X, pickedSpot.Y, ui.relocating);
  else if (t?.kind === 'citadel') detail = citadelDrawer(s, ui);
  else if (t) {
    const at = toCoord(tilePos(t).x, tilePos(t).y);
    const tv = t.kind === 'rival' ? G.tileVeil(s, t) : null;
    const chk = tv ? { ok: false, reason: G.VEIL_BOUNCE } : canAttackTile(w, t);
    const owner = t.owner === 'player' ? (s.covenant?.id ? `[${tagOf('player')}] ${s.covenant.name}` : 'You · no Covenant') : t.owner === 'neutral' ? 'Feral garrison' : `[${w.alliances.find((a) => a.id === t.owner)!.tag}]`;
    detail = `<div class="card">${t.kind === 'home' ? `<h3 class="home-h">${nameplateHtml(s)}<button class="btn sm ghost" data-act="profile">Customize</button></h3>${Wd.isPredator(s) ? `<p class="wd-state pred">${predatorIcon}<span><b>${Wd.PREDATOR_TITLE}</b><small>You raided far weaker domes three times in 72 hours. Wardens hunt you harder until the flag fades.</small></span></p>` : ''}` : `<h3>${esc(t.name)}${t.level ? ` · Lv ${t.level}` : ''}</h3>`}${t.kind === 'home' ? lordTitleHtml(s) : ''}<dl class="kv"><dt>Coordinates</dt><dd>(${at.X}, ${at.Y})</dd><dt>Holder</dt><dd>${esc(owner)}</dd>
      ${t.kind === 'home' ? `<dt>Commander</dt><dd>${esc(s.commander)}</dd><dt>Dome</dt><dd>${esc(E.domeTier(s).name)}</dd><dt>Skin</dt><dd>${esc(skin?.name ?? 'Standard')}</dd>` : `<dt>Garrison</dt><dd>${squadSize(t.garrison)} · ⚔ ${fmtNum(armyPower(t.garrison, { tier: t.garrisonTier, attackPct: 0, defensePct: 0, hpPct: 0 }))}</dd>`}
      ${RESOURCE_IDS.filter((r) => t.income[r]).map((r) => `<dt>${RESOURCES[r].short}</dt><dd>+${fmtNum(t.income[r]!)}/h</dd>`).join('')}</dl>${tv ? veilRivalRow(s, tv.until) : ''}</div>
      ${t.kind === 'home' ? breachHomeCard(s) : ''}${t.kind === 'home' ? veilHomeCard(s) : ''}
      ${t.kind === 'home' ? teleportCard(s, ui.relocating) : ''}
      ${t.kind === 'home' || t.kind === 'trench' ? '' : `<div class="card mt">${marchComposer(s, ui, { act: 'attacktile', target: t.id, reason: chk.ok ? undefined : chk.reason, charge: A.ASSAULT_CHARGE, travel: travelSeconds(w, t), label: '⚔ Assault' })}</div>`}`;
  }
  const close = `<button class="bs-close" data-act="seltile" data-v="" aria-label="Close">✕</button>`;
  const tileSheet = ui.selectedTile && detail ? `<section class="bsheet map-sheet" aria-label="Target">${close}<div class="bs-body" data-keep="sheet">${detail}</div></section>` : '';
  const panel = (title: string, sub: string, body: string) => `<div class="sheet-scrim" data-act="mappanel" data-v="" aria-hidden="true"></div>
    <section class="bsheet map-sheet" aria-label="${esc(title)}"><header class="bs-head"><div class="bs-title"><h3>${title}</h3><span class="meta">${sub}</span></div><button class="bs-close" data-act="mappanel" data-v="" aria-label="Close">✕</button></header>
    <div class="bs-body" data-keep="sheet">${body}</div></section>`;
  const panels = ui.mapPanel === 'hunts' ? panel('Leviathans & Kraken Rallies', `Hunts cost Searchlight Charge · you have ⚡${Math.floor(s.charge)}`, `<div class="hunt-list">${monsters}</div>`)
    : ui.mapPanel === 'gather' ? panel('Resource Nodes', 'Kelp Groves, Gas Vents and Ore Veins · no battle, no Charge', nodeList(s)) : '';
  const unread = unreadReports(s);
  return `<div class="map-screen">${sea}
    <div class="map-float r">
      <button class="city-btn" data-act="mappanel" data-v="gather" title="Resource nodes: gather Kelp, Gas and Ore"><span aria-hidden="true">⛏</span><small>Gather</small></button>
      <button class="city-btn" data-act="mappanel" data-v="hunts" title="Leviathans & Trench Kraken rallies"><span aria-hidden="true">🐙</span><small>Hunts</small></button>
      <button class="city-btn" data-act="reports" title="Combat reports"><span aria-hidden="true">📜</span><small>Reports</small>${unread ? `<i class="dot">${unread > 9 ? '9+' : unread}</i>` : ''}</button>
      <button class="city-btn" data-act="tab" data-v="raids" title="Raid other commanders"><span aria-hidden="true">🗡</span><small>Raids</small></button>
    </div>
    ${placeBar}${tileSheet}${panels}
  </div>`;
}

// ---------------- Covenant & leaderboards ----------------
/** Leaderboards and the Arena: two cards, shown under the Covenant hub's Rankings and Arena tabs. */
function rankingsHtml(s: GameState, ui: UiState): { board: string; arena: string } {
  const you = { power: A.totalPower(s), obelisk: E.obeliskLevel(s), arena: s.arena.rating };
  const lb = leaderboard(s, ui.board, you);
  const fmtV = (v: number) => (ui.board === 'obelisk' ? `Lv ${v}` : fmtNum(v));
  const rows = lb.rows.slice(0, 10).concat(lb.yourRank > 10 ? [lb.rows[lb.yourRank - 1]] : []);
  const live = ui.net?.boards[ui.board];
  const liveTable = live ? `<table class="board">${live.rows.slice(0, 10).concat(live.you && live.you.rank > 10 ? [live.you] : []).map((r) => `<tr class="${r.you ? 'you' : ''}"><td>#${r.rank}</td><td>${esc(r.name)}${r.you ? ' (you)' : ''}</td><td></td><td>${fmtV(r.value)}</td></tr>`).join('') || '<tr><td class="meta">No ranked players yet</td></tr>'}</table>
      <div class="meta mt">Live server ranking${live.you ? ` · your rank <b>#${live.you.rank}</b>` : ''}</div>` : '';
  const opps = A.arenaOpponents(s);
  return { board: `<div class="card"><h3>Leaderboards</h3>
      <div class="store-cats">${(['power', 'obelisk', 'arena'] as Board[]).map((b) => `<button data-act="board" data-v="${b}" class="${ui.board === b ? 'active' : ''}">${b === 'power' ? 'Global Power' : b === 'obelisk' ? 'Magma Core Level' : 'Arena Rating'}</button>`).join('')}</div>
      ${liveTable || `<table class="board">${rows.map((r) => `<tr class="${(r as { you?: boolean }).you ? 'you' : ''}"><td>#${r.rank}</td><td>${esc(r.name)}</td><td>${r.covenant ? `[${r.covenant}]` : ''}</td><td>${fmtV(r.value)}</td></tr>`).join('')}</table>
      <div class="meta mt">Your rank: <b>#${lb.yourRank}</b>${lb.nextGap ? ` · ${fmtV(lb.nextGap)} more to pass #${lb.yourRank - 1}` : ''}</div>`}</div>`,
    arena: `<div class="card"><h3>Arena · ${A.arenaAttemptsLeft(s)}/${A.ARENA_DAILY} attempts today</h3><p class="meta">Rating ${s.arena.rating}. Attempts reset daily.</p>
      ${opps.map((o, i) => `<div class="quest"><div class="grow"><b>${esc(o.name)}</b> <span class="meta">rating ${o.rating} · power ${fmtNum(o.power)}</span></div><button class="btn sm" data-act="arena" data-v="${i}" ${A.arenaAttemptsLeft(s) ? '' : 'disabled'}>Fight</button></div>`).join('')}
      ${reportCard(s)}</div>` };
}
export function covenantView(s: GameState, ui: UiState): string {
  const r = rankingsHtml(s, ui);
  if (ui.net) return pane(ui, 'Covenant & Rankings', '', `${realCovenantPanel(s, ui)}<div class="two-col"><div>${r.board}</div><div>${r.arena}</div></div>`);
  return covenantScreen(s, ui, r.board, r.arena);
}

/** Server mode: your real Covenant (or the list to join / found one) and chat. */
function realCovenantPanel(s: GameState, ui: UiState): string {
  const net = ui.net!, a = net.covenants;
  let left: string;
  if (!a) left = '<div class="card"><p class="meta">Loading Covenants…</p></div>';
  else if (a.mine) {
    const m = a.mine;
    left = `<div class="card"><h3>[${esc(m.tag)}] ${esc(m.name)} · ${m.members}/${m.max}</h3>${m.description ? `<p class="meta">${esc(m.description)}</p>` : ''}
      <table class="board">${m.roster.map((r) => `<tr class="${r.you ? 'you' : ''}"><td>${r.role === 'leader' ? crownIcon : r.role === 'officer' ? '★' : ''}</td><td>${esc(r.name)}${r.you ? ' (you)' : ''}</td><td>Lv ${r.obelisk}</td><td>${fmtNum(r.power)}</td></tr>`).join('')}</table>
      <p class="meta mt">Covenant members can't raid each other. Help timers still come from your crew.</p>
      <button class="btn sm ghost mt" data-act="netcovleave">Leave Covenant</button></div>`;
  } else {
    left = `<div class="card"><h3>Join a Covenant</h3>${a.open.map((g) => `<div class="quest"><div class="grow"><b>[${esc(g.tag)}] ${esc(g.name)}</b> <span class="meta">${g.members}/${g.max} members</span>${g.description ? `<div class="meta">${esc(g.description)}</div>` : ''}</div><button class="btn sm" data-act="netcovjoin" data-v="${g.id}">Join</button></div>`).join('') || '<p class="meta">No open Covenants yet: found the first one!</p>'}
      <h3 class="mt">Found a Covenant · 500 <i class="cry" aria-hidden="true"></i></h3>
      <div class="row-flex"><input class="txt grow" data-input="f-covname" maxlength="24" placeholder="Covenant name" value="${esc(ui.forms.covName)}"><input class="txt" style="width:80px" data-input="f-covtag" maxlength="4" placeholder="TAG" value="${esc(ui.forms.covTag)}"></div>
      <button class="btn mt" data-act="netcovcreate" ${s.gems < 500 ? 'disabled' : ''}>Found Covenant</button></div>`;
  }
  const c = net.chat;
  const canCovenant = !!a?.mine;
  // SYSTEM: game dispatches (raids, battle results, builds) rather than player chat.
  const sysMsgs = s.log.slice(0, 40).map((l) => `<div class="chat-msg sys"><div class="chat-head"><b>SYSTEM</b> <span class="meta">${new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div><div>${linkCoords(l.text)}</div></div>`).join('');
  const msgs = c.messages.map((m) => `<div class="chat-msg ${m.you ? 'you' : ''}"><div class="chat-head"><b>${esc(m.name)}</b>${m.tag ? ` <span class="meta">[${esc(m.tag)}]</span>` : ''} <span class="meta">${new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      ${m.you ? '' : `<span class="grow"></span><button class="link" data-act="chatreport" data-v="${m.id}" data-sender="${m.senderId}" title="Report">⚑</button><button class="link" data-act="chatblock" data-v="${m.senderId}" title="Block">🚫</button>`}</div><div class="chat-text">${linkCoords(m.text)}</div></div>`).join('') || '<p class="meta">No messages yet. Say hello!</p>';
  const chat = `<div class="card chat"><h3>Chat</h3><div class="store-cats"><button data-act="chatchan" data-v="world" class="${c.channel === 'world' ? 'active' : ''}">WORLD</button><button data-act="chatchan" data-v="alliance" class="${c.channel === 'alliance' ? 'active' : ''}" ${canCovenant ? '' : 'disabled'}>COVENANT</button><button data-act="chatchan" data-v="system" class="${c.channel === 'system' ? 'active' : ''}">SYSTEM</button></div>
    <div class="chat-log">${c.channel === 'system' ? sysMsgs : msgs}</div>
    ${c.channel === 'system' ? '<p class="meta mt">System dispatches from your dome. Read only.</p>' : `<div class="row-flex mt"><input class="txt grow" data-input="f-chat" maxlength="200" placeholder="Message (be kind — reports are reviewed)" value="${esc(ui.forms.chat)}"><button class="btn sm" data-act="chatsend">Send</button></div>`}</div>`;
  return `<p class="sub">Playing online as <b>${esc(s.commander)}</b>${s.alliance ? ` · [${esc(s.alliance.tag)}] ${esc(s.alliance.name)}` : ''} · change your name in ⚙ Settings.</p><div class="two-col">${left}${chat}</div>`;
}

// ---------------- Store ----------------
export function offerCard(s: GameState, o: ActiveOffer, store: StoreService) {
  void store;
  return `<div class="offer hot"><span class="tag badge">${o.valuePct}% VALUE!</span><h4>${esc(o.title)}</h4><p>${esc(o.subtitle)}</p>${chips(o.grants)}
    <div class="meta">Expires in <b data-until="${o.expiresAt}">${fmtTime((o.expiresAt - s.now) / 1000)}</b></div>
    <button class="btn" data-act="buyoffer" data-v="${o.id}">$${o.usd.toFixed(2)}</button></div>`;
}

function skuCard(s: GameState, sku: Sku, store: StoreService) {
  const rem = purchasesRemaining(s, sku);
  const grants = skuGrants(s, sku);
  const vp = sku.price.kind === 'real' ? valuePct(grants, sku.price.usd) : 0;
  return `<div class="offer">${sku.badge || vp >= 300 ? `<span class="tag badge">${esc(sku.badge ?? `${vp}% VALUE`)}</span>` : ''}<h4>${esc(sku.name)}</h4><p>${esc(sku.description)}</p>${chips(grants)}
    ${sku.random && s.compliance.showOdds ? '<button class="linkbtn" data-act="odds">View odds</button>' : ''}
    ${sku.limit ? `<div class="meta">${rem ? `${rem} of ${sku.limit.count} left` : 'Sold out'} ${({ daily: 'today', weekly: 'this week', season: 'this season', lifetime: '· one-time purchase' } as Record<string, string>)[sku.limit.window] ?? ''}</div>` : ''}
    <button class="btn ${sku.price.kind !== 'real' ? 'glow' : ''}" data-act="buy" data-v="${sku.sku}" ${rem > 0 ? '' : 'disabled'}>${priceHtml(store.displayPrice(sku))}</button></div>`;
}

/** Links to the legal pages (static files in public/legal). They open outside the game so play is not interrupted. */
export function legalLinks(lead = ''): string {
  const a = (file: string, label: string) => `<a href="/legal/${file}" target="_blank" rel="noopener">${label}</a>`;
  return `<p class="legal-links">${lead ? `<span>${lead}</span> ` : ''}<span class="ll-row">${a('terms.html', 'Terms of Service')}${a('purchases.html', 'Purchases and Refunds')}${a('privacy.html', 'Privacy Policy')}${a('conduct.html', 'Community Rules')}</span></p>`;
}

export function storeView(s: GameState, ui: UiState, store: StoreService): string {
  const lvl = vipLevel(s.vipPoints), perks = vipPerks(s), nxt = nextVipTier(s.vipPoints);
  const cats: { id: StoreCategory | 'all'; n: string }[] = [
    { id: 'featured', n: 'Featured' }, { id: 'offers', n: 'Limited' }, { id: 'vip', n: 'VIP' }, { id: 'builder', n: 'Builder' }, { id: 'monthly', n: 'Supply Cards' },
    { id: 'pass', n: 'Relic Pass' }, { id: 'skins', n: 'Dome Skins' }, { id: 'veils', n: 'Ghost Veil' }, { id: 'heroes', n: 'Heroes' }, { id: 'speedups', n: 'Speed-ups' }, { id: 'batteries', n: '🔋 Batteries' }, { id: 'gems', n: 'Crystals' }, { id: 'all', n: 'All' },
  ];
  const show = (c: StoreCategory) => ui.storeCat === 'all' || ui.storeCat === c;
  const offers = activeOffers(s);
  const skus = store.listOffers(s).filter((x) => show(x.category) && x.category !== 'skins' && x.category !== 'veils');
  const pl = passLevel(s.seasonPass.xp);
  const vipCard = `<div class="card"><h3>VIP ${lvl}${lvl < 12 ? ` → ${lvl + 1}` : ' · MAX'}</h3>
    <div class="row-flex"><div class="bar grow"><div style="width:${nxt ? Math.min(100, ((s.vipPoints - VIP_TIERS[lvl].pointsRequired) / (nxt.pointsRequired - VIP_TIERS[lvl].pointsRequired)) * 100) : 100}%"></div></div><span class="meta">${fmtNum(s.vipPoints)}${nxt ? `/${fmtNum(nxt.pointsRequired)}` : ''}</span></div>
    <div class="meta mt">${[perks.buildSpeedPct ? `Build +${perks.buildSpeedPct}%` : '', perks.researchSpeedPct ? `Research +${perks.researchSpeedPct}%` : '', perks.trainSpeedPct ? `Commission +${perks.trainSpeedPct}%` : '', perks.productionPct ? `Production +${perks.productionPct}%` : '', perks.troopAttackPct ? `ATK +${perks.troopAttackPct}%` : '', perks.freeFinishMinutes ? `Free finish ≤${perks.freeFinishMinutes}m` : '', perks.extraMarches ? `+${perks.extraMarches} fleet slot${perks.extraMarches > 1 ? 's' : ''}` : '', perks.staminaCapBonus ? `+${perks.staminaCapBonus} Searchlight Charge cap` : '', perks.autoGatherPerHour ? `Auto-gather ${fmtNum(perks.autoGatherPerHour)}/h` : '', perks.autoClaimIdle ? 'Auto-collect' : ''].filter(Boolean).join(' · ') || 'No perks yet: real-money purchases earn VIP points.'}</div>
    ${nxt ? `<div class="meta">Next: ${nxt.autoGatherPerHour && !perks.autoGatherPerHour ? '<b>Auto-gather drones</b> · ' : ''}${nxt.extraMarches > perks.extraMarches ? '<b>+1 march queue</b> · ' : ''}build +${nxt.buildSpeedPct}%, free finish ≤${nxt.freeFinishMinutes}m</div>` : ''}
    <details class="mt"><summary class="meta">All 12 VIP tiers</summary><table class="board">${VIP_TIERS.slice(1).map((t) => `<tr class="${t.level === lvl ? 'you' : ''}"><td>VIP ${t.level}</td><td>${fmtNum(t.pointsRequired)} pts</td><td>+${t.buildSpeedPct}% build</td><td>+${t.extraMarches} march</td><td>${t.autoGatherPerHour ? fmtNum(t.autoGatherPerHour) + '/h' : '—'}</td></tr>`).join('')}</table></details></div>`;
  const cards = (['basic', 'elite'] as const).map((t) => A.cardActive(s, t) ? `<div class="card"><h3>${t === 'elite' ? 'Elite ' : ''}Supply Card</h3><div class="meta">${Math.ceil((s.monthlyCards[t].until - s.now) / 86400000)} days left</div>${A.canClaimCard(s, t) ? `<button class="btn sm glow mt" data-act="claimcard" data-v="${t}">Claim today</button>` : '<div class="meta">Claimed today</div>'}</div>` : '').join('');
  const pass = show('pass') ? `<div class="card mt"><h3>Season Relic Pass · S${s.seasonPass.season} ${s.seasonPass.premium ? '<span class="tag badge">PREMIUM</span>' : ''}</h3>
    <div class="row-flex"><b>Lv ${pl}/${PASS_LEVELS}</b><div class="bar grow"><div style="width:${pl >= PASS_LEVELS ? 100 : s.seasonPass.xp % XP_PER_LEVEL}%"></div></div><span class="meta">ends in ${fmtTime((s.seasonPass.startedAt + 30 * 86400000 - s.now) / 1000)}</span></div>
    <div class="pass-track mt">${PASS_TRACK.map((p) => { const r = pl >= p.level, cf = s.seasonPass.claimedFree.includes(p.level), cp = s.seasonPass.claimedPremium.includes(p.level); const skin = p.premium.some((g) => g.type === 'skin');
      return `<div class="pass-lv ${r ? 'reached' : ''} ${skin ? 'skin' : ''}"><b>Lv ${p.level}</b><span>${p.free.map(grantLabel).join(', ')}</span><button class="btn sm ghost" data-act="passclaim" data-v="${p.level}" data-track="free" ${r && !cf ? '' : 'disabled'}>${cf ? '✓' : 'Free'}</button>
        <span class="prem">${p.premium.map(grantLabel).join(', ')}</span><button class="btn sm" data-act="passclaim" data-v="${p.level}" data-track="premium" ${r && !cp && s.seasonPass.premium ? '' : 'disabled'}>${cp ? '✓' : s.seasonPass.premium ? 'Claim' : 'Locked'}</button></div>`; }).join('')}</div></div>` : '';
  const skins = show('skins') ? `<h3 class="sect">Dome Skins · visible in base & on the world map</h3><div class="grid">${DOME_SKINS.filter((sk) => sk.source !== 'exclusive' || s.skins.owned.includes(sk.id)).map((sk) => {
    const owned = s.skins.owned.includes(sk.id), eq = s.skins.equipped === sk.id;
    const pal = { ...E.domeTier(s).palette, ...(sk.palette ?? {}) };
    const sw = `<div class="swatch" style="--f:${pal.frame};--fh:${pal.frameHi};--g:${pal.glass};--l:${pal.light}"><span></span></div>`;
    const cta = owned ? `<button class="btn sm ${eq ? 'ghost' : 'glow'}" data-act="equipskin" data-v="${sk.id}" ${eq ? 'disabled' : ''}>${eq ? 'Equipped' : 'Equip'}</button>`
      : sk.source === 'pass' ? '<span class="meta">Season Relic Pass reward</span>' : sk.source === 'crystals' && sk.gems ? `<button class="btn sm" data-act="skinunlock" data-v="${sk.id}" ${s.gems < sk.gems ? 'disabled' : ''}>${CRY}${fmtNum(sk.gems)}</button>` : sk.sku ? `<button class="btn sm" data-act="buy" data-v="${sk.sku}">${store.displayPrice(store.listOffers(s).find((x) => x.sku === sk.sku) ?? ({ price: { kind: 'free' } } as Sku))}</button>` : '';
    return `<div class="tile-card skin">${sw}<h4>${esc(sk.name)}</h4><div class="meta">${esc(sk.description)}</div>${sk.bonus ? `<div class="meta">${esc(sk.bonus)}</div>` : ''}${cta}</div>`;
  }).join('')}</div>` : '';
  return pane(ui, `Abyssal Exchange`, `Demo store: no real charges.${paidRandomAllowed(s.compliance) ? '' : ' Randomized items are hidden in your region.'}`, `
    <div class="store-cats" data-keep="storecats">${cats.map((c) => `<button data-act="storecat" data-v="${c.id}" class="${ui.storeCat === c.id ? 'active' : ''}">${c.n}</button>`).join('')}</div>
    ${show('offers') && offers.length ? `<h3 class="sect">⏳ Limited-time offers</h3><div class="grid">${offers.map((o) => offerCard(s, o, store)).join('')}</div>` : ''}
    ${show('vip') || show('monthly') ? `<div class="two-col">${show('vip') ? vipCard : ''}<div>${show('monthly') ? cards : ''}</div></div>` : ''}
    ${show('veils') ? veilStore(s, store) : ''}
    <div class="grid mt">${skus.map((x) => skuCard(s, x, store)).join('') || ''}</div>
    ${pass}${skins}
    ${legalLinks('Purchases are final once delivered, except where the law or your app store gives you a refund right. Crystals and items have no cash value.')}`);
}

// ---------------- Modals ----------------
export function modalHtml(s: GameState, ui: UiState, store: StoreService): string {
  const m = ui.modal;
  if (!m) return '';
  let body = '';
  if (m.kind === 'offer') {
    const o = s.offers.find((x) => x.id === m.id);
    if (!o) return '';
    body = `<div class="popup"><div class="burst">${o.valuePct}%<small>VALUE!</small></div><h2>${esc(o.title)}</h2><p class="sub">${esc(o.subtitle)}</p>${chips(o.grants)}
      <div class="meta mt">Offer ends in <b data-until="${o.expiresAt}">${fmtTime((o.expiresAt - s.now) / 1000)}</b></div>
      <button class="btn big mt" data-act="buyoffer" data-v="${o.id}">Buy $${o.usd.toFixed(2)}</button><button class="linkbtn mt" data-act="closemodal">Maybe later</button></div>`;
  } else if (m.kind === 'confirmbuy') {
    const o = m.offer ? s.offers.find((x) => x.id === m.ref) : undefined;
    const sku = o ? undefined : SKU_BY_ID[m.ref.startsWith('sku:') ? m.ref.slice(4) : m.ref];
    if (!o && !sku) return '';
    const name = o ? o.title : sku!.name, grants = o ? o.grants : sku!.grants;
    const price = o ? `$${o.usd.toFixed(2)}` : priceHtml(store.displayPrice(sku!));
    const note = o ? o.subtitle : sku!.description;
    body = `<div class="confirm-buy"><small class="cb-eyebrow">Confirm purchase</small><h2>${esc(name)}</h2>${note ? `<p class="sub">${esc(note)}</p>` : ''}
      <h4>You receive</h4><ul class="cb-items">${grants.map((g) => `<li>${grantLabel(g)}</li>`).join('')}</ul>
      <div class="cb-price"><span>Price</span><b>${price}</b></div>
      <div class="cb-acts"><button class="btn ghost" data-act="closemodal">Cancel</button><button class="btn big glow" data-act="confirmbuy" data-v="${esc(m.ref)}">Confirm Purchase</button></div></div>`;
  } else if (m.kind === 'preview') body = previewModal(s);
  else if (m.kind === 'beacon') body = beaconModal(s, ui);
  else if (m.kind === 'recruit') body = `<h2>Recruitment</h2><div class="recruit-results">${m.results.map((r) => `<div class="rr rar-${r.rarity}">${r.id ? heroPortrait(r.id, 'rr-img') : `<img src="${sprite(r.sprite)}" alt="">`}<b>${esc(r.name)}</b><span>${r.rarity.toUpperCase()}${r.pity ? ' · PITY' : ''}</span><span class="meta">${r.dup ? `+${r.shards} shards` : 'NEW!'}</span></div>`).join('')}</div><button class="btn big mt" data-act="beacon">📡 Back to the Beacon</button>`;
  else if (m.kind === 'report' && s.reports?.[0]) body = reportView(s, s.reports[0]);
  else if (m.kind === 'reports') body = reportsList(s);
  else if (m.kind === 'reportview') { const r = s.reports?.find((x) => x.id === m.id); body = r ? reportView(s, r) : reportsList(s); }
  else if (m.kind === 'playback') { const r = s.reports?.find((x) => x.id === m.id); body = r ? playbackModal(s, r, m.round, m.speed) : ''; }
  else if (m.kind === 'vanguard') body = vanguardModal(s);
  else if (m.kind === 'intro') body = `<div class="intro"><span class="intro-core" style="${artThumb('p_obelisk')}" aria-hidden="true"></span><h2>Abysmal Dominion</h2>${INTRO_LORE.map((l) => `<p>${esc(l)}</p>`).join('')}<button class="btn big glow" data-act="closemodal">${t('intro.begin')}</button>${legalLinks('By playing you agree to our')}</div>`;
  else if (m.kind === 'settings') {
    const a = audioPrefs();
    const tog = (act: string, on: boolean, label: string, help = '') => `<label class="toggle"><input type="checkbox" data-input="${act}" ${on ? 'checked' : ''}><span><b>${esc(label)}</b>${help ? `<small>${esc(help)}</small>` : ''}</span></label>`;
    body = `<h2>${t('settings.title')}</h2>${profileCard(s)}
      ${tog('sfx', a.sfx, t('settings.sfx'))}${tog('music', a.music, t('settings.music'))}${tog('notify', notificationsEnabled(), t('settings.notify'), t('settings.notifyHelp'))}
      <label class="toggle"><span><b>Commander name</b><small>${Pf.NAME_RULE}</small></span><input class="txt" data-input="f-rename" maxlength="${Pf.NAME_MAX}" value="${esc(ui.forms.rename || s.commander)}"><button class="btn sm" data-act="rename">Save</button></label>
      ${((langs) => langs.length > 1 ? `<label class="toggle"><span><b>${t('settings.lang')}</b></span><select data-input="lang">${langs.map((l) => `<option value="${l.id}" ${getLang() === l.id ? 'selected' : ''}>${l.name}</option>`).join('')}</select></label>` : '')(ui.dev ? LANGS : LANGS.filter((l) => READY_LANGS.includes(l.id)))}
      ${ui.net ? `<label class="toggle"><span><b>Account recovery</b><small>Save a code so you can get this account back on a new phone or browser</small></span><button class="btn sm" data-act="recovery">Open</button></label>` : ''}
      <div class="mt">${m.canInstall ? `<button class="btn glow" data-act="install">${t('settings.install')}</button>` : `<p class="meta">${t('settings.installed')}</p>`}</div>
      ${ui.dev ? `<p class="meta mt">Region: ${esc(s.compliance.region)} · Pop-up cap ${s.compliance.popupDailyCap}/day · Save v${s.version}</p>` : ''}${ui.net?.userId ? `<p class="meta mt">Player ID ${esc(ui.net.userId)}</p>` : ''}
      ${legalLinks()}`;
  }
  else if (m.kind === 'recovery') {
    const code = m.code;
    body = `<h2>Account recovery</h2>
      <p class="meta">Your account lives on this device. If you clear the browser, reinstall or switch phones, a recovery code brings it back.</p>
      <div class="rec-box">
        <b>Your recovery code</b>
        ${code ? `<div class="rec-code" data-act="reccopy">${esc(code)}</div>
          <div class="rec-row"><button class="btn sm glow" data-act="reccopy">Copy code</button><button class="btn sm" data-act="recnew" ${m.busy ? 'disabled' : ''}>Replace code</button></div>
          <small>Keep it somewhere safe and private. Anyone who has this code can take over the account. Replacing it makes the old code stop working.</small>`
        : code === null ? `<div class="rec-row"><button class="btn glow" data-act="recnew" ${m.busy ? 'disabled' : ''}>Create recovery code</button></div><small>This account has no recovery code yet.</small>`
        : `<small>${m.err ? 'Could not reach the server.' : 'Checking…'}</small>`}
      </div>
      <div class="rec-box">
        <b>Restore an account on this device</b>
        <input class="txt rec-in" data-input="f-recover" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" placeholder="XXXXX-XXXXX-XXXXX-XXXXX" value="${esc(ui.forms.recover)}">
        <div class="rec-row"><button class="btn sm" data-act="recrestore" ${m.busy ? 'disabled' : ''}>Restore</button></div>
        <small>This device switches to the recovered account. The account it is using now is left behind unless it has its own recovery code.</small>
      </div>
      ${m.err ? `<p class="rec-err">${esc(m.err)}</p>` : ''}`;
  }
  else if (m.kind === 'gear') body = gearModal(s, m.heroId, m.slot);
  else if (m.kind === 'battery') body = batteryModal(s);
  else if (m.kind === 'radar') body = radarModal(s);
  else if (m.kind === 'veil') body = veilModal(s, store);
  else if (m.kind === 'veilconfirm') body = veilOverwriteModal(s, m.tier);
  else if (m.kind === 'veilshatter') body = veilShatterModal();
  else if (m.kind === 'breach') body = breachModal(s);
  else if (m.kind === 'breachnotice') body = breachNoticeModal(s);
  else if (m.kind === 'profile') body = profileModal(s, ui);
  else if (m.kind === 'enforcer') body = enforcerModal(s, ui.net?.userId ?? null);
  else if (m.kind === 'enforcerkey') body = enforcerKeyModal(ui);
  else if (m.kind === 'odds') body = `<h2>Published Odds</h2><table class="board"><tr><td></td><td>Rare</td><td>Epic</td><td>Mythic</td><td>Pity</td></tr>
    ${(['silver', 'gold'] as const).map((k) => `<tr><td>${k} key</td><td>${(KEY_ODDS[k].rare * 100).toFixed(1)}%</td><td>${(KEY_ODDS[k].epic * 100).toFixed(1)}%</td><td>${(KEY_ODDS[k].mythic * 100).toFixed(1)}%</td><td>${k === 'silver' ? `Epic every ${PITY.silverEpic}` : `Mythic by ${PITY.goldMythic}`}</td></tr>`).join('')}</table>
    <p class="meta mt">Heroes within a rarity are equally likely. Duplicates convert to shards.</p>`;
  void store;
  // The Battle Log keeps its scroll position when the app re-renders under it.
  const keep = m.kind === 'reportview' ? ` data-keep="log-${esc(m.id)}"` : m.kind === 'report' ? ' data-keep="log-latest"' : '';
  return `<div class="modal-back" data-act="closemodal"><div class="modal ${m.kind}" data-stop${keep}><button class="modal-x" data-act="closemodal" aria-label="Close">✕</button>${body}</div></div>`;
}

// ---------------- Raids (PvP) ----------------
export function raidsView(s: GameState, ui: UiState): string {
  const targets = V.pvpTargets(s);
  const sel = targets.find((t) => t.id === ui.selectedTarget) ?? null;
  const prot = G.veiled(s), newcomer = prot && s.pvp.veilKind === 'newcomer';
  const status = `<div class="card gv-card"><h3>Dome Defense</h3>${veilStatus(s, true)}<dl class="kv">
    <dt>Home garrison</dt><dd>${fmtNum(squadSize(s.troops))} · ⚔ ${fmtNum(A.homePower(s))}</dd>
    <dt>Habitat wall bonus</dt><dd>+${(E.level(s, 'dome') * 1.5).toFixed(1)}% DEF</dd>
    <dt>Vault-protected</dt><dd>${fmtNum(E.vaultProtected(s))} of each resource</dd>
    <dt>Infirmary</dt><dd>${squadSize(s.wounded)}/${E.hospitalCap(s)}</dd></dl>
    <p class="meta mt">${prot ? `Scouting or attacking another Commander shatters your ${newcomer ? 'Newcomer ' : ''}Ghost Veil and starts a ${G.VEIL_COOLDOWN_MIN}-minute cooldown. Monster hunts, Stranded Pods and Covenant Hunts do not.` : `Losing a defense raises a ${G.EMERGENCY_VEIL_MIN}-minute Emergency Ghost Veil. Raiders take 25% of unprotected resources.`}</p>
    <div class="row-flex mt"><button class="btn sm" data-act="veil">${veilIcon()} Ghost Veil · ${G.veilsOwned(s)} in inventory</button><button class="btn sm ghost" data-act="gotostore" data-v="veils">Packs</button></div></div>`;
  const list = targets.map((t) => {
    const sc = V.isScouted(s, t.id);
    const ep = armyPower(t.squad, t.defense);
    return `<button class="hero-card target ${sel?.id === t.id ? 'sel' : ''}" data-act="seltarget" data-v="${t.id}"><div class="tgt-dome t${Math.min(5, Math.ceil(t.obelisk / 5.5))}"></div>
      <div class="grow"><b>${esc(t.name)}</b> <span class="meta">[${t.covenant}]</span>${Wd.isRogue(s, t.name) ? `<span class="rogue-tag">${predatorIcon}Rogue</span>` : ''}<div class="meta">Magma Core Lv ${t.obelisk} · ${fmtTime(E.marchTravel(s, V.raidTravelSeconds(s, t)))} away</div>
      <div class="meta">${t.veiled ? `<span class="gv-tag">${veilIcon()}Ghost Veil · ${veilTimer(s, t.veilUntil)}</span>` : sc ? `⚔ ${fmtNum(ep)} · loot ~${fmtNum(RESOURCE_IDS.reduce((a, r) => a + (t.loot[r] ?? 0), 0) * V.RAID_LOOT_PCT * 2)}` : '❔ Unscouted'}</div></div></button>`;
  }).join('') || '<p class="meta">No commanders in range.</p>';
  let detail = '<div class="card"><h3>Pick a target</h3><p class="meta">Scout first: raiding blind is how armies die.</p></div>';
  if (sel) {
    const sc = V.isScouted(s, sel.id);
    detail = `<div class="card"><h3>${esc(sel.name)} [${sel.covenant}]</h3><dl class="kv"><dt>Magma Core</dt><dd>Lv ${sel.obelisk} · ${esc(domeName(sel.obelisk))}</dd>
      <dt>Commander power</dt><dd>${fmtNum(sel.power)}</dd>
      ${Wd.isBullying(A.totalPower(s), sel.power) ? `<dt>Far weaker dome</dt><dd class="wd-weak">Plunder cut to ${Math.round(Wd.lootScale(A.totalPower(s), sel.power) * 100)}% · counts toward ${Wd.PREDATOR_TITLE}</dd>` : ''}
      ${sc ? `<dt>Garrison</dt><dd>${TROOP_CLASSES.map((c) => `${sel.squad[c]} ${c}`).join(' · ')}</dd><dt>Defense power</dt><dd>${fmtNum(armyPower(sel.squad, sel.defense))}</dd>
        ${RESOURCE_IDS.map((r) => `<dt>${RESOURCES[r].short} lootable</dt><dd>${fmtNum((sel.loot[r] ?? 0) * V.RAID_LOOT_PCT * 2)}</dd>`).join('')}` : '<dt>Garrison</dt><dd>Unknown</dd>'}</dl>
      ${sel.veiled ? veilRivalRow(s, sel.veilUntil) : `<div class="row-flex mt">${costHtml(s, V.scoutCost(s))}<button class="btn sm ghost" data-act="scout" data-v="${sel.id}">📡 Scout</button></div>`}</div>
      <div class="card mt">${marchComposer(s, ui, { act: 'raid', target: sel.id, reason: sel.veiled ? G.VEIL_BOUNCE : undefined, label: 'Raid', enemyPower: sc ? armyPower(sel.squad, sel.defense) : undefined })}</div>`;
  }
  const real = ui.net ? realRaidPanel(s, ui) : null;
  if (real?.detail) detail = real.detail;
  const hist = s.pvp.history.map((h) => `<div class="quest ${h.won ? 'ready' : ''}"><div class="grow"><b>${h.dir === 'out' ? '⚔ Raided' : 'Defended vs'} ${esc(h.name)}</b> <span class="meta">${h.veil ? G.VEIL_BOUNCE : h.won ? 'WIN' : 'LOSS'}</span></div><span class="meta">${RESOURCE_IDS.reduce((a, r) => a + (h.loot[r] ?? 0), 0) ? `${h.dir === 'out' ? '+' : '−'}${fmtNum(RESOURCE_IDS.reduce((a, r) => a + (h.loot[r] ?? 0), 0))} res` : ''}</span></div>`).join('') || '<p class="meta">No raids yet.</p>';
  return pane(ui, `Raids`, `Raid rival commanders and defend your dome.`, `
    <div class="two-col"><div>${status}<div class="card"><h3>Raid history · ${s.pvp.wins} wins</h3>${hist}</div></div>
    <div>${real?.list ?? ''}<div class="card"><h3>${ui.net ? 'Trench raiders (computer-controlled)' : 'Commanders in range'}</h3><div class="hero-list">${list}</div></div><div id="raid-detail">${detail}</div></div></div>${reportCard(s)}`);
}

/** Server mode: real commanders you can scout and raid. */
function realRaidPanel(s: GameState, ui: UiState): { list: string; detail: string | null } {
  const net = ui.net!;
  const items = net.targets == null ? '<p class="meta">Searching the trench…</p>'
    : net.targets.map((t) => `<button class="hero-card target ${ui.selectedTarget === 'real:' + t.id ? 'sel' : ''}" data-act="seltarget" data-v="real:${t.id}"><div class="tgt-dome t${Math.min(5, Math.ceil(t.obelisk / 5.5))}"></div>
      <div class="grow"><b>${esc(t.name)}</b> ${t.alliance ? `<span class="meta">[${esc(t.alliance)}]</span>` : ''}<div class="meta">Magma Core Lv ${t.obelisk} · ⚔ ${fmtNum(t.power)} · ${fmtTime(t.travelSec)} away</div>
      <div class="meta">${t.protected ? `<span class="gv-tag">${veilIcon()}Ghost Veil${t.veilUntil ? ` · ${veilTimer(s, t.veilUntil)}` : ''}</span>` : !t.inRange ? 'Out of range (±5 Magma Core levels)' : net.intel[t.id] ? `Scouted · defense ${fmtNum(net.intel[t.id].defensePower)}` : '❔ Unscouted'}</div></div></button>`).join('') || '<p class="meta">No other players yet — invite friends to the trench!</p>';
  const list = `<div class="card"><h3>Real commanders <button class="btn sm ghost" data-act="refreshtargets" style="float:right">↻</button></h3><div class="hero-list">${items}</div></div>`;
  const id = ui.selectedTarget?.startsWith('real:') ? ui.selectedTarget.slice(5) : null;
  const t = id ? net.targets?.find((x) => x.id === id) : null;
  if (!t) return { list, detail: null };
  const intel = net.intel[t.id];
  const blocked = t.protected ? G.VEIL_BOUNCE : !t.inRange ? 'Target is out of range' : undefined;
  const detail = `<div class="card"><h3>${esc(t.name)}${t.alliance ? ` [${esc(t.alliance)}]` : ''} <span class="pill net online" style="font-size:11px">Player</span></h3><dl class="kv">
      <dt>Magma Core</dt><dd>Lv ${t.obelisk} · ${esc(domeName(t.obelisk))}</dd><dt>Commander power</dt><dd>${fmtNum(t.power)}</dd><dt>Travel</dt><dd>${fmtTime(t.travelSec)} — they will see you coming</dd>
      ${intel ? `<dt>Garrison</dt><dd>${TROOP_CLASSES.map((c) => `${fmtNum(intel.troops[c] ?? 0)} ${TROOPS[c].name}`).join(' · ')}</dd><dt>Defense power</dt><dd>${fmtNum(intel.defensePower)}</dd>
        ${RESOURCE_IDS.map((r) => `<dt>${RESOURCES[r].short} lootable</dt><dd>${fmtNum(intel.lootable[r] ?? 0)}</dd>`).join('')}` : '<dt>Garrison</dt><dd>Unknown — scout first</dd>'}</dl>
      <div class="row-flex mt">${costHtml(s, V.scoutCost(s))}<button class="btn sm ghost" data-act="scoutreal" data-v="${t.id}" ${t.inRange && !t.protected ? '' : 'disabled'}>📡 Scout</button></div>${t.protected ? veilRivalRow(s, t.veilUntil ?? 0) : ''}</div>
    <div class="card mt">${marchComposer(s, ui, { act: 'raidreal', target: t.id, reason: blocked, label: 'Raid' })}</div>`;
  return { list, detail };
}
const domeName = (o: number) => ['Salvage Bathysphere', 'Pressurized Brass Habitat', 'Sunken Vault Sanctuary', 'Cobalt Spire Citadel', 'Sovereign Abyssal Metropolis'][Math.min(4, Math.max(0, o <= 5 ? 0 : o <= 10 ? 1 : o <= 15 ? 2 : o <= 20 ? 3 : 4))];
