import { BUILDINGS } from '../data/buildings';
import { SEA_MONSTERS, INTRO_LORE, DAILY_MILESTONES, DAILY_QUESTS, IDLE_CAP_HOURS, LOGIN_REWARDS, expeditionStage } from '../data/content';
import { DOME_SKINS, PLOT_BY_ID, SKIN_BY_ID } from '../data/dome';
import { GEAR_DEFS, GEAR_MAX_LEVEL, GEAR_MAX_STARS, GEAR_PCT_STATS, GEAR_SLOTS, GEAR_STAT_LABEL, GEAR_TIERS, MASTERY_PCT_PER_STAR, gearTier, type GearSlot, type GearStatKey, HEROES, HERO_BY_ID, KEY_ODDS, MAX_SKILL_LEVEL, MAX_STARS, PITY, SKILL_MANUAL_COST } from '../data/heroes';
import { RESEARCH } from '../data/research';
import { RESOURCES, RESOURCE_IDS } from '../data/resources';
import { TROOPS, TROOP_CLASSES, TROOP_TIERS, squadSize, type Squad } from '../data/troops';
import * as A from '../core/actions';
import { armyPower, type BattleReport } from '../core/combat';
import * as E from '../core/economy';
import { fmtClock, fmtCompact, fmtEta, fmtNum, fmtTime } from '../core/format';
import { GEAR_FORGE_COST, gearEnhanceCost, gearStarCost, gearStats, heroLevelCap, heroLevelCost, heroPower, heroStats, isRecruited, starUpCost } from '../core/heroes';
import * as P from '../core/progress';
import { leaderboard, type Board } from '../core/social';
import { dayIndex, type ActiveOffer, type GameState, type QueueItem } from '../core/state';
import { canAttackTile, ownedVents, tileById, travelSeconds, SANCTUM_REQUIRED_VENTS } from '../core/world';
import { type Grant, type Sku, type StoreCategory } from '../monetization/catalog';
import { paidRandomAllowed } from '../monetization/compliance';
import { activeOffers } from '../monetization/offers';
import { PASS_LEVELS, PASS_TRACK, XP_PER_LEVEL, passLevel } from '../monetization/seasonPass';
import { purchasesRemaining, skuGrants, type StoreService } from '../monetization/store';
import { valuePct } from '../monetization/valuation';
import { VIP_TIERS, nextVipTier, vipLevel, vipPerks } from '../monetization/vip';
import { artThumb, buildingArt, buildingIcon, domeScene } from './dome';
import { seaMapHtml } from './seamap';
import * as V from '../core/pvp';
import * as I from '../core/intel';
import { LANGS, getLang, t } from '../platform/i18n';
import { audioPrefs } from '../platform/audio';
import { notificationsEnabled } from '../platform/notify';
import { activeMotd, pendingMail } from '../platform/liveops';
import { CRY, costHtml, esc, priceHtml, sprite, stars } from './html';

export type Tab = 'base' | 'quests' | 'events' | 'expedition' | 'heroes' | 'barracks' | 'research' | 'map' | 'raids' | 'alliance' | 'store';

export type Modal =
  | { kind: 'offer'; id: string } | { kind: 'preview' } | { kind: 'report' } | { kind: 'recruit'; results: { name: string; rarity: string; dup: boolean; shards: number; pity: boolean; sprite: string }[] }
  | { kind: 'odds' } | { kind: 'beacon' } | { kind: 'intro' } | { kind: 'settings'; canInstall: boolean } | { kind: 'battery' } | { kind: 'radar' } | { kind: 'gear'; heroId: string; slot: GearSlot } | null;

export interface UiState {
  tab: Tab; selectedPlot: string; selectedTile: string | null; selectedHero: string; storeCat: StoreCategory | 'all';
  march: Squad; marchHero: string; selectedTarget: string | null; trainCount: Record<string, number>; board: Board; modal: Modal; timeScale: number; dev: boolean;
  /** Present only when playing against a game server. */
  net: NetUi | null;
  /** Text-field drafts (commander name, alliance form, chat). */
  forms: { rename: string; alliName: string; alliTag: string; chat: string };
  /** Locked-viewport overlays: the Queues drawer, the MOTD bubble, the Dominion building sheet and the Trench Map hunts sheet. */
  queuesOpen?: boolean; motdOpen?: boolean; sheet?: boolean; mapPanel?: 'hunts' | null;
}
export interface LiveRow { rank: number; name: string; value: number; you: boolean }
export interface RealTarget { id: string; name: string; obelisk: number; power: number; protected: boolean; alliance: string | null; inRange: boolean; travelSec: number }
export interface Intel { troops: Squad; defensePower: number; lootable: Partial<Record<string, number>>; at: number }
export interface AllianceInfo { id: string; name: string; tag: string; description: string; members: number; max: number }
export interface ChatMsg { id: string; senderId: string; name: string; text: string; at: number; you: boolean; tag: string }
export interface NetUi {
  status: 'connecting' | 'online' | 'offline';
  boards: Partial<Record<Board, { rows: LiveRow[]; you: LiveRow | null }>>;
  targets: RealTarget[] | null; intel: Record<string, Intel>;
  alliances: { mine: (AllianceInfo & { roster: { id: string; name: string; power: number; obelisk: number; role: string; you: boolean }[] }) | null; open: AllianceInfo[] } | null;
  chat: { channel: 'world' | 'alliance' | 'system'; messages: ChatMsg[] };
}

const grantLabel = (g: Grant): string => {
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
    case 'stamina': return `${g.amount} stamina`;
    case 'skillManuals': return `${g.amount} skill manuals`;
    case 'relicEssence': return `${g.amount} Essence Stones`;
    case 'troops': return `${fmtNum(Object.values(g.squad).reduce((a, n) => a + (n ?? 0), 0))} crew recruits`;
    case 'vipPoints': return `${g.amount} VIP pts`;
    case 'builderDrone': return g.days === 'permanent' ? 'Permanent Builder Drone' : `Builder Drone ${g.days}d`;
    case 'monthlyCard': return `${g.days}-day ${g.tier === 'elite' ? 'Elite ' : ''}Supply Card`;
    case 'seasonPass': return 'Season Relic Pass';
    case 'skin': return `Dome skin: ${SKIN_BY_ID[g.skinId].name}`;
    case 'shield': return `${g.hours}h Dome Shield`;
  }
};
const chips = (gs: Grant[]) => `<div class="chips">${gs.map((g) => `<span>${grantLabel(g)}</span>`).join('')}</div>`;
const dot = (n: number) => (n > 0 ? `<i class="dot">${n > 9 ? '9+' : n}</i>` : '');
const tutClass = (ui: UiState, s: GameState, key: string) => (!s.tutorial.done && P.TUTORIAL[s.tutorial.step]?.target === key && ui.tab === P.TUTORIAL[s.tutorial.step]?.tab ? ' tut-target' : '');

// ---------------- Chrome: locked mobile viewport ----------------
/** The six tabs on the fixed bottom dock. Barracks, Archive, Expedition, Raids and the Store open from the Dominion screen. */
export const DOCK_TABS: Tab[] = ['base', 'heroes', 'map', 'quests', 'alliance', 'events'];
const DOCK_ICON: Record<string, string> = {
  base: '<path d="M3 19h18M5 19v-5a7 7 0 0 1 14 0v5M12 7V4M9 19v-3h6v3"/>',
  heroes: '<path d="M12 3a5 5 0 0 1 5 5v2H7V8a5 5 0 0 1 5-5zM7 10l1 4h8l1-4M6 21c0-3 3-5 6-5s6 2 6 5"/>',
  map: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2"/>',
  quests: '<path d="M7 3h10v18H7z"/><path d="M10 8h4M10 12h4M10 16h2"/><path d="M4 6l1.5 1.5L8 5"/>',
  alliance: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
  events: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.6 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
};
const dockLabel = (tab: Tab) => t(`tab.${tab}` as Parameters<typeof t>[0]).split(/\s(?:&|y|e|und)\s/)[0];

export function hudTop(s: GameState, ui: UiState): string {
  const prod = E.productionPerHour(s), cap = E.storageCap(s);
  const order = ['ventgas', 'obsidian', 'orichalcum', 'rations'] as const;
  const res = order.map((r) => `<div class="hr r-${r}${s.resources[r] >= cap ? ' cap' : ''}${prod[r] < 0 ? ' neg' : ''}" title="${RESOURCES[r].name}: ${prod[r] >= 0 ? '+' : ''}${fmtNum(prod[r])}/h · cap ${fmtNum(cap)}">
    <i class="hr-dot" style="background:var(--${r})"></i><b data-res="${r}" data-compact>${fmtCompact(s.resources[r])}</b><small>${RESOURCES[r].short}</small></div>`).join('');
  const prot = V.protectedNow(s);
  const net = ui.net ? ` net-${ui.net.status}` : '';
  return `<header class="hud-top">
    <button class="hp-power" data-act="tab" data-v="alliance" title="Total power · VIP ${vipLevel(s.vipPoints)}${prot ? ' · protected' : ''}">
      <span class="hp-ava"><span class="hp-core" style="${artThumb('p_obelisk')}" aria-hidden="true"></span><i>V${vipLevel(s.vipPoints)}</i>${prot ? '<em class="hp-shield" aria-label="Protected">🛡</em>' : ''}</span>
      <span class="hp-num"><small>Power</small><b>${fmtNum(A.totalPower(s))}</b></span></button>
    <div class="hr cry-hr" title="Crystals: ${fmtNum(s.gems)}"><i class="cry-res"></i><b>${fmtCompact(s.gems)}</b></div>
    ${res}
    <button class="hr charge-hr" data-act="batteryprompt" title="Searchlight Charge: +1 every 5 minutes. Tap to recharge."><i class="ch-ico" aria-hidden="true"></i><b data-charge>${Math.floor(s.charge)}</b><small>/${E.chargeCap(s)}</small></button>
    <div class="hr wide-only" title="Stamina: 1 per 3 min"><span aria-hidden="true">⚡</span><b data-stamina>${Math.floor(s.stamina)}</b><small>/${E.staminaCap(s)}</small></div>
    <button class="hud-gear${net}" data-act="settings" title="Settings${ui.net ? ` · server ${ui.net.status}` : ''}" aria-label="Settings">⚙</button>
  </header>`;
}

