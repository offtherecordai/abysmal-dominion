/** The fixed chrome round every screen: top bar, alert slots, quest tracker, bottom dock and the queues drawer. */
import { avatarUrl } from './avatar';
import { ownAvatar } from '../core/avatar';
import { stormChip, stormRailChip } from './stormui';
import { goKey } from './screens';
import { linkCoords } from './coords';
import { BUILDINGS } from '../data/buildings';
import { SEA_MONSTERS } from '../data/content';
import { RESEARCH_BY_ID } from '../data/research';
import { RESOURCES } from '../data/resources';
import { TROOPS, squadSize, type TroopClass } from '../data/troops';
import * as A from '../core/actions';
import { armyPower } from '../core/combat';
import * as E from '../core/economy';
import { fmtCompact, fmtNum, fmtTime } from '../core/format';
import * as P from '../core/progress';
import { NODE_NAME, nodeById } from '../core/gather';
import { type GameState } from '../core/state';
import { tileById } from '../core/world';
import { activeOffers } from '../monetization/offers';
import { prestigeLevel } from '../monetization/prestige';
import { youAreLordAbyss } from '../core/reign';
import { crownIcon } from './icons';
import * as V from '../core/pvp';
import * as G from '../core/veil';
import { veilChip } from './veil';
import { breachChip } from './breach';
import { veilIcon } from './veilfx';
import { t } from '../platform/i18n';
import { activeMotd } from '../platform/liveops';
import { O2, RES_ART, esc, sprite, uiSprite, withItemIcons } from './html';
import * as Wd from '../core/warden';
import { refits } from '../core/drydock';
import { DOCK_ROW, dot, marchUnlock, queueBox } from './common';
import { engageChips } from './engage';
import type { Tab, UiState } from './types';

// ---------------- Chrome: locked mobile viewport ----------------
const DOCK_ICON: Record<string, string> = {
  base: '<path d="M3 19h18M5 19v-5a7 7 0 0 1 14 0v5M12 7V4M9 19v-3h6v3"/>',
  heroes: '<path d="M12 3a5 5 0 0 1 5 5v2H7V8a5 5 0 0 1 5-5zM7 10l1 4h8l1-4M6 21c0-3 3-5 6-5s6 2 6 5"/>',
  map: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2"/>',
  sublevel: '<path d="M4 4c6 0 10 2 10 5s-8 3-8 6 4 5 12 5"/><circle cx="4" cy="4" r="1.6"/><circle cx="14" cy="9" r="1.6"/><circle cx="7" cy="15" r="1.6"/><circle cx="18" cy="20" r="2.2"/>',
  quests: '<path d="M7 3h10v18H7z"/><path d="M10 8h4M10 12h4M10 16h2"/><path d="M4 6l1.5 1.5L8 5"/>',
  covenant: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
  events: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.6 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
  store: '<path d="M4 9h16l-1.2 11H5.2z"/><path d="M8.5 9V7.5a3.5 3.5 0 0 1 7 0V9"/><path d="M9 13.5a3 3 0 0 0 6 0"/>',
};
/** One short word per dock button: the Trench Map and the Sub-Level Push have their own dock labels so nothing is cut off. */
const dockLabel = (tab: Tab) => (tab === 'map' || tab === 'sublevel' ? t(`dock.${tab}`) : t(`tab.${tab}` as Parameters<typeof t>[0]).split(/\s(?:&|y|e|und)\s/)[0]);

