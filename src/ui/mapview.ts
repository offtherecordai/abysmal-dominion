/** The Trench Map screen round the map itself: target sheets, hunt and gather panels, Sonar Radar and recharge. */
import { CREATOR_QUOTE, CREATOR_SKIN } from '../core/creator';
import { skinStage } from './skinfx';
import { outpostOf } from '../core/outposts';
import type { Tile } from '../core/world';
import { OUTPOST_BUFF_NAME } from '../data/territory';
import { stormActive } from '../core/storm';
import { stormGauge } from './stormui';
import { SEA_MONSTERS } from '../data/content';
import { SKIN_BY_ID } from '../data/dome';
import { RESOURCES, RESOURCE_IDS } from '../data/resources';
import { squadSize } from '../data/troops';
import * as A from '../core/actions';
import { armyPower } from '../core/combat';
import * as E from '../core/economy';
import { fmtClock, fmtEta, fmtNum, fmtTime } from '../core/format';
import { unreadReports } from '../core/reports';
import { inCovenant, isMember } from '../core/covenant';
import { nodeById } from '../core/gather';
import { liveMonsters, spawnById, spawnDef } from '../core/spawns';
import { type GameState } from '../core/state';
import { canAttackTile, tileById, travelSeconds } from '../core/world';
import { INTEL_ART as intelArt, surgeAura } from './art';
import { parseSpot } from './coords';
import { sea as seaGate } from './mapgate';
import { citadelDrawer, lordTitleHtml, spotCard, teleportCard } from './citadel';
import { tilePos, toCoord } from '../core/mapgeo';
import { marchComposer, nodeDetail, nodeList } from './command';
import { monsterArt, nodeArtUrl } from './art';
import * as G from '../core/veil';
import { veilHomeCard, veilRivalRow } from './veil';
import { breachHomeCard } from './breach';
import * as I from '../core/intel';
import { CRY, O2, consIcon, esc, sprite, uiSprite } from './html';
import { POCKET_KINDS, kindUnlocked, searchKinds, searchMaxLv, tidyQuery, newSearch, type SearchTab } from './sonarsearch';
import * as Wd from '../core/warden';
import { nameplateHtml, predatorIcon, wardenDomeCard } from './profile';
import { chips } from './common';
import type { UiState } from './types';
import { accordChip, pinCard, placeHerald, spotTerritory, structureCard } from './territory';
import { ownerTag as pactTag, standing } from '../core/accord';
import { ALLIED_BLOCK } from '../core/accord';