/** Compact alert icons on the right edge of the screen: surges, raids and limited offers (these replace the old stacked banners). */
export function alertRail(s: GameState, ui: UiState): string {
  const out: string[] = [];
  const sg = E.surgeAt(s), th = E.thermal(s);
  if (sg) out.push(`<button class="al-chip ${sg.active ? 'danger' : 'warn'}" data-act="selplotgo" data-v="p_furnace" title="${esc(sg.name)} ${sg.active ? 'is hitting the dome' : 'incoming'} · heat ${th.heat} vs demand ${th.demand}${th.balance < 0 ? ' · integrity dropping: upgrade the Magma Core or Magma Furnace' : ''}">
    <span class="al-ico" aria-hidden="true">❄</span><b data-until="${sg.active ? sg.endAt : sg.startAt}">${fmtTime(((sg.active ? sg.endAt : sg.startAt) - s.now) / 1000)}</b><small>${sg.active ? 'Surge' : 'Cold'}</small></button>`);
  else if (s.thermal.gasOut) out.push(`<button class="al-chip danger" data-act="selplotgo" data-v="o2" title="Vent-Gas depleted: the Magma Core runs at 25% heat. Upgrade the Vent-Gas Rig."><span class="al-ico" aria-hidden="true">⚠</span><b>GAS</b><small>Empty</small></button>`);
  else if (th.balance < 0 || s.thermal.integrity < 70) {
    const integ = Math.round(s.thermal.integrity);
    out.push(`<button class="al-chip ${integ < 40 ? 'danger' : 'warn'}" data-act="selplotgo" data-v="p_obelisk" title="Heat ${th.heat} vs. cold/pressure demand ${th.demand} · Dome integrity ${integ}% · burning ${fmtNum(th.gasBurn)} GAS/h"><span class="al-ico" aria-hidden="true">❄</span><b>${th.balance < 0 ? `${th.heat}/${th.demand}` : `${integ}%`}</b><small>${th.balance < 0 ? 'Heat' : 'Hull'}</small></button>`);
  }
  const inc = s.pvp.incoming;
  if (inc && inc.arriveAt > s.now) out.push(`<button class="al-chip danger" data-act="tab" data-v="raids" title="Incoming raid: ${esc(inc.attacker)} [${esc(inc.alliance)}] · est. power ${fmtNum(armyPower(inc.squad, { tier: inc.tier, attackPct: 0, defensePct: 0, hpPct: 0 }))} vs garrison ${fmtNum(A.homePower(s))}"><span class="al-ico" aria-hidden="true">⚔</span><b data-until="${inc.arriveAt}">${fmtTime((inc.arriveAt - s.now) / 1000)}</b><small>Raid</small></button>`);
  for (const r of s.pvp.realIncoming ?? []) {
    if (r.arriveAt <= s.now) continue;
    out.push(`<button class="al-chip danger" data-act="tab" data-v="raids" title="Player raid: ${esc(r.attackerName)} · ${fmtNum(r.troops)} troops"><span class="al-ico" aria-hidden="true">⚔</span><b data-until="${r.arriveAt}">${fmtTime((r.arriveAt - s.now) / 1000)}</b><small>Raid</small></button>`);
  }
  for (const o of activeOffers(s).slice(-3)) out.push(`<button class="al-chip offer" data-act="openoffer" data-v="${o.id}" title="${esc(o.title)}"><span class="al-ico">${o.valuePct}%</span><b data-until="${o.expiresAt}">${fmtTime((o.expiresAt - s.now) / 1000)}</b><small>Offer</small></button>`);
  const dev = ui.dev ? `<div class="devclock dev-float">${[1, 60, 600].map((x) => `<button data-act="timescale" data-v="${x}" class="${ui.timeScale === x ? 'on' : ''}">×${x}</button>`).join('')}<button data-act="skip" data-v="3600">+1h</button></div>` : '';
  return (out.length ? `<div class="alert-rail">${out.join('')}</div>` : '') + dev;
}