export function hudTop(s: GameState, ui: UiState): string {
  const prod = E.productionPerHour(s), cap = E.storageCap(s);
  const order = ['ventgas', 'obsidian', 'orichalcum', 'isotope', 'rations'] as const;
  const res = order.map((r) => { const tip = `${RESOURCES[r].name}: ${prod[r] >= 0 ? '+' : ''}${fmtNum(prod[r])}/h · storage ${fmtNum(cap)}`;
    return `<button class="hr r-${r}${s.resources[r] >= cap ? ' cap' : ''}${prod[r] < 0 ? ' neg' : ''}" data-act="tip" data-v="${tip}" title="${tip}">
    <img class="hr-ic" src="${uiSprite(RES_ART[r])}" alt="" draggable="false"><b data-res="${r}" data-compact>${fmtCompact(s.resources[r])}</b><small>${RESOURCES[r].short}</small></button>`; }).join('');
  const prot = G.veiled(s);
  const net = ui.net ? ` net-${ui.net.status}` : '';
  return `<header class="hud-top">
    <button class="hp-power${net}" data-act="profile" title="Commander · Total power · Prestige ${prestigeLevel(s.prestigePoints)}${prot ? ' · Ghost Veil active' : ''}">
      <span class="hp-ava"><span class="hp-core hp-face" style="background-image:url('${esc(avatarUrl(ownAvatar(s), s.commander))}')" aria-hidden="true"></span><i>P${prestigeLevel(s.prestigePoints)}</i>${prot ? `<em class="hp-veil" aria-label="Ghost Veil active">${veilIcon()}</em>` : ''}${youAreLordAbyss(s) ? `<u class="hp-crown" title="Lord Abyss">${crownIcon}</u>` : ''}</span>
      <span class="hp-num"><small>Power</small><b>${fmtNum(A.totalPower(s))}</b></span></button>
    <div class="hr-strip">
    <button class="hr cry-hr" data-act="tip" data-v="Crystals: ${fmtNum(s.crystals)} · the premium currency, earned from quests, chests and events" title="Crystals: ${fmtNum(s.crystals)}"><i class="cry-res"></i><b>${fmtCompact(s.crystals)}</b></button>
    ${res}
    </div>
    <button class="hr charge-hr o2-hr${s.charge > E.chargeCap(s) ? ' over' : ''}" data-act="batteryprompt" title="${s.charge > E.chargeCap(s) ? `Oxygen overflow: ${Math.floor(s.charge)} of ${E.chargeCap(s)} (from canisters and refills, all yours). Natural regen pauses until you are under the cap.` : 'Oxygen (O₂): +1 every 5 minutes. Hunts, rallies and sonar use it. Tap to refill.'}" aria-label="Oxygen ${Math.floor(s.charge)} of ${E.chargeCap(s)}: refill">${O2}<b data-charge>${Math.floor(s.charge)}</b><small>/${E.chargeCap(s)}</small><span class="o2-plus" aria-hidden="true">+</span></button>
  </header>`;
}