/** Refill Oxygen (O₂): canisters from inventory, the Instant Crystal Refill, and the supply-pack shortcut. */
/** Another player's look at The Creator's Citadel: what it is and that nobody can ever get it. */
function citadelCard(): string {
  const sk = SKIN_BY_ID[CREATOR_SKIN];
  return `<div class="card cr-inspect"><div class="cr-insp-art">${skinStage(sk, 'big')}</div><h3 class="cr-insp-t">THE CREATOR'S CITADEL</h3>
    <p class="cr-insp-r">Creator Exclusive · 1 of 1</p><blockquote class="skv-quote">“${esc(CREATOR_QUOTE)}”</blockquote>
    <p class="cr-insp-a"><b>Availability:</b> Permanently Unobtainable. It cannot be bought, earned or won, whatever is spent.</p></div>`;
}
export function batteryModal(s: GameState): string {
  const cap = E.chargeCap(s), c = Math.floor(s.charge), tm = E.chargeTimers(s), ref = E.refillInfo(s);
  const pct = Math.min(100, (s.charge / cap) * 100);
  const item = (ico: string, name: string, gain: string, owned: string, btn: string) => `<div class="cp-item"><span class="cp-ico" aria-hidden="true">${ico}</span>
    <span class="cp-txt"><b>${name}</b><small>${gain}</small><em>${owned}</em></span>${btn}</div>`;
  const use = (kind: 'cell' | 'pack', n: number) => `<button class="btn" data-act="usebattery" data-v="${kind}" ${n > 0 ? '' : 'disabled'}>Use</button>`;
  const refillBtn = ref.cost == null
    ? '<button class="btn" disabled>Used up</button>'
    : `<button class="btn glow" data-act="crystalrefill" ${s.crystals >= ref.cost ? '' : 'disabled'}>${CRY}${ref.cost}</button>`;
  return `<div class="batt-prompt charge">
    <div class="cp-head">${consIcon('battery_pack', 'cp-tank')}
      <div><h2>Refill Oxygen</h2><div class="cp-amount"><b>${c}</b>/${cap} <span>O₂</span></div>
      <div class="cp-bar"><i style="width:${pct.toFixed(1)}%"></i></div>
      <p class="cp-timer">${s.charge > cap ? `Overflow: canisters and refills can fill past ${cap}, and you keep all of it. Natural +1 regen pauses until you are back under ${cap}.` : s.charge >= cap ? 'Tanks full' : `+1 in <b>${fmtClock(tm.next)}</b> · Full in <b>${fmtEta(tm.full)}</b>`}</p></div></div>
    <p class="cp-costs">Hunts and rallies use O₂ · Sonar Scan <b>${E.SCAN_COST}</b> · SWEEP <b>${E.SWEEP_COST}</b> · +1 O₂ every ${E.CHARGE_REGEN_SEC / 60} min</p>
    <div class="cp-list">
      ${item(consIcon('battery_cell', 'cp-art'), 'Small Oxygen Canister', `+${E.CELL_CHARGE} O₂`, `Owned ×${s.batteryCells}`, use('cell', s.batteryCells))}
      ${item(consIcon('battery_pack', 'cp-art'), 'Large Oxygen Canister', `+${E.HEAVY_CHARGE} O₂`, `Owned ×${s.batteryPacks}`, use('pack', s.batteryPacks))}
      ${item(`<span class="cp-cry">${CRY}</span>`, 'Instant Crystal Refill', `+${E.REFILL_CHARGE} O₂`, `Refills today ${ref.used}/${E.REFILL_COSTS.length}${ref.cost != null && ref.used ? ' · price rises each refill' : ' · resets 00:00 UTC'}`, refillBtn)}
    </div>
    <button class="btn ghost mt cp-store" data-act="gotostore" data-v="batteries">Oxygen Supplies</button></div>`;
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
/** Today's Intel progress: missions claimed today, with bonus chests at 2, 4 and 6. */
function intelDailyBar(s: GameState): string {
  const d = I.intelDaily(s), top = I.INTEL_DAILY.at(-1)!.at;
  const chests = I.INTEL_DAILY.map((c, i) => { const got = d.got.includes(i), ok = d.n >= c.at && !got;
    return `<button class="rm-chest${got ? ' got' : ok ? ' ready' : ''}" style="left:${(c.at / top) * 100}%" data-act="intelchest" data-v="${i}" ${ok ? '' : 'disabled'} title="${c.at} missions today" aria-label="Intel chest at ${c.at} missions${got ? ': opened' : ok ? ': ready' : ''}"><img src="${uiSprite(`chest_${[25, 50, 100][i]}${got ? '_open' : ''}`)}" alt="" draggable="false"><small>${c.at}</small></button>`; }).join('');
  return `<div class="rm-daily"><span>Today's Intel <b>${Math.min(d.n, top)}/${top}</b></span><div class="rm-dbar"><i style="width:${Math.min(100, (d.n / top) * 100).toFixed(0)}%"></i>${chests}</div></div>`;
}
export function radarModal(s: GameState): string {
  const it = s.intel, need = I.intelXpNeed(it.level), maxed = it.level >= I.INTEL_MAX_LEVEL;
  const cost = I.forceRefreshCost(s);
  const refresh = cost.beacon
    ? `<button class="btn" data-act="intelrefresh">Refresh now · 1 Sonar Beacon <small>(×${it.beacons})</small></button>`
    : cost.crystals == null ? '<button class="btn" disabled>No refreshes left today</button>'
      : `<button class="btn" data-act="intelrefresh" ${s.crystals >= cost.crystals ? '' : 'disabled'}>Refresh now · ${CRY}${cost.crystals}</button>`;
  const order: Record<I.IntelStatus, number> = { ready: 0, active: 1, new: 2, done: 3 };
  const cards = [...it.contacts].sort((a, b) => order[a.status] - order[b.status]).map((c) => intelCard(s, c)).join('');
  return `<div class="radar-modal">
    <div class="rm-head"><div class="rm-dish" aria-hidden="true"><i></i></div>
      <div class="rm-title"><h2>Sonar Intel</h2><div class="rm-level"><span class="rm-lv">Radar Array Lv. ${it.level}</span>${maxed ? '<small>Max level</small>' : `<small>${it.xp}/${need} dispatches to Lv. ${it.level + 1}</small>`}</div>
        <div class="rm-xp"><i style="width:${maxed ? 100 : (it.xp / need) * 100}%"></i></div></div></div>
    <div class="rm-refresh"><span>Fresh contacts in <b data-until="${I.nextIntelRefresh(s)}">${fmtTime((I.nextIntelRefresh(s) - s.now) / 1000)}</b></span>${refresh}</div>
    ${intelDailyBar(s)}
    <p class="rm-note">Tap a mission to pan the map straight to it, then DISPATCH. Locating costs no Oxygen. ${I.intelAvailable(s)} of ${it.contacts.length} missions open · ${it.done} completed.</p>
    <div class="intel-grid">${cards || '<p class="meta">The scope is quiet. Fresh contacts arrive with the next refresh.</p>'}</div></div>`;
}
/** Map side panel for a selected Intel contact. */
function intelDetail(s: GameState, ui: UiState, c: I.IntelContact): string {
  const st = intelStatus(c);
  const combat = c.kind === 'hunt' || c.kind === 'kraken';
  const head = `<div class="card intel-detail r-${c.rarity}"><div class="ic-top"><span class="ic-rarity">${I.RARITY_NAME[c.rarity]}</span><span class="ic-badge ${st.cls}">${st.badge}</span></div>
    <div class="row-flex"><img src="${sprite(intelArt(c))}" style="width:72px;height:72px;object-fit:contain" alt=""><div><h3>${esc(c.name)}</h3><div class="meta">${INTEL_ICON[c.kind]} ${I.KIND_NAME[c.kind]}${combat ? ` · Lv ${c.level}` : ''}</div></div></div>
    <p class="meta">${esc(c.blurb)}</p>
    <dl class="kv">${combat ? `<dt>Power</dt><dd>⚔ ${fmtNum(intelPower(c))}</dd>` : '<dt>Battle</dt><dd>None</dd>'}<dt>Travel</dt><dd>${fmtTime(I.intelTravel(s, c))}</dd><dt>O₂</dt><dd>0 · radar fix</dd>${c.kind === 'kraken' ? '<dt>Rally</dt><dd>4 covenant allies join your Rally Vessel</dd>' : ''}</dl>
    ${chips(c.reward)}<div class="ic-act mt">${intelAction(s, c, false)}</div></div>`;
  return head + (c.status === 'new' ? `<div class="card mt">${marchComposer(s, ui, { act: 'inteldispatch', target: c.id, travel: I.intelBaseTravel(s, c), label: c.kind === 'kraken' ? 'Start Rally · free' : 'Dispatch · free', rally: c.kind === 'kraken', reason: c.kind === 'kraken' && !isMember(s) ? 'Join a Covenant to lead Kraken rallies' : undefined })}</div>` : '');
}

/**
 * The Sonar Search drawer (the magnifier at the bottom left of the map): tabs for Leviathans, Krakens and Strata
 * Pockets, the kinds (greyed until the State Age brings them), a level with − / +, and SEARCH, which glides the map to
 * the nearest match (again: the next nearest). No backdrop: the map stays live above it.
 */
function searchDrawer(s: GameState, ui: UiState): string {
  const q = tidyQuery(s, ui.search ?? newSearch()), max = searchMaxLv(s, q.tab);
  const tab = (t: SearchTab, label: string) => `<button class="srch-tab${q.tab === t ? ' on' : ''}" data-act="srchtab" data-v="${t}" aria-pressed="${q.tab === t}">${label}</button>`;
  const art = (id: string) => (q.tab === 'pocket' ? nodeArtUrl(id as (typeof POCKET_KINDS)[number]['id']) : sprite(monsterArt(SEA_MONSTERS.find((d) => d.id === id)!)));
  const kinds = searchKinds(s, q.tab).map((k) => {
    const ok = kindUnlocked(s, q.tab, k.id);
    return `<button class="srch-kind${k.id === q.kind ? ' on' : ''}${ok ? '' : ' later'}" data-act="srchkind" data-v="${k.id}" ${ok ? '' : 'disabled title="Rises with the State Age"'} aria-pressed="${k.id === q.kind}"><img src="${art(k.id)}" alt=""><span>${esc(k.name.replace(/^The /, ''))}</span></button>`;
  }).join('');
  return `<section class="bsheet map-sheet srch-sheet" aria-label="Sonar Search">
    <header class="srch-head"><h3>Sonar Search</h3><button class="bs-close" data-act="mappanel" data-v="" aria-label="Close">✕</button></header>
    <div class="srch-tabs" role="group" aria-label="What to find">${tab('beast', 'Beasts')}${tab('boss', 'Bosses / Kraken')}${tab('pocket', 'Strata Pockets')}</div>
    <div class="srch-kinds">${kinds}</div>
    <div class="srch-row"><span class="srch-l">Level</span>
      <button class="srch-step" data-act="srchlv" data-v="-1" ${q.lv <= 1 ? 'disabled' : ''} aria-label="Lower level">−</button><b class="srch-lv">Lv ${q.lv}</b>
      <button class="srch-step" data-act="srchlv" data-v="1" ${q.lv >= max ? 'disabled' : ''} aria-label="Higher level">+</button>
      <small>${q.tab === 'pocket' ? `Lv 1–${max}` : `up to Lv ${max} today`}</small></div>
    <button class="btn glow srch-go" data-act="srchgo">SEARCH</button>
    ${q.note ? `<p class="srch-note" role="status">${esc(q.note)}</p>` : `<p class="srch-note meta">${q.tab === 'pocket' ? 'Finds the nearest pocket to your dome. Search again for the next one.' : 'Finds the nearest one to your dome. Search again for the next one.'}</p>`}
  </section>`;
}

const monsterPower = (b: (typeof SEA_MONSTERS)[number]) => armyPower(b.enemy, { tier: b.tier, attackPct: 0, defensePct: 0, hpPct: 0 });
/** Leviathan / Kraken sheet: a hunt costs its Oxygen (O₂); a Kraken is a 5-minute covenant rally. */
function monsterDetail(s: GameState, ui: UiState, b: (typeof SEA_MONSTERS)[number], spawnId?: string): string {
  const travel = b.rally ? 60 + b.level * 5 : 30 + b.level * 8, sb = b.storm;
  const art = `<span class="md-art-wrap"><img class="md-art" src="${sprite(monsterArt(b))}" alt="">${sb ? surgeAura(b) : ''}</span>`;
  return `<div class="card md-head${sb ? ' storm-boss' : ''}"><div class="row-flex">${art}<div><h3>${esc(b.name)}</h3><div class="meta">${sb ? `${esc(sb.title)} · Storm ${b.rally ? 'Kraken · Covenant rally' : 'Leviathan'}` : b.rally ? 'Trench Kraken · Covenant rally' : 'Trench Leviathan'} · Lv ${b.level}</div></div></div>
    ${sb ? `<p class="sb-ability"><b>${esc(sb.ability)}</b> ${esc(sb.note)}</p>` : ''}
    <dl class="kv"><dt>Power</dt><dd>⚔ ${fmtNum(monsterPower(b))}</dd><dt>O₂</dt><dd>${O2}${b.stamina}</dd>${b.rally ? '<dt>Rally</dt><dd>Musters 5:00 · members join with Goliaths</dd>' : ''}</dl>${chips(b.reward)}</div>
    <div class="card mt">${marchComposer(s, ui, { act: 'monster', target: spawnId ? `${b.id}:${spawnId}` : b.id, charge: b.stamina, travel, label: b.rally ? '📯 Start Rally' : '🎯 Hunt', rally: b.rally, enemyPower: b.rally ? undefined : monsterPower(b), reason: b.rally && !isMember(s) ? 'Join a Covenant to lead Kraken rallies' : undefined })}</div>`;
}

const RAIL_ICON = {
  dredge: '<path d="M4 20l7-7M14 4l6 6-4 4-6-6zM9 15l-3 3"/>',
  hunts: '<path d="M12 3c4 0 7 3 7 7 0 3-2 5-4 6l1 5h-8l1-5c-2-1-4-3-4-6 0-4 3-7 7-7zM9 10h.01M15 10h.01"/>',
  contacts: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  reports: '<path d="M6 3h9l4 4v14H6zM9 10h7M9 14h7M9 18h4"/>',
  raids: '<path d="M5 19L19 5M14 5h5v5M5 14l5 5M3 21l3-3"/>',
  repair: '<path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10zM12 9v6M9 12h6"/>',
};
/** The right rail on the Trench: uniform icon buttons, each with its own counter. */
function railButtons(s: GameState, unread: number, openContacts: boolean): string {
  const dredging = s.marches.filter((m) => m.returnAt > s.now && m.target.type === 'node').length;
  const hunts = A.activeBounties(s).filter((b) => !s.bounties.done.includes(b.id)).length;
  const hurt = Object.values(s.wounded).reduce((n, v) => n + (v ?? 0), 0);
  const btn = (act: string, v: string, ico: keyof typeof RAIL_ICON, label: string, n: number | string, title: string) =>
    `<button class="rail-btn" data-act="${act}" data-v="${v}" title="${title}"><svg viewBox="0 0 24 24" aria-hidden="true">${RAIL_ICON[ico]}</svg><small>${label}</small>${n ? `<i class="dot">${typeof n === 'number' && n > 99 ? '99+' : n}</i>` : ''}</button>`;
  return [
    btn('mappanel', 'gather', 'dredge', 'Dredge', dredging, 'Strata Pockets: dredge Ore, Gas, Alloy, Isotope and Kelp'),
    btn('mappanel', 'hunts', 'hunts', 'Hunts', 0, 'Leviathans & Trench Kraken rallies'),
    btn('contacts', '', 'contacts', 'Contacts', openContacts ? hunts : 0, 'Sonar Contacts: 8h and 24h hunting contracts'),
    btn('reports', '', 'reports', 'Reports', unread > 9 ? '9+' : unread, 'Combat reports'),
    btn('tab', 'raids', 'raids', 'Raids', 0, 'Raid other commanders'),
    btn('openfleet', 'medbay', 'repair', 'Repair', hurt, 'Trench Medbay: repair damaged submarines'),
  ].join('');
}

/** `soft`: the caller keeps the mounted world layer, so the map's contents are not generated again (seamap's SeaMapOpts.soft). */
export function mapView(s: GameState, ui: UiState, soft = false): string {
  const w = s.world, storm = stormActive(s);
  const skin = SKIN_BY_ID[s.skins.equipped];
  const homeColor = skin?.palette?.accent ?? E.domeTier(s).palette.accent;
  const color = (o: string) => (o === 'player' ? w.playerPact.color : w.pacts.find((a) => a.id === o)?.color);
  const tagOf = (o: string) => s.citadel?.names?.[o]?.tag ?? (o === 'player' ? (s.covenant?.id ? s.covenant.tag : s.pact?.tag ?? '') : w.pacts.find((a) => a.id === o)?.tag ?? '');
  const sea = !seaGate.mod ? '<div class="seamap map-loading" role="status"><span class="btn-spin" aria-hidden="true"></span>Charting the trench…</div>' : seaGate.mod.seaMapHtml(s, { selectedTile: ui.selectedTile, homeColor, ownerColor: (o) => color(o), ownerTag: (o) => (tagOf(o) ? `[${tagOf(o)}]` : ''), intelAlerts: I.intelAvailable(s), relocating: ui.relocating || !!ui.terrPlace, place: ui.terrPlace && !ui.terrPlace.startsWith('pin:') ? ui.terrPlace as 'bastion' | 'pylon' | 'lure' : null, soft, storm });
  const placeBar = ui.terrPlace ? placeHerald(ui.terrPlace) : ui.relocating ? `<div class="tp-herald" role="status"><span><b>Exact Teleport</b><small>Tap the seabed to place your dome, or tap the coordinates to type X, Y.</small></span><button class="btn sm ghost" data-act="tpmode" data-v="">Cancel</button></div>` : '';
  // Storm bosses are listed (first) only while the storm is overhead.
  // Storm bosses ride in a strip of five cells above the list (only while the storm is overhead), so the sheet never scrolls.
  // The Hunts list: every kind with the levels it is on the map at today (State Age); a kind the state has not
  // brought up yet is listed, greyed, so players see what is coming.
  const live = liveMonsters(s);
  const lvOf = (id: string) => { const l = live.filter((x) => x.def === id).map((x) => spawnDef(x).level); return l.length ? [Math.min(...l), Math.max(...l)] as const : null; };
  const lvText = (r: readonly [number, number]) => (r[0] === r[1] ? `Lv ${r[0]}` : `Lv ${r[0]}–${r[1]}`);
  const stormStrip = storm ? `<div class="hunt-strip">${SEA_MONSTERS.filter((b) => b.storm && lvOf(b.id)).map((b) => { const r = lvOf(b.id)!; return `<button class="hunt-tile" data-act="locatemonster" data-v="${b.id}" title="${esc(b.name)}: ${esc(b.storm!.title)}"><span class="md-art-wrap"><img src="${sprite(monsterArt(b))}" alt="">${surgeAura(b)}</span><b>${esc(b.name.replace(/^The /, ''))}</b><small>${lvText(r)} · ${b.rally ? 'Rally' : `${O2}${b.stamina}`}</small></button>`; }).join('')}</div>` : '';
  const monsters = stormStrip + SEA_MONSTERS.filter((b) => !b.storm).map((b) => {
    const r = lvOf(b.id), low = r ? spawnDef({ def: b.id, lv: r[0] }) : b;
    return `<button class="hunt-row${b.rally ? ' kraken' : ''}${r ? '' : ' later'}" data-act="locatemonster" data-v="${b.id}"${r ? '' : ' disabled'}><img src="${sprite(monsterArt(b))}" alt="">
    <span class="grow"><b>${esc(b.name)}</b><small>${b.rally ? 'Kraken rally' : 'Leviathan'} · ${r ? `${lvText(r)} · ⚔ ${fmtNum(monsterPower(low))}${r[0] !== r[1] ? '+' : ''}` : 'Not in the trench yet: rises with the State Age'}</small></span><span class="hunt-cost">${O2}${b.stamina}</span></button>`;
  }).join('');
  const t = ui.selectedTile ? tileById(w, ui.selectedTile) : null;
  const pickedIntel = ui.selectedTile?.startsWith('intel:') ? I.contactById(s, ui.selectedTile.slice(6)) : undefined;
  // A monster picked on the map: at its own level (State Age); from a list, its kind as it is.
  const pickedSpawn = ui.selectedTile?.startsWith('monster:') ? spawnById(s, ui.selectedTile.split(':')[2]) : undefined;
  const pickedMonster = ui.selectedTile?.startsWith('monster:') ? (pickedSpawn ? spawnDef(pickedSpawn) : SEA_MONSTERS.find((b) => b.id === ui.selectedTile!.split(':')[1])) : undefined;
  const pickedNode = ui.selectedTile?.startsWith('node:') ? nodeById(s, ui.selectedTile.slice(5)) : undefined;
  const pickedSpot = parseSpot(ui.selectedTile);
  const pickedDome = ui.selectedTile?.startsWith('wd:') ? Wd.domeById(s, ui.selectedTile.slice(3)) : undefined;
  const pickedReal = ui.selectedTile?.startsWith('rd:') ? s.sector?.domes.find((d) => `rd:${d.id}` === ui.selectedTile) : undefined;
  let detail = '';
  if (ui.selectedTile?.startsWith('ts:') || ui.selectedTile?.startsWith('rb:')) detail = structureCard(s, ui.selectedTile, ui);
  else if (ui.selectedTile?.startsWith('pin:')) detail = pinCard(s, ui.selectedTile);
  else if (pickedSpot && ui.terrPlace) detail = `<div class="card tr-placecard"><h3>(${pickedSpot.X}, ${pickedSpot.Y})</h3>${spotTerritory(s, pickedSpot.X, pickedSpot.Y, ui.terrPlace, ui.forms.pinLabel)}</div>`;
  else if (pickedReal) detail = `${pickedReal.creator ? citadelCard() : ''}<div class="card"><h3>${pickedReal.tag ? `[${esc(pickedReal.tag)}] ` : ''}${esc(pickedReal.name)}</h3><dl class="kv"><dt>Coordinates</dt><dd>(${pickedReal.X}, ${pickedReal.Y})</dd><dt>Commander</dt><dd>Another commander's dome</dd></dl><p class="meta">Scout or raid commanders from the Raids screen.</p><button class="btn sm ghost" data-act="tab" data-v="raids">Open Raids</button></div>`;
  else if (pickedDome) detail = wardenDomeCard(s, ui, pickedDome);
  else if (pickedIntel) detail = intelDetail(s, ui, pickedIntel);
  else if (pickedMonster) detail = monsterDetail(s, ui, pickedMonster, ui.selectedTile!.split(':')[2]);
  else if (pickedNode) detail = nodeDetail(s, ui, pickedNode.id);
  else if (pickedSpot) detail = spotCard(s, pickedSpot.X, pickedSpot.Y, ui.relocating) + (inCovenant(s) && !ui.relocating ? `<div class="card mt tr-spotcard"><h3>Covenant territory</h3>${spotTerritory(s, pickedSpot.X, pickedSpot.Y, null, ui.forms.pinLabel)}</div>` : '');
  else if (t?.kind === 'citadel') detail = citadelDrawer(s, ui);
  else if (t) {
    const at = toCoord(tilePos(t).x, tilePos(t).y);
    const tv = t.kind === 'rival' ? G.tileVeil(s, t) : null;
    const chk = tv ? { ok: false, reason: G.VEIL_BOUNCE } : canAttackTile(w, t);
    const owner = t.owner === 'player' ? (s.covenant?.id ? `[${tagOf('player')}] ${s.covenant.name}` : 'You · no Covenant') : t.owner === 'neutral' ? 'Feral wardens' : `[${w.pacts.find((a) => a.id === t.owner)!.tag}]`;
    // Diplomacy: Allied holders cannot be attacked; Hostile ones can be rallied in one tap.
    const htag = t.owner !== 'neutral' && t.owner !== 'player' ? pactTag(s, t.owner) : undefined, acc = htag ? standing(s, htag) : 'neutral';
    const block = acc === 'allied' ? ALLIED_BLOCK(htag!) : undefined;
    const rallyBox = acc === 'hostile' && chk.ok && (t.kind === 'vent' || t.kind === 'ruin') ? `<div class="card mt tr-rally"><h3>Hostile: rally on it <small>${accordChip(s, htag)}</small></h3><p class="meta">A Covenant rally: musters 5:00 while members join, then sails with them.</p>${marchComposer(s, ui, { act: 'rallyhostile', target: t.id, travel: travelSeconds(w, t), label: '📯 Rally on target' })}</div>` : '';
    detail = `<div class="card">${t.kind === 'home' ? `<h3 class="home-h">${nameplateHtml(s)}<button class="btn sm ghost" data-act="profile">Customize</button></h3>${Wd.isPredator(s) ? `<p class="wd-state pred">${predatorIcon}<span><b>${Wd.PREDATOR_TITLE}</b><small>You raided far weaker domes three times in 72 hours. Wardens hunt you harder until the flag fades.</small></span></p>` : ''}` : `<h3>${esc(outpostOf(s, t)?.name ?? t.name)}${t.level ? ` · Lv ${t.level}` : ''}</h3>`}${t.kind === 'home' ? lordTitleHtml(s) : ''}${outpostRow(s, t)}<dl class="kv"><dt>Coordinates</dt><dd>(${at.X}, ${at.Y})</dd><dt>Holder</dt><dd>${esc(owner)}</dd>
      ${t.kind === 'home' ? `<dt>Commander</dt><dd>${esc(s.commander)}</dd><dt>Dome</dt><dd>${esc(E.domeTier(s).name)}</dd><dt>Skin</dt><dd>${esc(skin?.name ?? 'Standard')}</dd>` : `<dt>Defenders</dt><dd>${squadSize(t.garrison)} · ⚔ ${fmtNum(armyPower(t.garrison, { tier: t.garrisonTier, attackPct: 0, defensePct: 0, hpPct: 0 }))}</dd>`}
      ${RESOURCE_IDS.filter((r) => t.income[r]).map((r) => `<dt>${RESOURCES[r].short}</dt><dd>+${fmtNum(t.income[r]!)}/h</dd>`).join('')}</dl>${tv ? veilRivalRow(s, tv.until) : ''}</div>
      ${t.kind === 'home' ? breachHomeCard(s) : ''}${t.kind === 'home' ? veilHomeCard(s) : ''}
      ${t.kind === 'home' ? teleportCard(s, ui.relocating) : ''}
      ${htag ? `<p class="tr-acc">${accordChip(s, htag)}</p>` : ''}${rallyBox}
      ${t.kind === 'home' || t.kind === 'trench' ? '' : `<div class="card mt">${marchComposer(s, ui, { act: 'attacktile', target: t.id, reason: block ?? (chk.ok ? undefined : chk.reason), charge: A.ASSAULT_CHARGE, travel: travelSeconds(w, t), label: '⚔ Assault' })}</div>`}`;
  }
  const close = `<button class="bs-close" data-act="seltile" data-v="" aria-label="Close">✕</button>`;
  const tileAtlas = ui.selectedTile && detail ? `<section class="bsheet map-sheet" aria-label="Target">${close}<div class="bs-body" data-keep="sheet">${detail}</div></section>` : '';
  const panel = (title: string, sub: string, body: string) => `<div class="sheet-scrim" data-act="mappanel" data-v="" aria-hidden="true"></div>
    <section class="bsheet map-sheet" aria-label="${esc(title)}"><header class="bs-head"><div class="bs-title"><h3>${title}</h3><span class="meta">${sub}</span></div><button class="bs-close" data-act="mappanel" data-v="" aria-label="Close">✕</button></header>
    <div class="bs-body" data-keep="sheet">${body}</div></section>`;
  const panels = ui.mapPanel === 'hunts' ? panel('Leviathans & Kraken Rallies', `Hunts cost Oxygen (O₂) · you have ${O2}${Math.floor(s.charge)}`, `<div class="hunt-list">${monsters}</div>`)
    : ui.mapPanel === 'search' ? searchDrawer(s, ui)
    : ui.mapPanel === 'gather' ? panel('Strata Pockets', 'Ore, Gas, Alloy, Isotope and Kelp pockets · one squad per pocket · no O₂', nodeList(s)) : '';
  const unread = unreadReports(s), openContacts = A.activeBounties(s).some((b) => !s.bounties.done.includes(b.id));
  return `<div class="map-screen${storm ? ' storm' : ''}">${sea}${stormGauge(s)}
    <div class="map-float r rail">${railButtons(s, unread, openContacts)}    </div>
    ${placeBar}${tileAtlas}${panels}
  </div>`;
}

/** A Trench Outpost's Covenant buff, and whether you hold it. */
function outpostRow(s: GameState, t: Tile): string {
  const op = outpostOf(s, t);
  if (!op) return '';
  const held = t.owner === 'player';
  return `<p class="op-row${held ? ' held' : ''}"><i aria-hidden="true">⛯</i><span class="grow"><b>Trench Outpost</b><small>${held ? 'Held: every member gets' : 'Hold it and every member gets'}</small></span><b class="op-buff">+${op.pct}% ${esc(OUTPOST_BUFF_NAME[op.buff])}</b></p>`;
}