/** The floating Quest Tracker: the tutorial step, else the next chapter quest. The MOTD folds into its 📣 button. */
export function questPill(s: GameState, ui: UiState): string {
  let label = '', text = '', title = '', btn = '';
  const st = !s.tutorial.done ? P.TUTORIAL[s.tutorial.step] : undefined;
  if (st) {
    label = `Step ${s.tutorial.step + 1}/${P.TUTORIAL.length}`; text = st.short; title = st.text;
    btn = `<button class="qp-go" data-act="questgo">GO <span aria-hidden="true">➜</span></button>`;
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
  return `<div class="quest-pill">${bubble}<div class="qp-row">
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
      ${q.kind !== 'train' && !q.helpRequested ? `<button class="btn sm ally" data-act="help" data-v="${q.id}">🤝 Help</button>` : q.helpRequested ? `<span class="meta">🤝 ${q.helpsReceived ?? 0}/${A.maxHelps(s)}</span>` : ''}
      <button class="btn sm ghost" data-act="speedup" data-v="${q.id}" data-min="60" ${s.speedupMinutes ? '' : 'disabled'}>-1h</button>
      <button class="btn sm" data-act="gemfinish" data-v="${q.id}"><i class="cry" aria-hidden="true"></i> ${A.gemsToFinish(left / 1000)}</button></div></div>`;
}

/** Busy / total across builders, the Archive, the Barracks and march queues. */
export function queueCounts(s: GameState) {
  const marches = s.marches.filter((m) => m.returnAt > s.now).length;
  const busy = s.queues.build.length + (s.queues.research ? 1 : 0) + (s.queues.train ? 1 : 0) + marches;
  return { busy, total: A.builderSlots(s) + 2 + A.marchSlots(s) };
}

/** The drawer only slides in when it opens, not on every re-render. */
let drawerShown = false;
/** Floating "Queues (n/m)" button on the left edge and its slide-out drawer (Dominion and Trench Map only). */
export function queuesDrawer(s: GameState, ui: UiState): string {
  const { busy, total } = queueCounts(s);
  const idle = s.queues.build.length < A.builderSlots(s);
  const fab = `<button class="q-fab${ui.queuesOpen ? ' on' : ''}" data-act="queues" title="Builders, research, training and marches"><span class="q-ico" aria-hidden="true">⚒</span><span>Queues</span><b>(${busy}/${total})</b>${idle ? '<i class="q-idle" title="A builder is idle"></i>' : ''}</button>`;
  if (!ui.queuesOpen) { drawerShown = false; return busy ? fab : ''; }
  const enter = drawerShown ? '' : ' enter';
  drawerShown = true;
  const builds = s.queues.build.map((q) => queueBox(s, q, `🔨 ${BUILDINGS[q.building!].name} → ${q.amount}`));
  const slots = A.builderSlots(s);
  for (let i = builds.length; i < slots; i++) builds.push(`<div class="slot-empty">Builder ${i + 1} idle</div>`);
  if (slots < 2) builds.push(`<div class="slot-locked"><span>🔒 Builder Drone</span><button class="btn sm" data-act="gotostore" data-v="builder">Unlock</button></div>`);
  const rq = s.queues.research ? queueBox(s, s.queues.research, `📜 ${RESEARCH.find((r) => r.id === s.queues.research!.target)!.name} ${s.queues.research.amount}`) : `<div class="slot-empty">Archive idle</div>`;
  const tq = s.queues.train ? queueBox(s, s.queues.train, `⚓ ${s.queues.train.amount}× ${TROOPS[s.queues.train.target as keyof typeof TROOPS].name}`) : `<div class="slot-empty">Barracks idle</div>`;
  const marches = s.marches.map((m) => {
    const name = m.target.type === 'intel' ? `Intel: ${m.targetName ?? 'contact'}` : m.target.type === 'monster' ? SEA_MONSTERS.find((b) => b.id === m.target.id)!.name : m.target.type === 'player' ? `Raid: ${V.targetById(s, m.target.id)?.name ?? 'commander'}` : m.target.type === 'realplayer' ? `Raid: ${m.targetName ?? 'commander'}${!m.resolved && m.arriveAt <= s.now ? ' (battle…)' : ''}` : tileById(s.world, m.target.id)?.name ?? 'March';
    const out = s.now < m.arriveAt, at = out ? m.arriveAt : m.returnAt;
    // Outbound attacks use the breach sub, outbound hunts the recon sub; every march hauls loot home in the salvage sub.
    const sub = !out ? 'map_sub_salvage' : m.target.type === 'monster' ? 'map_sub_recon' : 'map_sub_breach';
    return `<div class="queue"><div class="row"><span class="march-name"><img class="march-sub" src="${sprite(sub)}" alt="">${out ? '' : '⟲ '}${esc(name)}</span><b data-until="${at}">${fmtTime((at - s.now) / 1000)}</b></div><div class="bar"><div data-bar="${m.departAt},${m.returnAt}" style="width:0%"></div></div></div>`;
  }).join('') || `<div class="slot-empty">No marches (${A.marchSlots(s)} queues)</div>`;
  return `${fab}<div class="q-scrim" data-act="queues" aria-hidden="true"></div>
  <aside class="q-drawer${enter}" aria-label="Queues">
    <header class="q-head"><b>Queues</b><span class="meta">${busy}/${total} busy</span><button class="q-close" data-act="queues" aria-label="Close">✕</button></header>
    <div class="q-body" data-keep="queues">
      <section><h4>Builders ${s.queues.build.length}/${slots}</h4>${builds.join('')}</section>
      <section><h4>Research</h4>${rq}</section>
      <section><h4>Training</h4>${tq}</section>
      <section><h4>Marches</h4>${marches}</section>
      <section><h4>Dispatches</h4><div class="log">${s.log.slice(0, 12).map((l) => `<div>${esc(l.text)}</div>`).join('')}</div></section>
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
const BUILDING_SCREEN: Partial<Record<string, { tab: Tab; label: string }>> = {
  barracks: { tab: 'barracks', label: 'Train Troops' }, archive: { tab: 'research', label: 'Open Archive' },
  subdock: { tab: 'expedition', label: 'Expedition' }, hall: { tab: 'alliance', label: 'Covenant' }, relicbeacon: { tab: 'heroes', label: 'Heroes' },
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
    body = `<div class="bs-choices">${choices.map((c) => { const chk = A.buildCheck(s, pl.id, c); return `<div class="bs-choice">${buildingArt(c) ? `<img class="bs-art" src="${buildingArt(c)}" alt="" draggable="false">` : ''}<b>${esc(BUILDINGS[c].name)}</b>${costHtml(s, E.buildingCost(c, 1))}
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
      ${next <= d.maxLevel ? `<div class="bs-cost">${costHtml(s, E.buildingCost(b, next))}</div>` : ''}
      <div class="bs-acts">
        ${canUp ? `<button class="btn upg${tutClass(ui, s, `build-${pl.id}`)}" data-act="build" data-v="${pl.id}" ${chk.ok || chk.short || chk.reason === 'All builders busy' ? '' : 'disabled'}>${st.level ? `▲ Upgrade · Lv ${next}` : 'Construct'}</button>` : '<span class="meta">Max level</span>'}
        ${scr && st.level ? `<button class="btn sapphire" data-act="tab" data-v="${scr.tab}">${scr.label}</button>` : ''}
        ${pv?.next ? `<button class="btn ghost" data-act="preview" title="Next tier: ${esc(pv.next.name)} at Lv ${pv.next.minObelisk}">✦ Tier Preview</button>` : ''}
      </div>
      ${next <= d.maxLevel && !chk.ok ? `<div class="reason">${esc(chk.reason)}</div>` : ''}`;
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
  const mail = pendingMail(s).map((m) => `<div class="quest ready"><div class="grow"><b>✉ ${esc(m.title)}</b><div class="meta">${esc(m.body)}</div>${chips(m.grants)}</div><button class="btn sm glow" data-act="claimmail" data-v="${esc(m.id)}">Claim</button></div>`).join('');
  return pane(ui, 'Quests & Rewards', 'Chapters guide your Dominion; daily activity and streaks reward coming back.', `${mail ? `<div class="card"><h3>Mailbox</h3>${mail}</div>` : ''}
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
  return pane(ui, `Events`, `Timed server events, rotating bounties, and the next thermal surge.`, `
    <div class="card"><h3>Thermal Forecast</h3><div class="meta">${sg ? `${esc(sg.name)} ${sg.active ? 'ACTIVE' : 'incoming'} — demand ×${sg.intensity.toFixed(2)}` : `Next surge in ${fmtTime((E.nextSurgeStart(s) - s.now) / 1000)}`}. Current heat ${th.heat} vs demand ${th.demand}. Surges come every 6h and grow stronger — keep your Magma Core, furnaces and Thermal Weave research ahead of them.</div></div>
    <h3 class="sect">Server Events</h3><div class="grid">${evs}</div>
    <h3 class="sect">Bounty Board · 8h & 24h rotations</h3><div class="grid">${bounties}</div>${reportCard(s)}`);
}

// ---------------- Expedition ----------------
export function expeditionView(s: GameState, ui: UiState): string {
  const next = expeditionStage(s.expedition.stage + 1);
  const ep = armyPower(next.enemy, { tier: next.tier, attackPct: 0, defensePct: 0, hpPct: 0 });
  const mine = A.homePower(s);
  const idle = A.idleLoot(s);
  const stages = Array.from({ length: 10 }, (_, i) => Math.max(1, s.expedition.stage - 3) + i).map((n) => {
    const st = expeditionStage(n);
    return `<div class="stage-node ${n <= s.expedition.stage ? 'done' : n === s.expedition.stage + 1 ? 'current' : ''} ${st.boss ? 'boss' : ''}"><b>${n}</b><span>${st.boss ? '☠' : ''}</span></div>`;
  }).join('');
  return pane(ui, `Trench Expedition`, `Push stage by stage through the trench. Bosses every 5 stages. Your army earns idle loot from the deepest stage cleared — even offline.`, `
    <div class="stage-path">${stages}</div>
    <div class="two-col"><div class="card"><h3>Stage ${next.stage}: ${esc(next.name)}${next.boss ? ' · BOSS' : ''}</h3>
      <dl class="kv"><dt>Enemy power</dt><dd>${fmtNum(ep)}</dd><dt>Your army</dt><dd style="color:${mine >= ep ? 'var(--ok)' : 'var(--danger)'}">${fmtNum(mine)}</dd><dt>Lead hero</dt><dd>${A.bestHero(s) ? HERO_BY_ID[A.bestHero(s)!].name : '—'}</dd></dl>
      <div class="meta mt">First clear:</div>${chips(next.firstClear)}
      <button class="btn mt${tutClass(ui, s, 'exp-fight')}" style="width:100%" data-act="expfight">⚔ Battle (no troop losses)</button></div>
    <div class="card"><h3>Idle Loot · ${idle.hours.toFixed(1)}h / ${IDLE_CAP_HOURS}h</h3><div class="bar"><div style="width:${(idle.hours / IDLE_CAP_HOURS) * 100}%"></div></div>
      ${s.expedition.stage ? chips([{ type: 'resources', bag: idle.bag }]) : '<p class="meta">Clear stage 1 to start earning idle loot.</p>'}
      <button class="btn glow mt" data-act="claimidle" ${s.expedition.stage && idle.hours > 0.01 ? '' : 'disabled'}>Collect</button>
      <div class="meta mt">${vipPerks(s).autoClaimIdle ? 'VIP auto-collect active.' : 'VIP 4 unlocks auto-collect.'}</div></div></div>${reportCard(s)}`);
}

function reportCard(s: GameState) {
  const r = s.lastReport;
  if (!r) return '';
  return `<div class="card mt"><h3>Last battle · ${esc(r.title)}</h3>${reportTable(r)}</div>`;
}
function reportTable(r: BattleReport) {
  const row = (lbl: string, a: Squad, b: Squad) => `<tr><td>${lbl}</td>${TROOP_CLASSES.map((c) => `<td>${a[c]} → ${b[c]}</td>`).join('')}</tr>`;
  return `<div class="report"><div class="${r.winner === 'attacker' ? 'win' : 'loss'}">${r.winner === 'attacker' ? 'VICTORY' : 'DEFEAT'} in ${r.rounds.length} rounds · power ${fmtNum(r.attackerPower)} vs ${fmtNum(r.defenderPower)}</div>
    <table><tr><td></td>${TROOP_CLASSES.map((c) => `<td>${c}</td>`).join('')}</tr>${row('You', r.attackerStart, r.attackerEnd)}${row('Enemy', r.defenderStart, r.defenderEnd)}</table></div>`;
}

// ---------------- Heroes ----------------
const GEAR_ICON: Record<GearSlot, string> = { helm: '🪖', harpoon: '🔱', exosuit: '🦺', rebreather: '🤿' };
const SKILL_ICON: Record<string, string> = { attack: '⚔️', defense: '🛡️', hp: '❤️' };
const ROLE_ICON: Record<string, string> = { rifleman: '🎯', sapper: '💥', ironclad: '⚓' };
/** Last hero drawn on the showcase: the entrance animation only plays when the hero changes, not on every re-render. */
let shownHero = '';

/** Red dot on the Sonar Beacon button: a free key is waiting, or there are keys to spend. */
export const beaconReady = (s: GameState) => P.beaconFreeReady(s) || s.silverKeys > 0 || s.goldKeys > 0;

const ROLE_WORD: Record<string, string> = { rifleman: 'Marksman', sapper: 'Siegebreaker', ironclad: 'Defender' };
type HeroSave = NonNullable<GameState['heroes'][string]>;
/** What the next Enhancement costs; `rank` orders slots cheapest first for EQUIP UPGRADE. */
function gearInfo(st: HeroSave, slot: GearSlot) {
  const g = st.gear[slot];
  if (!g) return { cost: `${GEAR_FORGE_COST} ORI`, verb: 'Forge', max: false, rank: GEAR_FORGE_COST };
  if (g.level >= GEAR_MAX_LEVEL) return { cost: 'MAX', verb: 'Maxed', max: true, rank: Infinity };
  const c = gearEnhanceCost(g.level);
  return { cost: `${fmtNum(c)} ORI`, verb: 'Enhance', max: false, rank: c };
}
const gearStarsHtml = (n: number) => `<span class="g-stars" aria-label="${n} of ${GEAR_MAX_STARS} mastery stars">${Array.from({ length: GEAR_MAX_STARS }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
const fmtGearStat = (k: GearStatKey, v: number) => (GEAR_PCT_STATS.has(k) ? `+${v.toFixed(1)}%` : `+${fmtNum(Math.round(v))}`);

/** One of the four tier-framed gear boxes flanking the hero. The frame shows the tier; its glow grows every 10 levels. */
function gearSlot(heroId: string, st: HeroSave, slot: GearSlot) {
  const g = st.gear[slot], d = GEAR_DEFS[slot];
  const tier = g ? gearTier(g.level) : 0, glow = g ? Math.floor(g.level / 10) : 0;
  return `<button class="gbox t${tier}${g ? '' : ' empty'}" style="--glow:${(glow / 10).toFixed(1)}" data-act="gearopen" data-v="${heroId}" data-slot="${slot}" title="${esc(d.name)}${g ? ` · ${GEAR_TIERS[tier - 1].name} +${g.level}` : ' · empty'}">
    <span class="gbox-ico">${GEAR_ICON[slot]}</span>${g ? `<span class="gbox-lv">+${g.level}</span>` : ''}
    <span class="gbox-name">${d.label}</span>${g ? gearStarsHtml(g.stars) : `<span class="gbox-tier">Forge · ${GEAR_FORGE_COST} ORI</span>`}
    ${g ? `<span class="gbox-tier">${GEAR_TIERS[tier - 1].name}</span>` : ''}</button>`;
}

/** Gear detail: both upgrade tracks for one piece. */
function gearModal(s: GameState, heroId: string, slot: GearSlot) {
  const st = s.heroes[heroId]; if (!st) return '';
  const g = st.gear[slot], d = GEAR_DEFS[slot], level = g?.level ?? 0, stars = g?.stars ?? 0;
  const tier = g ? gearTier(level) : 0;
  const now = g ? gearStats(slot, g) : {}, next = level < GEAR_MAX_LEVEL ? gearStats(slot, { level: level + 1, stars }) : null;
  const rows = d.stats.map(([k]) => `<div class="gm-stat"><span>${GEAR_STAT_LABEL[k]}</span><b>${now[k] != null ? fmtGearStat(k, now[k]!) : '—'}</b>${next && next[k] != null ? `<em>→ ${fmtGearStat(k, next[k]!)}</em>` : ''}</div>`).join('');
  // Enhancement
  const ori = s.resources.orichalcum;
  let ten = 0, tenLv = 0;
  for (let l = level, i = 0; i < 10 && l < GEAR_MAX_LEVEL; i++, l++) { ten += l === 0 ? GEAR_FORGE_COST : gearEnhanceCost(l); tenLv++; }
  const one = level === 0 ? GEAR_FORGE_COST : gearEnhanceCost(level);
  const nextTier = GEAR_TIERS.find((t) => t.from > level);
  const sc = gearStarCost(stars), canStar = !!g && stars < GEAR_MAX_STARS && level >= sc.needLevel && s.relicEssence >= sc.essence;
  return `<div class="gear-modal">
    <div class="gm-head">
      <div class="gbox big t${tier}${g ? '' : ' empty'}" style="--glow:${(Math.floor(level / 10) / 10).toFixed(1)}"><span class="gbox-ico">${GEAR_ICON[slot]}</span>${g ? `<span class="gbox-lv">+${level}</span>` : ''}</div>
      <div><h2>${esc(d.name)}</h2><div class="gm-tier">${g ? `Tier ${tier} · ${GEAR_TIERS[tier - 1].name}` : 'Not forged yet'}</div>${gearStarsHtml(stars)}</div>
    </div>
    <div class="gm-stats">${rows}</div>
    <div class="gm-track">
      <h3>Enhancement <small>+${level} / +${GEAR_MAX_LEVEL}</small></h3>
      <div class="bar"><div style="width:${level}%"></div></div>
      <p class="meta">Raises raw stats with Orichalcum salvage ore. The frame glows brighter every 10 levels${nextTier ? `; at +${nextTier.from} it becomes <b>${nextTier.name}</b>` : ''}.</p>
      <div class="gm-btns">
        <button class="btn" data-act="gear" data-v="${heroId}" data-slot="${slot}" data-n="1" ${level >= GEAR_MAX_LEVEL || ori < one ? 'disabled' : ''}><span>${level ? 'Enhance +1' : 'Forge'}</span><small>${fmtNum(one)} ORI</small></button>
        <button class="btn" data-act="gear" data-v="${heroId}" data-slot="${slot}" data-n="10" ${level >= GEAR_MAX_LEVEL || ori < one ? 'disabled' : ''}><span>Enhance +${tenLv}</span><small>${fmtNum(ten)} ORI</small></button>
      </div><p class="meta">You have ${fmtNum(ori)} ORI.</p>
    </div>
    <div class="gm-track">
      <h3>Mastery <small>${stars}★ / ${GEAR_MAX_STARS}★ · +${stars * MASTERY_PCT_PER_STAR}% to this piece's stats</small></h3>
      <p class="meta">Reforge with Essence Stones, dropped by Leviathans and Trench Krakens. Each star multiplies this piece's stats by a further +${MASTERY_PCT_PER_STAR}%.</p>
      ${stars >= GEAR_MAX_STARS ? '<p class="gm-max">Mastery complete</p>' : `<button class="btn glow" data-act="gearstar" data-v="${heroId}" data-slot="${slot}" ${canStar ? '' : 'disabled'}><span>Reforge ${stars + 1}★</span><small>${sc.essence} Essence Stones${level < sc.needLevel ? ` · needs +${sc.needLevel}` : ''}</small></button>`}
      <p class="meta">You have ${fmtNum(s.relicEssence)} Essence Stones.</p>
    </div></div>`;
}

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
  const h = HERO_BY_ID[ui.selectedHero] ?? HEROES[0], st = s.heroes[h.id], rec = isRecruited(st);
  const enter = shownHero !== h.id ? ' enter' : '';
  shownHero = h.id;

  const strip = HEROES.map((x) => {
    const xs = s.heroes[x.id], xr = isRecruited(xs);
    const can = xr && starUpCost(xs!) != null && xs!.shards + s.universalShards >= starUpCost(xs!)!;
    return `<button class="hs-card rar-${x.rarity}${x.id === h.id ? ' sel' : ''}${xr ? '' : ' locked'}" data-act="selhero" data-v="${x.id}" title="${esc(x.name)}">
      <img src="${sprite(x.sprite)}" alt="" loading="lazy"><span class="hs-card-lv">${xr ? `Lv ${xs!.level}` : '🔒'}</span>
      <span class="hs-card-stars">${xr ? stars(xs!.stars, MAX_STARS) : `${xs?.shards ?? 0}/10`}</span>${can ? dot(1) : ''}</button>`;
  }).join('');

  const nameParts = /^(.*?)\s*"([^"]+)"\s*(.*)$/.exec(h.name);
  const nameHtml = nameParts ? `${esc(nameParts[1])} <em>“${esc(nameParts[2])}”</em> ${esc(nameParts[3])}` : esc(h.name);
  const roleWord = ROLE_WORD[h.specialty] ?? TROOPS[h.specialty].role;

  // Left rail: role badge, stars, power, then Helm + Harpoon. Right rail: skills, Ascend, then Exosuit + Rebreather. Bottom plate: name, stats, actions.
  let leftRail = '', rightRail = '', plate = '';
  if (st && rec) {
    const hs = heroStats(st), sc = starUpCost(st), lc = heroLevelCost(st), capped = st.level >= heroLevelCap(st);
    const canStar = sc != null && st.shards + s.universalShards >= sc;
    const vstars = Array.from({ length: MAX_STARS }, (_, i) => `<i class="${i < st.stars ? 'on' : ''}"></i>`).join('');
    leftRail = `<div class="hs2-rail left">
      <div class="hs2-role"><span class="hs2-shield">${ROLE_ICON[h.specialty]}</span><b>${esc(roleWord)}</b></div>
      <div class="hs2-stars" title="${st.stars}/${MAX_STARS} stars">${vstars}</div>
      <div class="hs2-power"><small>Power</small><b>${fmtNum(heroPower(st))}</b></div>
      <div class="gcol">${gearSlot(h.id, st, 'helm')}${gearSlot(h.id, st, 'harpoon')}</div></div>`;
    const skills = h.skills.map((sk, i) => {
      const lv = st.skills[i], max = lv >= MAX_SKILL_LEVEL, ok = !max && lv <= st.stars && s.skillManuals >= SKILL_MANUAL_COST[lv];
      return `<button class="hs2-skill" data-act="skillup" data-v="${h.id}" data-i="${i}" ${ok ? '' : 'disabled'} title="${esc(sk.name)}: +${sk.pctPerLevel * lv}% ${sk.kind} (+${sk.pctPerLevel}% per level) · ${max ? 'MAX' : `upgrade: ${SKILL_MANUAL_COST[lv]} manuals`}">
        <span class="hs2-skill-ico">${SKILL_ICON[sk.kind]}</span><i>${lv}</i><small>${esc(sk.name)}</small></button>`;
    }).join('');
    rightRail = `<div class="hs2-rail right"><div class="hs2-skills">${skills}
      <button class="hs2-ascend" data-act="herostar" data-v="${h.id}" ${canStar ? '' : 'disabled'} title="Ascend: ${sc == null ? 'max stars' : `${st.shards + s.universalShards}/${sc} shards`}"><span aria-hidden="true">⬆</span><small>${sc == null ? 'MAX' : `${st.shards + s.universalShards}/${sc}`}</small></button></div>
      <div class="gcol">${gearSlot(h.id, st, 'exosuit')}${gearSlot(h.id, st, 'rebreather')}</div></div>`;
    // EQUIP UPGRADE improves the cheapest gear slot that can still be improved.
    const slots = GEAR_SLOTS.map((slot) => ({ slot, ...gearInfo(st, slot) })).filter((g) => !g.max);
    const next = slots.sort((x, y) => x.rank - y.rank)[0];
    plate = `<div class="hs2-plate">
      <span class="hs-rarity">${h.rarity}</span>
      <h2 class="hs2-name">${nameHtml}</h2>
      <div class="hs2-title">${esc(h.title)}</div>
      <div class="hs2-stats"><span><small>ATK</small><b>${fmtNum(hs.attack)}</b></span><span><small>DEF</small><b>${fmtNum(hs.defense)}</b></span><span><small>Level</small><b>${st.level}/${heroLevelCap(st)}</b></span><span><small>Shards</small><b>${st.shards}${s.universalShards ? `+${s.universalShards}` : ''}</b></span><span><small>Manuals</small><b>${s.skillManuals}</b></span></div>
      <div class="hs2-actions">
        <button class="btn hs2-big" data-act="herolevel" data-v="${h.id}" ${capped ? 'disabled' : ''}><span>${capped ? 'Level Capped' : 'Level Up'}</span>${capped ? '<small>Ascend to raise the cap</small>' : costHtml(s, lc)}</button>
        <button class="btn hs2-big sapphire" ${next ? `data-act="gear" data-v="${h.id}" data-slot="${next.slot}"` : 'disabled'}><span>Equip Upgrade</span><small>${next ? `${esc(next.verb)} ${GEAR_DEFS[next.slot].label} · ${next.cost}` : 'All gear at +100'}</small></button>
      </div></div>`;
  } else {
    const have = (st?.shards ?? 0) + s.universalShards;
    leftRail = `<div class="hs2-rail left"><div class="hs2-role"><span class="hs2-shield">${ROLE_ICON[h.specialty]}</span><b>${esc(roleWord)}</b></div><div class="hs2-power"><small>Locked</small><b>🔒</b></div></div>`;
    plate = `<div class="hs2-plate">
      <span class="hs-rarity">${h.rarity}</span><h2 class="hs2-name">${nameHtml}</h2><div class="hs2-title">${esc(h.title)}</div>
      <p class="hs-locked-text">Not yet recruited. Pull with Relic Keys at the Sonar Beacon, or collect 10 shards.</p>
      <div class="hs2-actions"><button class="btn hs2-big" data-act="herostar" data-v="${h.id}" ${have >= 10 ? '' : 'disabled'}><span>Summon</span><small>${have}/10 shards</small></button>
      <button class="btn hs2-big sapphire" data-act="beacon"><span>Sonar Beacon</span><small>Recruit with keys</small></button></div></div>`;
  }

  return `<section class="hero-show v2 rar-${h.rarity}${rec ? '' : ' is-locked'}">
    <header class="hs2-head">
      <button class="hs2-back" data-act="tab" data-v="base" title="Back to your Dominion" aria-label="Back">«</button>
      <h2>Hero Showcase</h2>
      <button class="hs2-beacon${tutClass(ui, s, 'recruit-silver')}" data-act="beacon" title="Sonar Beacon: recruit heroes"><span aria-hidden="true">📡</span><b>Beacon</b>${beaconReady(s) ? dot(1) : ''}</button>
    </header>
    <div class="hs-stage hs2-stage">
      <div class="hs-glow" aria-hidden="true"></div>
      <div class="hs2-bubbles" aria-hidden="true"></div>
      <img class="hs-art${enter}" src="${sprite(h.sprite)}" alt="${esc(h.name)}" draggable="false">
      ${leftRail}${rightRail}
    </div>
    ${plate}
    <div class="hs-strip" role="list">${strip}</div>
  </section>`;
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

// ---------------- Barracks ----------------
export function barracksView(s: GameState, ui: UiState): string {
  const tier = E.troopTier(s), mods = A.armyMods(s, null), max = E.maxTrainBatch(s);
  const nextTier = TROOP_TIERS.find((t) => t.tier === tier.tier + 1);
  const w = squadSize(s.wounded);
  return pane(ui, `Pressure Barracks`, `Tier ${tier.tier}${nextTier ? ` · Tier ${nextTier.tier} at Barracks Lv ${nextTier.barracksLevel}` : ''} · batch ${max}. 🛡 Ironclads > 🚀 Sappers > 🎯 Riflemen > 🛡 Ironclads (+50%).`, `
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(290px,1fr))">${TROOP_CLASSES.map((c) => {
      const t = TROOPS[c], n = Math.min(ui.trainCount[c] ?? 10, max);
      return `<div class="tile-card"><div class="row-flex"><img src="${sprite(t.sprite)}" style="width:80px;height:80px;object-fit:contain" alt=""><div><h4>${esc(t.name)}</h4><div class="meta">${t.role} · strong vs ${TROOPS[t.strongVs].name.split(' ').pop()}</div>
        <div class="meta">Home: <b>${fmtNum(s.troops[c])}</b> · ${armyPower({ ironclad: 0, rifleman: 0, sapper: 0, [c]: 1 } as Squad, mods)} power/unit</div></div></div>
        <div class="row-flex"><input type="range" min="1" max="${max}" value="${n}" data-input="train" data-v="${c}" class="grow"><b>${n}</b></div>
        ${costHtml(s, E.trainCost(s, c, n))}<div class="meta">⏱ ${fmtTime(E.trainTime(s, c, n))}</div>
        <button class="btn${tutClass(ui, s, `train-${c}`)}" data-act="train" data-v="${c}" ${s.queues.train ? 'disabled' : ''}>Train ${n}</button></div>`;
    }).join('')}</div>
    <div class="card mt"><div class="row-flex"><span class="grow">🏥 ${w}/${E.hospitalCap(s)} wounded <span class="meta">· overflow casualties die · capacity grows with Barracks & Habitat</span></span>${costHtml(s, { rations: w * 12, orichalcum: Math.ceil(w * 0.4) })}<button class="btn sm" data-act="heal" ${w ? '' : 'disabled'}>Heal all</button></div></div>`);
}

// ---------------- Research ----------------
export function researchView(s: GameState, ui: UiState): string {
  return pane(ui, `Tide Archive`, `Archive Lv ${E.level(s, 'archive')}${E.level(s, 'archive') ? '' : ' — unlocks at Dome Tier 2 (Magma Core Lv 6)'}.`, `
    ${(['Survival', 'Economy', 'Military'] as const).map((b) => `<h3 class="sect">${b}</h3><div class="grid">${RESEARCH.filter((r) => r.branch === b).map((r) => {
      const lvl = s.research[r.id] ?? 0, next = lvl + 1, chk = A.researchCheck(s, r.id);
      return `<div class="tile-card"><h4>${esc(r.name)} <span class="meta">${lvl}/${r.maxLevel}</span></h4><div class="meta">${esc(r.description)}</div><div class="bar"><div style="width:${(lvl / r.maxLevel) * 100}%"></div></div>
        ${next <= r.maxLevel ? `${costHtml(s, E.researchCost(r.id, next))}<div class="meta">⏱ ${fmtTime(E.researchTime(s, r.id, next))}</div><button class="btn sm" data-act="research" data-v="${r.id}" ${chk.ok || chk.short ? '' : 'disabled'}>Research ${next}</button>${chk.ok ? '' : `<div class="reason">${esc(chk.reason)}</div>`}` : '<span class="meta">Mastered</span>'}</div>`;
    }).join('')}</div>`).join('')}`);
}

// ---------------- World map ----------------
function marchComposer(s: GameState, ui: UiState, act: string, target: string, disabledReason?: string) {
  const heroes = HEROES.filter((h) => isRecruited(s.heroes[h.id]));
  const q = clampSquad(s, ui.march);
  return `<div class="card mt"><h3>March · capacity ${A.marchCapacity(s, ui.marchHero || null)}</h3>
    ${TROOP_CLASSES.map((c) => `<div class="row-flex"><span style="width:76px">${c}</span><input type="range" class="grow" min="0" max="${s.troops[c]}" value="${q[c]}" data-input="march" data-v="${c}"><b style="width:44px;text-align:right">${q[c]}</b></div>`).join('')}
    <div class="row-flex mt"><span>Hero</span><select data-input="marchhero" class="grow"><option value="">— none —</option>${heroes.map((h) => `<option value="${h.id}" ${ui.marchHero === h.id ? 'selected' : ''} ${A.heroBusy(s, h.id) ? 'disabled' : ''}>${esc(h.name)} ${'★'.repeat(s.heroes[h.id].stars)}</option>`).join('')}</select></div>
    <div class="row-flex mt"><span class="grow">Power <b>${fmtNum(armyPower(q, A.armyMods(s, ui.marchHero || null)))}</b> · ${squadSize(q)}/${A.marchCapacity(s, ui.marchHero || null)}</span>
      <button class="btn sm ghost" data-act="marchauto">Auto-fill</button><button class="btn" data-act="${act}" data-v="${target}" ${disabledReason ? 'disabled' : ''}>Launch</button></div>${disabledReason ? `<div class="reason">${esc(disabledReason)}</div>` : ''}</div>`;
}
export const clampSquad = (s: GameState, q: Squad): Squad => ({ ironclad: Math.min(q.ironclad, s.troops.ironclad), rifleman: Math.min(q.rifleman, s.troops.rifleman), sapper: Math.min(q.sapper, s.troops.sapper) });

// ---------------- Sonar Radar (Intel) ----------------
const INTEL_ICON: Record<I.IntelKind, string> = { hunt: '🎯', rescue: '🛟', salvage: '⚓', kraken: '🐙' };
const intelArt = (c: I.IntelContact) => (c.monsterId ? SEA_MONSTERS.find((m) => m.id === c.monsterId)?.sprite ?? 'beast_eel' : c.kind === 'rescue' ? 'map_sub_salvage' : c.rarity === 'epic' ? 'map_vent' : 'map_ruin');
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
  return head + (c.status === 'new' ? marchComposer(s, ui, 'inteldispatch', c.id) : '');
}

export function mapView(s: GameState, ui: UiState): string {
  const w = s.world;
  const skin = SKIN_BY_ID[s.skins.equipped];
  const homeColor = skin?.palette?.accent ?? E.domeTier(s).palette.accent;
  const color = (o: string) => (o === 'player' ? w.playerAlliance.color : w.alliances.find((a) => a.id === o)?.color);
  const tagOf = (o: string) => (o === 'player' ? w.playerAlliance.tag : w.alliances.find((a) => a.id === o)?.tag ?? '');
  const sea = seaMapHtml(s, { selectedTile: ui.selectedTile, homeColor, ownerColor: (o) => color(o), ownerTag: (o) => `[${tagOf(o)}]`, intelAlerts: I.intelAlerts(s) });
  const monsters = SEA_MONSTERS.map((b) => `<div class="tile-card"><header class="row-flex"><img src="${sprite(b.sprite)}" style="width:52px;height:52px;object-fit:contain" alt=""><div><h4>${esc(b.name)}</h4>
    <div class="meta">${b.kind === 'guardian' ? 'Trench Kraken' : 'Leviathan'} · Lv ${b.level} · ⚡${b.stamina} · power ${fmtNum(armyPower(b.enemy, { tier: b.tier, attackPct: 0, defensePct: 0, hpPct: 0 }))}${b.rally ? ' · 4 allies join' : ''}</div></div></header>${chips(b.reward)}
    <button class="btn sm" data-act="monster" data-v="${b.id}">${b.rally ? '📯 Start rally' : '🎯 Hunt'}</button></div>`).join('');
  const t = ui.selectedTile ? tileById(w, ui.selectedTile) : null;
  const pickedIntel = ui.selectedTile?.startsWith('intel:') ? I.contactById(s, ui.selectedTile.slice(6)) : undefined;
  const pickedMonster = ui.selectedTile?.startsWith('monster:') ? SEA_MONSTERS.find((b) => b.id === ui.selectedTile!.split(':')[1]) : undefined;
  let detail = `<div class="card"><h3>Territory</h3><p class="meta">Held vents and ruins pay hourly income. ${ownedVents(w).length}/${SANCTUM_REQUIRED_VENTS} needed to assault the Sanctum.</p></div>`;
  if (pickedIntel) detail = intelDetail(s, ui, pickedIntel);
  else if (pickedMonster) {
    const b = pickedMonster;
    detail = `<div class="card"><div class="row-flex"><img src="${sprite(b.sprite)}" style="width:72px;height:72px;object-fit:contain" alt=""><div><h3>${esc(b.name)}</h3><div class="meta">${b.kind === 'guardian' ? 'Trench Kraken · Rally' : 'Leviathan'} · Lv ${b.level} · ⚡${b.stamina}</div></div></div>
      <dl class="kv"><dt>Power</dt><dd>⚔ ${fmtNum(armyPower(b.enemy, { tier: b.tier, attackPct: 0, defensePct: 0, hpPct: 0 }))}</dd>${b.rally ? '<dt>Rally</dt><dd>4 allies join</dd>' : ''}</dl>${chips(b.reward)}
      <button class="btn mt" data-act="monster" data-v="${b.id}">${b.rally ? '📯 Start rally' : '🎯 Hunt'} · send recon sub</button></div>`;
  } else if (t) {
    const chk = canAttackTile(w, t);
    const owner = t.owner === 'player' ? `[${w.playerAlliance.tag}] ${w.playerAlliance.name}` : t.owner === 'neutral' ? 'Feral garrison' : `[${w.alliances.find((a) => a.id === t.owner)!.tag}]`;
    detail = `<div class="card"><h3>${esc(t.name)}${t.level ? ` · Lv ${t.level}` : ''}</h3><dl class="kv"><dt>Holder</dt><dd>${esc(owner)}</dd>
      ${t.kind === 'home' ? `<dt>Dome</dt><dd>${esc(E.domeTier(s).name)}</dd><dt>Skin</dt><dd>${esc(skin?.name ?? 'Standard')}</dd>` : `<dt>Garrison</dt><dd>${squadSize(t.garrison)} · ⚔ ${fmtNum(armyPower(t.garrison, { tier: t.garrisonTier, attackPct: 0, defensePct: 0, hpPct: 0 }))}</dd><dt>Travel</dt><dd>${fmtTime(travelSeconds(w, t))}</dd>`}
      ${RESOURCE_IDS.filter((r) => t.income[r]).map((r) => `<dt>${RESOURCES[r].short}</dt><dd>+${fmtNum(t.income[r]!)}/h</dd>`).join('')}</dl></div>
      ${t.kind === 'trench' ? `<div class="card mt"><h3>Relocate here</h3><p class="meta">Move your dome to (${t.x}, ${t.y}). Shorter marches to nearby vents; raiders lose track of you.</p><button class="btn sm" data-act="relocate" data-v="${t.id}">Targeted relocation · ${V.RELOCATE_TARGETED_GEMS} <i class="cry" aria-hidden="true"></i></button></div>` : ''}
      ${t.kind === 'home' ? `<div class="card mt"><h3>Relocate</h3><p class="meta">Pick an open trench tile for a targeted move, or jump somewhere random.</p><button class="btn sm ghost" data-act="relocate" data-v="">Random relocation · ${V.RELOCATE_RANDOM_GEMS} <i class="cry" aria-hidden="true"></i></button></div>` : ''}
      ${t.kind === 'home' || t.kind === 'trench' ? '' : marchComposer(s, ui, 'attacktile', t.id, chk.ok ? undefined : chk.reason)}`;
  }
  const close = `<button class="bs-close" data-act="seltile" data-v="" aria-label="Close">✕</button>`;
  const tileSheet = ui.selectedTile && (t || pickedIntel || pickedMonster)
    ? `<section class="bsheet map-sheet" aria-label="Target">${close}<div class="bs-body" data-keep="sheet">${detail}</div></section>` : '';
  const hunts = ui.mapPanel === 'hunts' ? `<div class="sheet-scrim" data-act="mappanel" data-v="" aria-hidden="true"></div>
    <section class="bsheet map-sheet" aria-label="Leviathans and Krakens"><header class="bs-head"><div class="bs-title"><h3>Leviathans & Kraken Rallies</h3><span class="meta">Pick a target, then send a march</span></div><button class="bs-close" data-act="mappanel" data-v="" aria-label="Close">✕</button></header>
    <div class="bs-body" data-keep="sheet"><div class="grid">${monsters}</div>${marchComposer(s, ui, 'noop', '', 'Pick a Leviathan or Kraken above to send this march')}</div></section>` : '';
  return `<div class="map-screen">${sea}
    <div class="map-float r">
      <button class="city-btn" data-act="mappanel" data-v="hunts" title="Leviathans & Trench Kraken rallies"><span aria-hidden="true">🐙</span><small>Hunts</small></button>
      <button class="city-btn" data-act="tab" data-v="raids" title="Raid other commanders"><span aria-hidden="true">🗡</span><small>Raids</small></button>
    </div>
    ${tileSheet}${hunts}
  </div>`;
}

// ---------------- Alliance & leaderboards ----------------
export function allianceView(s: GameState, ui: UiState): string {
  const you = { power: A.totalPower(s), obelisk: E.obeliskLevel(s), arena: s.arena.rating };
  const lb = leaderboard(s, ui.board, you);
  const fmtV = (v: number) => (ui.board === 'obelisk' ? `Lv ${v}` : fmtNum(v));
  const rows = lb.rows.slice(0, 10).concat(lb.yourRank > 10 ? [lb.rows[lb.yourRank - 1]] : []);
  const live = ui.net?.boards[ui.board];
  const liveTable = live ? `<table class="board">${live.rows.slice(0, 10).concat(live.you && live.you.rank > 10 ? [live.you] : []).map((r) => `<tr class="${r.you ? 'you' : ''}"><td>#${r.rank}</td><td>${esc(r.name)}${r.you ? ' (you)' : ''}</td><td></td><td>${fmtV(r.value)}</td></tr>`).join('') || '<tr><td class="meta">No ranked players yet</td></tr>'}</table>
      <div class="meta mt">Live server ranking${live.you ? ` · your rank <b>#${live.you.rank}</b>` : ''}</div>` : '';
  const opps = A.arenaOpponents(s);
  const head = ui.net ? realAlliancePanel(s, ui) : `<p class="sub">[${s.world.playerAlliance.tag}] ${s.world.playerAlliance.name} · ${s.world.playerAlliance.members} members · help timers reduce by 1 min or 1% each (up to ${A.maxHelps(s)} helps).</p>`;
  return pane(ui, 'Covenant & Rankings', '', `${head}
    <div class="two-col"><div class="card"><h3>Leaderboards</h3>
      <div class="store-cats">${(['power', 'obelisk', 'arena'] as Board[]).map((b) => `<button data-act="board" data-v="${b}" class="${ui.board === b ? 'active' : ''}">${b === 'power' ? 'Global Power' : b === 'obelisk' ? 'Magma Core Level' : 'Arena Rating'}</button>`).join('')}</div>
      ${liveTable || `<table class="board">${rows.map((r) => `<tr class="${(r as { you?: boolean }).you ? 'you' : ''}"><td>#${r.rank}</td><td>${esc(r.name)}</td><td>[${r.alliance}]</td><td>${fmtV(r.value)}</td></tr>`).join('')}</table>
      <div class="meta mt">Your rank: <b>#${lb.yourRank}</b>${lb.nextGap ? ` · ${fmtV(lb.nextGap)} more to pass #${lb.yourRank - 1}` : ''}</div>`}</div>
    <div class="card"><h3>Arena · ${A.arenaAttemptsLeft(s)}/${A.ARENA_DAILY} attempts today</h3><p class="meta">Rating ${s.arena.rating}. Attempts reset daily.</p>
      ${opps.map((o, i) => `<div class="quest"><div class="grow"><b>${esc(o.name)}</b> <span class="meta">rating ${o.rating} · power ${fmtNum(o.power)}</span></div><button class="btn sm" data-act="arena" data-v="${i}" ${A.arenaAttemptsLeft(s) ? '' : 'disabled'}>Fight</button></div>`).join('')}
      ${reportCard(s)}</div></div>`);
}

/** Server mode: your real alliance (or the list to join / form one) and chat. */
function realAlliancePanel(s: GameState, ui: UiState): string {
  const net = ui.net!, a = net.alliances;
  let left: string;
  if (!a) left = '<div class="card"><p class="meta">Loading covenants…</p></div>';
  else if (a.mine) {
    const m = a.mine;
    left = `<div class="card"><h3>[${esc(m.tag)}] ${esc(m.name)} · ${m.members}/${m.max}</h3>${m.description ? `<p class="meta">${esc(m.description)}</p>` : ''}
      <table class="board">${m.roster.map((r) => `<tr class="${r.you ? 'you' : ''}"><td>${r.role === 'leader' ? '👑' : r.role === 'officer' ? '★' : ''}</td><td>${esc(r.name)}${r.you ? ' (you)' : ''}</td><td>Lv ${r.obelisk}</td><td>${fmtNum(r.power)}</td></tr>`).join('')}</table>
      <p class="meta mt">Covenant members can't raid each other. Help timers still come from your crew.</p>
      <button class="btn sm ghost mt" data-act="allileave">Leave covenant</button></div>`;
  } else {
    left = `<div class="card"><h3>Join a covenant</h3>${a.open.map((g) => `<div class="quest"><div class="grow"><b>[${esc(g.tag)}] ${esc(g.name)}</b> <span class="meta">${g.members}/${g.max} members</span>${g.description ? `<div class="meta">${esc(g.description)}</div>` : ''}</div><button class="btn sm" data-act="allijoin" data-v="${g.id}">Join</button></div>`).join('') || '<p class="meta">No open covenants yet — found the first one!</p>'}
      <h3 class="mt">Found a covenant · 500 <i class="cry" aria-hidden="true"></i></h3>
      <div class="row-flex"><input class="txt grow" data-input="f-alliname" maxlength="24" placeholder="Covenant name" value="${esc(ui.forms.alliName)}"><input class="txt" style="width:80px" data-input="f-allitag" maxlength="4" placeholder="TAG" value="${esc(ui.forms.alliTag)}"></div>
      <button class="btn mt" data-act="allicreate" ${s.gems < 500 ? 'disabled' : ''}>Found covenant</button></div>`;
  }
  const c = net.chat;
  const canAlliance = !!a?.mine;
  // SYSTEM: game dispatches (raids, battle results, builds) rather than player chat.
  const sysMsgs = s.log.slice(0, 40).map((l) => `<div class="chat-msg sys"><div class="chat-head"><b>SYSTEM</b> <span class="meta">${new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div><div>${esc(l.text)}</div></div>`).join('');
  const msgs = c.messages.map((m) => `<div class="chat-msg ${m.you ? 'you' : ''}"><div class="chat-head"><b>${esc(m.name)}</b>${m.tag ? ` <span class="meta">[${esc(m.tag)}]</span>` : ''} <span class="meta">${new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      ${m.you ? '' : `<span class="grow"></span><button class="link" data-act="chatreport" data-v="${m.id}" data-sender="${m.senderId}" title="Report">⚑</button><button class="link" data-act="chatblock" data-v="${m.senderId}" title="Block">🚫</button>`}</div><div class="chat-text">${esc(m.text)}</div></div>`).join('') || '<p class="meta">No messages yet. Say hello!</p>';
  const chat = `<div class="card chat"><h3>Chat</h3><div class="store-cats"><button data-act="chatchan" data-v="world" class="${c.channel === 'world' ? 'active' : ''}">WORLD</button><button data-act="chatchan" data-v="alliance" class="${c.channel === 'alliance' ? 'active' : ''}" ${canAlliance ? '' : 'disabled'}>COVENANT</button><button data-act="chatchan" data-v="system" class="${c.channel === 'system' ? 'active' : ''}">SYSTEM</button></div>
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
    ${sku.limit ? `<div class="meta">${rem}/${sku.limit.count} left (${sku.limit.window})</div>` : ''}
    <button class="btn ${sku.price.kind !== 'real' ? 'glow' : ''}" data-act="buy" data-v="${sku.sku}" ${rem > 0 ? '' : 'disabled'}>${priceHtml(store.displayPrice(sku))}</button></div>`;
}

export function storeView(s: GameState, ui: UiState, store: StoreService): string {
  const lvl = vipLevel(s.vipPoints), perks = vipPerks(s), nxt = nextVipTier(s.vipPoints);
  const cats: { id: StoreCategory | 'all'; n: string }[] = [
    { id: 'all', n: 'All' }, { id: 'offers', n: 'Limited' }, { id: 'featured', n: 'Featured' }, { id: 'vip', n: 'VIP' }, { id: 'builder', n: 'Builder' }, { id: 'monthly', n: 'Supply Cards' },
    { id: 'pass', n: 'Relic Pass' }, { id: 'skins', n: 'Dome Skins' }, { id: 'shields', n: 'Shields' }, { id: 'heroes', n: 'Heroes' }, { id: 'speedups', n: 'Speed-ups' }, { id: 'batteries', n: '🔋 Batteries' }, { id: 'gems', n: 'Crystals' },
  ];
  const show = (c: StoreCategory) => ui.storeCat === 'all' || ui.storeCat === c;
  const offers = activeOffers(s);
  const skus = store.listOffers(s).filter((x) => show(x.category) && x.category !== 'skins');
  const pl = passLevel(s.seasonPass.xp);
  const vipCard = `<div class="card"><h3>VIP ${lvl}${lvl < 12 ? ` → ${lvl + 1}` : ' · MAX'}</h3>
    <div class="row-flex"><div class="bar grow"><div style="width:${nxt ? Math.min(100, ((s.vipPoints - VIP_TIERS[lvl].pointsRequired) / (nxt.pointsRequired - VIP_TIERS[lvl].pointsRequired)) * 100) : 100}%"></div></div><span class="meta">${fmtNum(s.vipPoints)}${nxt ? `/${fmtNum(nxt.pointsRequired)}` : ''}</span></div>
    <div class="meta mt">Build +${perks.buildSpeedPct}% · Research +${perks.researchSpeedPct}% · Train +${perks.trainSpeedPct}% · Prod +${perks.productionPct}% · ATK +${perks.troopAttackPct}% · Free finish ≤${perks.freeFinishMinutes}m · +${perks.extraMarches} marches · +${perks.staminaCapBonus} stamina cap${perks.autoGatherPerHour ? ` · Auto-gather ${fmtNum(perks.autoGatherPerHour)}/h` : ''}${perks.autoClaimIdle ? ' · Auto-collect' : ''}</div>
    ${nxt ? `<div class="meta">Next: ${nxt.autoGatherPerHour && !perks.autoGatherPerHour ? '<b>Auto-gather drones</b> · ' : ''}${nxt.extraMarches > perks.extraMarches ? '<b>+1 march queue</b> · ' : ''}build +${nxt.buildSpeedPct}%, free finish ≤${nxt.freeFinishMinutes}m</div>` : ''}
    <details class="mt"><summary class="meta">All 12 VIP tiers</summary><table class="board">${VIP_TIERS.slice(1).map((t) => `<tr class="${t.level === lvl ? 'you' : ''}"><td>VIP ${t.level}</td><td>${fmtNum(t.pointsRequired)} pts</td><td>+${t.buildSpeedPct}% build</td><td>+${t.extraMarches} march</td><td>${t.autoGatherPerHour ? fmtNum(t.autoGatherPerHour) + '/h' : '—'}</td></tr>`).join('')}</table></details></div>`;
  const cards = (['basic', 'elite'] as const).map((t) => A.cardActive(s, t) ? `<div class="card"><h3>${t === 'elite' ? 'Elite ' : ''}Supply Card</h3><div class="meta">${Math.ceil((s.monthlyCards[t].until - s.now) / 86400000)} days left</div>${A.canClaimCard(s, t) ? `<button class="btn sm glow mt" data-act="claimcard" data-v="${t}">Claim today</button>` : '<div class="meta">Claimed today</div>'}</div>` : '').join('');
  const pass = show('pass') ? `<div class="card mt"><h3>Season Relic Pass · S${s.seasonPass.season} ${s.seasonPass.premium ? '<span class="tag badge">PREMIUM</span>' : ''}</h3>
    <div class="row-flex"><b>Lv ${pl}/${PASS_LEVELS}</b><div class="bar grow"><div style="width:${pl >= PASS_LEVELS ? 100 : s.seasonPass.xp % XP_PER_LEVEL}%"></div></div><span class="meta">ends in ${fmtTime((s.seasonPass.startedAt + 30 * 86400000 - s.now) / 1000)}</span></div>
    <div class="pass-track mt">${PASS_TRACK.map((p) => { const r = pl >= p.level, cf = s.seasonPass.claimedFree.includes(p.level), cp = s.seasonPass.claimedPremium.includes(p.level); const skin = p.premium.some((g) => g.type === 'skin');
      return `<div class="pass-lv ${r ? 'reached' : ''} ${skin ? 'skin' : ''}"><b>Lv ${p.level}</b><span>${p.free.map(grantLabel).join(', ')}</span><button class="btn sm ghost" data-act="passclaim" data-v="${p.level}" data-track="free" ${r && !cf ? '' : 'disabled'}>${cf ? '✓' : 'Free'}</button>
        <span class="prem">${p.premium.map(grantLabel).join(', ')}</span><button class="btn sm" data-act="passclaim" data-v="${p.level}" data-track="premium" ${r && !cp && s.seasonPass.premium ? '' : 'disabled'}>${cp ? '✓' : s.seasonPass.premium ? 'Claim' : 'Locked'}</button></div>`; }).join('')}</div></div>` : '';
  const skins = show('skins') ? `<h3 class="sect">Dome Skins · visible in base & on the world map</h3><div class="grid">${DOME_SKINS.map((sk) => {
    const owned = s.skins.owned.includes(sk.id), eq = s.skins.equipped === sk.id;
    const pal = { ...E.domeTier(s).palette, ...(sk.palette ?? {}) };
    const sw = `<div class="swatch" style="--f:${pal.frame};--fh:${pal.frameHi};--g:${pal.glass};--l:${pal.light}"><span></span></div>`;
    const cta = owned ? `<button class="btn sm ${eq ? 'ghost' : 'glow'}" data-act="equipskin" data-v="${sk.id}" ${eq ? 'disabled' : ''}>${eq ? 'Equipped' : 'Equip'}</button>`
      : sk.source === 'pass' ? '<span class="meta">Season Relic Pass reward</span>' : sk.sku ? `<button class="btn sm" data-act="buy" data-v="${sk.sku}">${store.displayPrice(store.listOffers(s).find((x) => x.sku === sk.sku) ?? ({ price: { kind: 'free' } } as Sku))}</button>` : '';
    return `<div class="tile-card skin">${sw}<h4>${esc(sk.name)}</h4><div class="meta">${esc(sk.description)}</div>${sk.bonus ? `<div class="meta">${esc(sk.bonus)}</div>` : ''}${cta}</div>`;
  }).join('')}</div>` : '';
  return pane(ui, `Abyssal Exchange`, `Mock payment provider — no real charges. Real-money purchases grant VIP points (100/USD).${paidRandomAllowed(s.compliance) ? '' : ' Randomized paid items are hidden in your region.'}`, `
    <div class="store-cats">${cats.map((c) => `<button data-act="storecat" data-v="${c.id}" class="${ui.storeCat === c.id ? 'active' : ''}">${c.n}</button>`).join('')}</div>
    ${show('offers') && offers.length ? `<h3 class="sect">⏳ Limited-time offers</h3><div class="grid">${offers.map((o) => offerCard(s, o, store)).join('')}</div>` : ''}
    ${show('vip') || show('monthly') ? `<div class="two-col">${show('vip') ? vipCard : ''}<div>${show('monthly') ? cards : ''}</div></div>` : ''}
    <div class="grid mt">${skus.map((x) => skuCard(s, x, store)).join('') || ''}</div>
    ${pass}${skins}`);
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
  } else if (m.kind === 'preview') body = previewModal(s);
  else if (m.kind === 'beacon') body = beaconModal(s, ui);
  else if (m.kind === 'recruit') body = `<h2>Recruitment</h2><div class="recruit-results">${m.results.map((r) => `<div class="rr rar-${r.rarity}"><img src="${sprite(r.sprite)}" alt=""><b>${esc(r.name)}</b><span>${r.rarity.toUpperCase()}${r.pity ? ' · PITY' : ''}</span><span class="meta">${r.dup ? `+${r.shards} shards` : 'NEW!'}</span></div>`).join('')}</div><button class="btn big mt" data-act="beacon">📡 Back to the Beacon</button>`;
  else if (m.kind === 'report' && s.lastReport) body = `<h2>${esc(s.lastReport.title)}</h2>${reportTable(s.lastReport)}`;
  else if (m.kind === 'intro') body = `<div class="intro"><span class="intro-core" style="${artThumb('p_obelisk')}" aria-hidden="true"></span><h2>Abysmal Dominion</h2>${INTRO_LORE.map((l) => `<p>${esc(l)}</p>`).join('')}<button class="btn big glow" data-act="closemodal">${t('intro.begin')}</button></div>`;
  else if (m.kind === 'settings') {
    const a = audioPrefs();
    const tog = (act: string, on: boolean, label: string, help = '') => `<label class="toggle"><input type="checkbox" data-input="${act}" ${on ? 'checked' : ''}><span><b>${esc(label)}</b>${help ? `<small>${esc(help)}</small>` : ''}</span></label>`;
    body = `<h2>${t('settings.title')}</h2>
      ${tog('sfx', a.sfx, t('settings.sfx'))}${tog('music', a.music, t('settings.music'))}${tog('notify', notificationsEnabled(), t('settings.notify'), t('settings.notifyHelp'))}
      <label class="toggle"><span><b>Commander name</b><small>3–16 letters or numbers</small></span><input class="txt" data-input="f-rename" maxlength="16" value="${esc(ui.forms.rename || s.commander)}"><button class="btn sm" data-act="rename">Save</button></label>
      <label class="toggle"><span><b>${t('settings.lang')}</b></span><select data-input="lang">${LANGS.map((l) => `<option value="${l.id}" ${getLang() === l.id ? 'selected' : ''}>${l.name}</option>`).join('')}</select></label>
      <div class="mt">${m.canInstall ? `<button class="btn glow" data-act="install">${t('settings.install')}</button>` : `<p class="meta">${t('settings.installed')}</p>`}</div>
      <p class="meta mt">Region: ${esc(s.compliance.region)} · Pop-up cap ${s.compliance.popupDailyCap}/day · Save v${s.version}</p>`;
  }
  else if (m.kind === 'gear') body = gearModal(s, m.heroId, m.slot);
  else if (m.kind === 'battery') body = batteryModal(s);
  else if (m.kind === 'radar') body = radarModal(s);
  else if (m.kind === 'odds') body = `<h2>Published Odds</h2><table class="board"><tr><td></td><td>Rare</td><td>Epic</td><td>Mythic</td><td>Pity</td></tr>
    ${(['silver', 'gold'] as const).map((k) => `<tr><td>${k} key</td><td>${(KEY_ODDS[k].rare * 100).toFixed(1)}%</td><td>${(KEY_ODDS[k].epic * 100).toFixed(1)}%</td><td>${(KEY_ODDS[k].mythic * 100).toFixed(1)}%</td><td>${k === 'silver' ? `Epic every ${PITY.silverEpic}` : `Mythic by ${PITY.goldMythic}`}</td></tr>`).join('')}</table>
    <p class="meta mt">Heroes within a rarity are equally likely. Duplicates convert to shards.</p>`;
  void store;
  return `<div class="modal-back" data-act="closemodal"><div class="modal ${m.kind}" data-stop>${body}<button class="modal-x" data-act="closemodal">✕</button></div></div>`;
}

// ---------------- Raids (PvP) ----------------
export function raidsView(s: GameState, ui: UiState): string {
  const targets = V.pvpTargets(s);
  const sel = targets.find((t) => t.id === ui.selectedTarget) ?? null;
  const prot = V.protectedNow(s), peace = V.inPeace(s);
  const status = `<div class="card"><h3>Dome Defense</h3><dl class="kv">
    <dt>Status</dt><dd>${prot ? (peace && !V.shielded(s) ? '🕊 Newcomer peace' : '🛡 Shielded') : '<span style="color:var(--danger)">Exposed</span>'}</dd>
    ${prot ? `<dt>Protected for</dt><dd data-until="${Math.max(s.pvp.shieldUntil, s.pvp.peaceUntil)}">${fmtTime((Math.max(s.pvp.shieldUntil, s.pvp.peaceUntil) - s.now) / 1000)}</dd>` : ''}
    <dt>Home garrison</dt><dd>${fmtNum(squadSize(s.troops))} · ⚔ ${fmtNum(A.homePower(s))}</dd>
    <dt>Habitat wall bonus</dt><dd>+${(E.level(s, 'dome') * 1.5).toFixed(1)}% DEF</dd>
    <dt>Vault-protected</dt><dd>${fmtNum(E.vaultProtected(s))} of each resource</dd>
    <dt>Infirmary</dt><dd>${squadSize(s.wounded)}/${E.hospitalCap(s)}</dd></dl>
    <p class="meta mt">${peace ? 'Attacking another commander ends newcomer peace immediately.' : 'Losing a defense raises a 30-minute emergency shield. Raiders take 25% of unprotected resources.'}</p>
    <div class="row-flex mt"><button class="btn sm" data-act="buy" data-v="shield_8h">🛡 8h · 400 <i class="cry" aria-hidden="true"></i></button><button class="btn sm" data-act="buy" data-v="shield_24h">🛡 24h · 1,000 <i class="cry" aria-hidden="true"></i></button><button class="btn sm ghost" data-act="gotostore" data-v="shields">More</button></div></div>`;
  const list = targets.map((t) => {
    const sc = V.isScouted(s, t.id);
    const ep = armyPower(t.squad, t.defense);
    return `<button class="hero-card target ${sel?.id === t.id ? 'sel' : ''}" data-act="seltarget" data-v="${t.id}"><div class="tgt-dome t${Math.min(5, Math.ceil(t.obelisk / 5.5))}"></div>
      <div class="grow"><b>${esc(t.name)}</b> <span class="meta">[${t.alliance}]</span><div class="meta">Magma Core Lv ${t.obelisk} · ${fmtTime(V.raidTravelSeconds(s, t))} away</div>
      <div class="meta">${t.shielded ? '🛡 Shielded' : sc ? `⚔ ${fmtNum(ep)} · loot ~${fmtNum(RESOURCE_IDS.reduce((a, r) => a + (t.loot[r] ?? 0), 0) * V.RAID_LOOT_PCT * 2)}` : '❔ Unscouted'}</div></div></button>`;
  }).join('') || '<p class="meta">No commanders in range.</p>';
  let detail = '<div class="card"><h3>Pick a target</h3><p class="meta">Scout first: raiding blind is how armies die.</p></div>';
  if (sel) {
    const sc = V.isScouted(s, sel.id);
    detail = `<div class="card"><h3>${esc(sel.name)} [${sel.alliance}]</h3><dl class="kv"><dt>Magma Core</dt><dd>Lv ${sel.obelisk} · ${esc(domeName(sel.obelisk))}</dd>
      <dt>Commander power</dt><dd>${fmtNum(sel.power)}</dd>
      ${sc ? `<dt>Garrison</dt><dd>${TROOP_CLASSES.map((c) => `${sel.squad[c]} ${c}`).join(' · ')}</dd><dt>Defense power</dt><dd>${fmtNum(armyPower(sel.squad, sel.defense))}</dd>
        ${RESOURCE_IDS.map((r) => `<dt>${RESOURCES[r].short} lootable</dt><dd>${fmtNum((sel.loot[r] ?? 0) * V.RAID_LOOT_PCT * 2)}</dd>`).join('')}` : '<dt>Garrison</dt><dd>Unknown</dd>'}</dl>
      <div class="row-flex mt">${costHtml(s, V.scoutCost(s))}<button class="btn sm ghost" data-act="scout" data-v="${sel.id}">📡 Scout</button></div></div>
      ${marchComposer(s, ui, 'raid', sel.id, sel.shielded ? 'Target is shielded' : undefined)}`;
  }
  const real = ui.net ? realRaidPanel(s, ui) : null;
  if (real?.detail) detail = real.detail;
  const hist = s.pvp.history.map((h) => `<div class="quest ${h.won ? 'ready' : ''}"><div class="grow"><b>${h.dir === 'out' ? '⚔ Raided' : '🛡 Defended vs'} ${esc(h.name)}</b> <span class="meta">${h.won ? 'WIN' : 'LOSS'}</span></div><span class="meta">${RESOURCE_IDS.reduce((a, r) => a + (h.loot[r] ?? 0), 0) ? `${h.dir === 'out' ? '+' : '−'}${fmtNum(RESOURCE_IDS.reduce((a, r) => a + (h.loot[r] ?? 0), 0))} res` : ''}</span></div>`).join('') || '<p class="meta">No raids yet.</p>';
  return pane(ui, `Raids`, `Strike rival commanders for resources and Trench Kill points — and keep your own dome defended.`, `
    <div class="two-col"><div>${status}<div class="card"><h3>Raid history · ${s.pvp.wins} wins</h3>${hist}</div></div>
    <div>${real?.list ?? ''}<div class="card"><h3>${ui.net ? 'Trench raiders (computer-controlled)' : 'Commanders in range'}</h3><div class="hero-list">${list}</div></div>${detail}</div></div>${reportCard(s)}`);
}

/** Server mode: real commanders you can scout and raid. */
function realRaidPanel(s: GameState, ui: UiState): { list: string; detail: string | null } {
  const net = ui.net!;
  const items = net.targets == null ? '<p class="meta">Searching the trench…</p>'
    : net.targets.map((t) => `<button class="hero-card target ${ui.selectedTarget === 'real:' + t.id ? 'sel' : ''}" data-act="seltarget" data-v="real:${t.id}"><div class="tgt-dome t${Math.min(5, Math.ceil(t.obelisk / 5.5))}"></div>
      <div class="grow"><b>${esc(t.name)}</b> ${t.alliance ? `<span class="meta">[${esc(t.alliance)}]</span>` : ''}<div class="meta">Magma Core Lv ${t.obelisk} · ⚔ ${fmtNum(t.power)} · ${fmtTime(t.travelSec)} away</div>
      <div class="meta">${t.protected ? '🛡 Protected' : !t.inRange ? 'Out of range (±5 Magma Core levels)' : net.intel[t.id] ? `Scouted · defense ${fmtNum(net.intel[t.id].defensePower)}` : '❔ Unscouted'}</div></div></button>`).join('') || '<p class="meta">No other players yet — invite friends to the trench!</p>';
  const list = `<div class="card"><h3>Real commanders <button class="btn sm ghost" data-act="refreshtargets" style="float:right">↻</button></h3><div class="hero-list">${items}</div></div>`;
  const id = ui.selectedTarget?.startsWith('real:') ? ui.selectedTarget.slice(5) : null;
  const t = id ? net.targets?.find((x) => x.id === id) : null;
  if (!t) return { list, detail: null };
  const intel = net.intel[t.id];
  const blocked = t.protected ? 'Target is protected by a shield' : !t.inRange ? 'Target is out of range' : undefined;
  const detail = `<div class="card"><h3>${esc(t.name)}${t.alliance ? ` [${esc(t.alliance)}]` : ''} <span class="pill net online" style="font-size:11px">Player</span></h3><dl class="kv">
      <dt>Magma Core</dt><dd>Lv ${t.obelisk} · ${esc(domeName(t.obelisk))}</dd><dt>Commander power</dt><dd>${fmtNum(t.power)}</dd><dt>Travel</dt><dd>${fmtTime(t.travelSec)} — they will see you coming</dd>
      ${intel ? `<dt>Garrison</dt><dd>${TROOP_CLASSES.map((c) => `${intel.troops[c]} ${c}`).join(' · ')}</dd><dt>Defense power</dt><dd>${fmtNum(intel.defensePower)}</dd>
        ${RESOURCE_IDS.map((r) => `<dt>${RESOURCES[r].short} lootable</dt><dd>${fmtNum(intel.lootable[r] ?? 0)}</dd>`).join('')}` : '<dt>Garrison</dt><dd>Unknown — scout first</dd>'}</dl>
      <div class="row-flex mt">${costHtml(s, V.scoutCost(s))}<button class="btn sm ghost" data-act="scoutreal" data-v="${t.id}" ${t.inRange ? '' : 'disabled'}>📡 Scout</button></div></div>
    ${marchComposer(s, ui, 'raidreal', t.id, blocked)}`;
  return { list, detail };
}
const domeName = (o: number) => ['Salvage Bathysphere', 'Pressurized Brass Habitat', 'Sunken Vault Sanctuary', 'Orichalcum Spire Citadel', 'Sovereign Abyssal Metropolis'][Math.min(4, Math.max(0, o <= 5 ? 0 : o <= 10 ? 1 : o <= 15 ? 2 : o <= 20 ? 3 : 4))];