/** Compact alert icons on the right edge of the screen: surges, raids and limited offers (these replace the old stacked heralds). */
export function alertRail(s: GameState, ui: UiState): string {
  const out: string[] = [];
  // The rail floats over the two HUD screens only. On list screens it sat on top of tabs, values and buttons and took their taps.
  const hud = ui.tab === 'base' || ui.tab === 'map';
  // The Ghost Veil buff rides the rail on the two HUD screens; menu panes carry it on the avatar badge instead.
  const gv = ui.tab === 'base' || ui.tab === 'map' ? veilChip(s) : ''; if (gv) out.push(gv);
  // A burning dome: the burn timer and hull reading, on the same two screens.
  const tb = ui.tab === 'base' || ui.tab === 'map' ? breachChip(s) : ''; if (tb) out.push(tb);
  // On the Dome: the AFK Salvage Chest, the 7-Day sign-in and Sonar Intel (the Trench Map has its own radar).
  if (ui.tab === 'base' && s.tutorial.done) out.push(...engageChips(s));
  const sg = E.surgeAt(s), th = E.thermal(s);
  if (sg) out.push(`<button class="al-chip ${sg.active ? 'danger' : 'warn'}" data-act="thermal" title="${esc(sg.name)} ${sg.active ? 'is hitting the dome' : 'incoming'} · heat ${th.heat} vs demand ${th.demand}${th.balance < 0 ? ' · integrity dropping: upgrade the Magma Core or Thermal Exchanger' : ''}">
    <span class="al-ico" aria-hidden="true">❄</span><b data-until="${sg.active ? sg.endAt : sg.startAt}">${fmtTime(((sg.active ? sg.endAt : sg.startAt) - s.now) / 1000)}</b><small>${sg.active ? 'Surge' : 'Cold'}</small></button>`);
  else if (s.thermal.gasOut) out.push(`<button class="al-chip danger" data-act="selplotgo" data-v="o2" title="Hydrothermal Gas depleted: the Magma Core runs at 25% heat. Upgrade the Hydrothermal Gas Extractor."><span class="al-ico" aria-hidden="true">⚠</span><b>GAS</b><small>Empty</small></button>`);
  else if (th.balance < 0 || (s.thermal.integrity < 70 && !tb)) {
    const integ = Math.round(s.thermal.integrity);
    // Heat trouble points at the Magma Core; a hull that is merely damaged (after a breach) opens the repair screen.
    out.push(`<button class="al-chip ${integ < 40 ? 'danger' : 'warn'}" ${th.balance < 0 ? 'data-act="selplotgo" data-v="p_magmacore"' : 'data-act="breach"'} title="Heat ${th.heat} vs. cold/pressure demand ${th.demand} · Dome integrity ${integ}% · burning ${fmtNum(th.gasBurn)} GAS/h"><span class="al-ico" aria-hidden="true">❄</span><b>${th.balance < 0 ? `${th.heat}/${th.demand}` : `${integ}%`}</b><small>${th.balance < 0 ? 'Heat' : 'Hull'}</small></button>`);
  }
  // The Dominion and the Trench Map each have their own Repair button (with the count of damaged units), so the chip
  // would be a second one there.
  const dd = ui.tab === 'base' || ui.tab === 'map' ? null : drydockStatus(s);
  if (dd) out.push(`<button class="al-chip dd-chip" data-act="drydock" title="Drydock & Hull-Repair Bay: ${esc(dd.title)}"><span class="al-ico" aria-hidden="true"><img class="chip-ico" src="${uiSprite('icon_drydock')}" alt="" draggable="false"></span>${dd.until ? `<b data-until="${dd.until}">${fmtTime((dd.until - s.now) / 1000)}</b>` : `<b>${dd.count}</b>`}<small>Repair</small></button>`);
  // On the Trench Map the storm has its own gauge under the coordinates, clear of the map buttons.
  if (s.tutorial.done && ui.tab === 'base') out.push(stormRailChip(s));
  const inc = s.pvp.incoming;
  if (inc && inc.arriveAt > s.now) out.push(`<button class="al-chip danger" data-act="tab" data-v="raids" title="NPC raid: ${esc(inc.attacker)} [${esc(inc.pact)}] · est. power ${fmtNum(armyPower(inc.squad, { tier: inc.tier, attackPct: 0, defensePct: 0, hpPct: 0 }))} vs home fleet ${fmtNum(A.homePower(s))}"><span class="al-ico" aria-hidden="true">⚔</span><b data-until="${inc.arriveAt}">${fmtTime((inc.arriveAt - s.now) / 1000)}</b><small>NPC Raid</small></button>`);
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
  if (inc && inc.arriveAt > s.now) out.push(`<button class="ab-chip danger" data-act="tab" data-v="raids" title="NPC raid: ${esc(inc.attacker)} [${esc(inc.pact)}]"><span aria-hidden="true">⚔</span><small>NPC Raid</small><b data-until="${inc.arriveAt}">${fmtTime((inc.arriveAt - s.now) / 1000)}</b></button>`);
  for (const r of s.pvp.realIncoming ?? []) {
    if (r.arriveAt <= s.now) continue;
    out.push(`<button class="ab-chip danger" data-act="tab" data-v="raids" title="Player raid: ${esc(r.attackerName)}"><span aria-hidden="true">⚔</span><small>Raid</small><b data-until="${r.arriveAt}">${fmtTime((r.arriveAt - s.now) / 1000)}</b></button>`);
  }
  const dd = drydockStatus(s);
  if (dd) out.push(`<button class="ab-chip dd-chip" data-act="drydock" title="Drydock & Hull-Repair Bay: ${esc(dd.title)}"><img class="chip-ico" src="${uiSprite('icon_drydock')}" alt="" aria-hidden="true" draggable="false"><small>Repair</small>${dd.until ? `<b data-until="${dd.until}">${fmtTime((dd.until - s.now) / 1000)}</b>` : `<b>${dd.count}</b>`}</button>`);
  const tb = breachChip(s);
  if (tb) out.push(`<button class="ab-chip danger" data-act="breach" title="Thermal Breach"><img class="chip-ico" src="${uiSprite('icon_alert')}" alt="" aria-hidden="true" draggable="false"><small>Breach</small></button>`);
  const sg = E.surgeAt(s);
  if (sg) out.push(`<button class="ab-chip ${sg.active ? 'danger' : 'warn'}" data-act="thermal" title="${esc(sg.name)} ${sg.active ? 'is hitting the dome' : 'incoming'}"><span aria-hidden="true">❄</span><small>${sg.active ? 'Surge' : 'Cold'}</small><b data-until="${sg.active ? sg.endAt : sg.startAt}">${fmtTime(((sg.active ? sg.endAt : sg.startAt) - s.now) / 1000)}</b></button>`);
  else if (s.thermal.gasOut) out.push(`<button class="ab-chip danger" data-act="selplotgo" data-v="o2" title="Hydrothermal Gas depleted"><span aria-hidden="true">⚠</span><small>Gas empty</small></button>`);
  if (s.tutorial.done) out.push(stormChip(s));
  for (const o of activeOffers(s).slice(-2)) out.push(`<button class="ab-chip offer" data-act="openoffer" data-v="${o.id}" title="${esc(o.title)} · ${o.valuePct}% value"><small>Offer</small><b data-until="${o.expiresAt}">${fmtTime((o.expiresAt - s.now) / 1000)}</b></button>`);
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
    btn = `<button class="qp-go" data-act="questgo">GO <span aria-hidden="true">➜</span></button><button class="qp-skip" data-act="tutskip" title="Skip Tutorial" aria-label="Skip Tutorial">SKIP</button>`;
  } else if (surgeShort(s)) {
    // A surge the dome cannot yet hold outranks the chapter quest: send the player to the Thermal Exchanger first.
    const w = surgeShort(s)!;
    label = w.active ? 'Surge' : 'Surge soon'; text = `Heat ${w.heat}/${w.need}: upgrade the Thermal Exchanger`;
    title = `${w.name} ${w.active ? 'is hitting the dome' : 'is coming'}: it needs ${w.need} heat and the dome makes ${w.heat}. Upgrade the Thermal Exchanger (or the Magma Core) before integrity drops.`;
    btn = `<button class="qp-go claim" data-act="selplotgo" data-v="p_exchanger">GO <span aria-hidden="true">➜</span></button>`;
  } else {
    const ch = P.currentChapter(s);
    const open = ch?.quests.filter((x) => !s.quests.claimed.includes(x.id)) ?? [];
    const q = open.find((x) => { const [a, b] = P.questProgress(s, x); return a >= b; }) ?? open[0]; // a claimable quest first
    if (ch && q) {
      const [a, b] = P.questProgress(s, q), done = a >= b;
      label = `Ch ${ch.n}`; text = q.text; title = `${ch.title}: ${q.text} (${fmtNum(Math.min(a, b))}/${fmtNum(b)})`;
      btn = done ? `<button class="qp-go claim" data-act="claimquest" data-v="${q.id}">CLAIM</button>` : `<button class="qp-go" data-act="qgo" data-v="${goKey(q.goal)}">${fmtNum(Math.min(a, b))}/${fmtNum(b)} <span aria-hidden="true">➜</span></button>`;
    } else if (ch && P.chapterChestReady(s)) {
      label = `Ch ${ch.n}`; text = 'Chapter Chest ready'; title = text;
      btn = `<button class="qp-go claim" data-act="chapterchest">OPEN</button>`;
    }
  }
  const motd = activeMotd(s);
  if (!text && !motd) return '';
  const bubble = motd && ui.motdOpen ? `<button class="qp-motd-bubble" data-act="motd" title="Close">${esc(motd)}</button>` : '';
  return `<div class="quest-pill${bar ? ' bar' : ''}">${bubble}<div class="qp-row">
    ${motd ? `<button class="qp-motd${ui.motdOpen ? ' on' : ''}" data-act="motd" title="Message of the day" aria-label="Message of the day"><img src="${uiSprite('icon_motd')}" alt="" draggable="false"></button>` : ''}
    ${text ? `<span class="qp-text" title="${esc(title)}"><b>${label}:</b> ${esc(text)}</span>${btn}` : ''}</div></div>`;
}

export function bottomDock(s: GameState, ui: UiState, b: Record<string, number>): string {
  const tut = !s.tutorial.done ? P.TUTORIAL[s.tutorial.step]?.tab : undefined;
  // The place button shows where a tap goes: the Trench from the Dominion, the Dominion from the Trench, and from any
  // tab the place the commander was last in. The tutorial's next place always wins.
  const here = ui.tab === 'base' || ui.tab === 'map' ? ui.tab : null;
  const want = tut === 'base' || tut === 'map' ? tut : null;
  const to: Tab = want && want !== ui.tab ? want : here ? (here === 'base' ? 'map' : 'base') : ui.place ?? 'base';
  const placeDot = here ? b[to] ?? 0 : (b.base ?? 0) + (b.map ?? 0);
  return `<nav class="dock">${DOCK_ROW.map((tb) => `<button data-act="tab" data-v="${tb}" class="${ui.tab === tb ? 'active' : ''}${tut === tb && ui.tab !== tb ? ' tut-target' : ''}">
    <svg viewBox="0 0 24 24" aria-hidden="true">${DOCK_ICON[tb]}</svg><span>${esc(dockLabel(tb))}</span>${dot(b[tb] ?? 0)}</button>`).join('')}
    <button data-act="tab" data-v="${to}" class="dock-place to-${to}${want === to ? ' tut-target' : ''}" aria-label="${esc(t(to === 'map' ? 'tab.map' : 'tab.base'))}">
      <svg viewBox="0 0 24 24" aria-hidden="true">${DOCK_ICON[to]}</svg><span>${esc(dockLabel(to))}</span>${dot(placeDot)}</button></nav>`;
}

export function queueCounts(s: GameState) {
  const marches = s.marches.filter((m) => m.returnAt > s.now).length;
  const busy = s.queues.build.length + (s.queues.research ? 1 : 0) + (s.queues.train ? 1 : 0) + (s.queues.repair ? 1 : 0) + marches;
  return { busy, total: A.builderSlots(s) + 3 + A.marchSlots(s) };
}
/** What a march is doing, for the queues drawer. */
function marchLabel(s: GameState, m: GameState['marches'][number]): string {
  if (m.target.type === 'dome') { const d = Wd.domeById(s, m.target.id); return `${m.guard?.mode === 'strike' ? 'Strike' : m.holdUntil && m.arriveAt <= s.now ? 'Guarding' : 'Guard'}: ${d?.name ?? m.targetName ?? 'dome'}`; }
  if (m.target.type === 'node') { const n = nodeById(s, m.target.id); return `Dredging: ${n ? NODE_NAME[n.kind] : 'Strata Pocket'}`; }
  if (m.rally) return `${m.rally.you ? 'Rally' : 'Joined rally'}: ${m.targetName ?? 'Trench Kraken'}`;
  if (m.target.type === 'intel') return `Sonar Contact: ${m.targetName ?? 'contact'}`;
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
  const fab = `<button class="q-fab${ui.queuesOpen ? ' on' : ''}" data-act="queues" title="Builders, research, training, repairs and marches"><span class="q-ico" aria-hidden="true">⚒</span><span>Queues</span><b>(${busy}/${total})</b>${idle ? '<i class="q-idle" title="A builder is idle"></i>' : ''}</button>`;
  if (!ui.queuesOpen) { drawerShown = false; return busy ? fab : ''; }
  const enter = drawerShown ? '' : ' enter';
  drawerShown = true;
  const builds = s.queues.build.map((q) => queueBox(s, q, `🔨 ${BUILDINGS[q.building!].name} → ${q.amount}`));
  const slots = A.builderSlots(s);
  for (let i = builds.length; i < slots; i++) builds.push(`<div class="slot-empty">Builder ${i + 1} idle</div>`);
  if (slots < 2) builds.push(`<div class="slot-locked"><span>🔒 Builder Drone</span><button class="btn sm" data-act="gotostore" data-v="builder">Unlock</button></div>`);
  // Trench Engineering opens the Research tree: its heading, and the idle bay, are buttons straight to it.
  const rq = s.queues.research ? queueBox(s, s.queues.research, `⚙ ${RESEARCH_BY_ID[s.queues.research.target]?.name ?? 'Project'} → Lv ${s.queues.research.amount}`) : `<button class="slot-empty slot-go" data-act="tab" data-v="research">Engineering bay idle<b>Open Research Tree ›</b></button>`;
  const tq = s.queues.train ? queueBox(s, s.queues.train, `⚓ ${s.queues.train.amount}× ${TROOPS[s.queues.train.target as TroopClass]?.name ?? 'troops'}`) : `<div class="slot-empty">Drydock idle</div>`;
  const repairBox = s.queues.repair ? queueBox(s, s.queues.repair, `✚ Repairing ${fmtNum(s.queues.repair.amount)} troops`) : `<div class="slot-empty">Medbay idle${squadSize(s.wounded) ? ` · ${fmtNum(squadSize(s.wounded))} damaged` : ''}</div>`;
  const marches = s.marches.map((m) => {
    const name = marchLabel(s, m);
    const waiting = s.now < m.departAt, out = s.now < m.arriveAt, holding = !out && m.holdUntil != null && s.now < m.holdUntil;
    const at = waiting ? m.departAt : out ? m.arriveAt : holding ? m.holdUntil! : m.returnAt;
    // Outbound attacks use the breach sub, outbound hunts the recon sub; every march hauls loot home in the salvage sub.
    const sub = !out ? 'map_sub_salvage' : m.target.type === 'monster' ? 'map_sub_recon' : 'map_sub_breach';
    return `<div class="queue"><div class="row"><span class="march-name"><img class="march-sub" src="${sprite(sub)}" alt="">${waiting ? '⏳ ' : holding ? '⛏ ' : out ? '' : '⟲ '}${esc(name)}</span><b data-until="${at}">${fmtTime((at - s.now) / 1000)}</b></div><div class="bar"><div data-bar="${m.departAt},${m.returnAt}" style="width:0%"></div></div></div>`;
  }).join('') || `<div class="slot-empty">No marches (${A.marchSlots(s)} queues)</div>`;
  const mSlots = A.marchSlots(s), mOut = A.marchesOut(s);
  return drawerHtml(s, { fab, enter, busy, total, builds, slots, rq, tq, repairBox, marches: marches + marchUnlock(s, mOut, mSlots), mOut, mSlots });
}

function drawerHtml(s: GameState, d: { fab: string; enter: string; busy: number; total: number; builds: string[]; slots: number; rq: string; tq: string; repairBox: string; marches: string; mOut: number; mSlots: number }): string {
  const { fab, enter, busy, total, builds, slots, rq, tq, repairBox, marches, mOut, mSlots } = d;
  return `${fab}<div class="q-scrim" data-act="queues" aria-hidden="true"></div>
  <aside class="q-drawer${enter}" aria-label="Queues">
    <header class="q-head"><b>Queues</b><span class="meta">${busy}/${total} busy</span><button class="q-close" data-act="queues" aria-label="Close">✕</button></header>
    <div class="q-body" data-keep="queues">
      <section><h4>Builders ${s.queues.build.length}/${slots}</h4>${builds.join('')}</section>
      <section><h4 class="q-h-go"><button data-act="tab" data-v="research" title="Open the Research tree">Trench Engineering<b>Research Tree ›</b></button></h4>${rq}</section>
      <section><h4>Submarine Drydock</h4>${tq}</section>
      <section><h4>Trench Medbay</h4>${repairBox}</section>
      <section><h4 class="q-h-m">Marches <span class="q-mcount${mOut >= mSlots ? ' full' : ''}">${mOut}/${mSlots}</span>${mSlots < A.MARCH_MAX ? (() => { const nx = !(s.research.fleet_coord_1 ?? 0) ? 'fleet_coord_1' : !(s.research.fleet_coord_2 ?? 0) ? 'fleet_coord_2' : ''; return `<button class="q-plus" data-act="${nx ? 'researchnode' : 'marchpacks'}" data-v="${nx}" title="Unlock more march queues (up to ${A.MARCH_MAX}): Fleet Coordination research or March Packs" aria-label="Unlock more march queues">+</button>`; })() : ''}</h4>${marches}</section>
      <section><h4>Dispatches</h4><div class="log">${s.log.slice(0, 12).map((l) => `<div>${withItemIcons(linkCoords(l.text))}</div>`).join('')}</div></section>
    </div>
  </aside>`;
}

/** The Drydock badge: squadrons under refit and the Unit repair batch (the soonest timer), or Units waiting for repair. */
export function drydockStatus(s: GameState): { title: string; until: number | null; count: number } | null {
  const hulls = refits(s), q = s.queues.repair && s.queues.repair.endAt > s.now ? s.queues.repair : null, waiting = squadSize(s.wounded);
  if (!hulls.length && !q && !waiting) return null;
  const timers = [...hulls.map((h) => h.endAt), ...(q ? [q.endAt] : [])];
  const parts = [hulls.length ? `${hulls.length} squadron${hulls.length > 1 ? 's' : ''} under refit` : '', q ? `${q.amount} Units repairing` : '', waiting ? `${waiting} Units waiting` : ''].filter(Boolean);
  return { title: parts.join(' · '), until: timers.length ? Math.min(...timers) : null, count: waiting };
}
