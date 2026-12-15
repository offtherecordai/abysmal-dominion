/** Screens reached from the dock or the Dominion, loaded on first use (ui/lazy.ts): Quests, Events, Sub-Level Push, Heroes, Covenant and Raids. */
import { QUICK_RATIO } from '../data/sublevel';
import { linkCoords } from './coords';
import { DAILY_MILESTONES, DAILY_POINTS_MAX, DAILY_QUESTS, LOGIN_REWARDS, SERVER_EVENTS, type EventId, type QuestGoal } from '../data/content';
import * as Cu from '../core/catchup';
import * as C from '../core/covenant';
import { stormInfo } from '../core/storm';
import { fortnight, nextSlot, slotAt, weekIdxOf, weekLetter, weekSlots, weekStart, type CalKind, type CalSlot } from '../core/calendar';
import * as Te from '../core/territory';
import { outpostList } from '../core/outposts';
import * as Wr from '../core/wars';
import { tilePos, toCoord } from '../core/mapgeo';
import { KRAKEN_COV_MILES, KRAKEN_EVERY, LURE, OUTPOST_BUFF_NAME } from '../data/territory';
import type { Grant } from '../monetization/catalog';
import * as Su from '../core/systems/covenantSurge';
import { STORM_ICON, stormDefenseView, stormHelpModal, stormSchedModal } from './surgeui';
import { BATTLE_DURATION, BATTLE_NAME, BATTLE_OFFSET, RANK_REWARDS, citadelStatus } from '../core/citadel';
import { plumeIcon } from './thermal';
import { POW, PPL, evHead, infoBtn, stat, subTabs, tabPane, tierRow, rIcons } from './compact';
import { relayModal } from './relay';
import { RESOURCES, RESOURCE_IDS } from '../data/resources';
import { TROOPS, TROOP_CLASSES, squadSize } from '../data/troops';
import * as A from '../core/actions';
import { armyPower } from '../core/combat';
import * as E from '../core/economy';
import { fmtCompact, fmtNum, fmtTime } from '../core/format';
import * as L from '../core/liveops';
import * as Tr from '../core/ops/leviathanTrial';
import { comingUp } from '../platform/notify';
import * as P from '../core/progress';
import { leaderboard, type Board } from '../core/social';
import { DAY, dayIndex, type GameState } from '../core/state';
import { crownIcon } from './icons';
import { heroesScreen } from './heroui';
import { marchComposer } from './command';
import { covFoundForm, covInvites, covRows, covenantHub, covenantRallies } from './expcov';
import { chatPanel, unreadMentions } from './chat';
import { covGifts, giftsReady } from '../core/covgifts';
import { COVENANTS, FOUND_COST_CRYSTALS } from '../data/covenant';
import { sublevelScreen } from './sublevel';
import * as Ar from '../core/ops/crucible';
import * as V from '../core/pvp';
import * as G from '../core/veil';
import { veilRivalRow, veilStatus, veilTimer } from './veil';
import { veilIcon } from './veilfx';
import { pendingMail } from '../platform/liveops';
import { SLC, costHtml, esc, sprite, uiSprite } from './html';
import * as Wd from '../core/warden';
import { predatorIcon } from './profile';
import { dot, grantText, pane, tutClass } from './common';
import type { UiState } from './types';

// ---------------- Quests ----------------
/** Set while the Chapter Chest's lid lifts after the player taps Open, so a re-render keeps it open (main.ts). */
export const chapterAnim = { opening: false };
/** The painted Chapter Chest: sealed, or open (lid lifting when `open`; already open when `still`). */
const chapterChestArt = (open: boolean, still = false) => `<div class="cc-chest${open ? ' opened' : ''}${still ? ' still' : ''}" aria-hidden="true"><img class="cc-shut" src="${uiSprite('chest_chapter')}" alt="" draggable="false"><img class="cc-open" src="${uiSprite('chest_chapter_open')}" alt="" draggable="false"></div>`;

/** Where a quest's GO button sends the player (main.ts 'qgo'). */
const STAT_GO: Record<string, string> = { scans: 'map', monstersKilled: 'hunts', dredges: 'gather', freighters: 'freighter', buildsCompleted: 'base', promotions: 'heroes', recruits: 'heroes',
  troopsTrained: 'barracks', helpsRequested: 'queues', raidsWon: 'raids', rallies: 'hunts', cellsCaptured: 'map', crucibleWins: 'crucible', researchCompleted: 'research',
  salvageClaims: 'sublevel', depthsWins: 'sublevel', intelDone: 'intel', researchStarted: 'research', techDonations: 'covtech' };
export const goKey = (g: QuestGoal): string => g.kind === 'magmacore' ? 'b:magmacore' : g.kind === 'building' ? `b:${g.building}` : g.kind === 'stage' ? 'sublevel' : g.kind === 'heroStars' ? 'heroes' : g.kind === 'power' ? 'base' : STAT_GO[g.stat] ?? 'base';
const goBtn = (key: string) => `<button class="btn sm ghost cr-btn" data-act="qgo" data-v="${key}">GO</button>`;
const claimBtn = (act: string, v: string, tut = '') => `<button class="btn sm glow cr-btn${tut}" data-act="${act}" data-v="${v}">CLAIM</button>`;

/** One quest line: title, progress, reward rIcons, GO / CLAIM / ✓. The row's fill shows progress. */
const questRow = (title: string, a: number, b: number, reward: string, state: 'claimed' | 'ready' | 'open', btn: string) =>
  `<div class="crow ${state}" style="--p:${Math.min(100, (a / Math.max(1, b)) * 100).toFixed(1)}%"><b class="cr-t">${esc(title)}</b><span class="cr-n">${fmtNum(Math.min(a, b))}/${fmtNum(b)}</span>${reward}${state === 'claimed' ? '<span class="cr-done" aria-label="Claimed">✓</span>' : btn}</div>`;
const rank = (st: string) => (st === 'ready' ? 0 : st === 'open' ? 1 : 2);

export type QuestTab = 'chapter' | 'daily' | 'milestones';
export function questTabDots(s: GameState): Record<QuestTab, boolean> {
  const ch = P.currentChapter(s), dp = P.dailyPoints(s);
  return {
    chapter: !!ch && (ch.quests.some((q) => !s.quests.claimed.includes(q.id) && P.questProgress(s, q)[0] >= P.questProgress(s, q)[1]) || P.chapterChestReady(s)) || pendingMail(s).length > 0 || !!s.resupply,
    daily: DAILY_QUESTS.some((q) => P.dailyProgress(s, q.id) >= q.count && !s.daily.claimed.includes(q.id)) || DAILY_MILESTONES.some((m, i) => dp >= m.points && !s.daily.milestonesClaimed.includes(i)) || P.loginClaimable(s),
    milestones: Cu.MILESTONES.some((m) => Cu.milestoneReady(s, m)),
  };
}

function chapterTab(s: GameState, ui: UiState): { body: string; ready: number } {
  const ch = P.currentChapter(s);
  const mail = pendingMail(s).map((m) => `<div class="crow ready mail"><b class="cr-t">✉ ${esc(m.title)}</b>${rIcons(m.grants, 3)}${claimBtn('claimmail', esc(m.id))}</div>`).join('');
  const crate = s.resupply ? `<div class="crow ready"><b class="cr-t"><img class="cr-ico" src="${uiSprite('crate_closed')}" alt="" draggable="false">Re-Supply Crate</b><button class="btn sm glow cr-btn" data-act="resupply">OPEN</button></div>` : '';
  if (!ch) return { body: `${mail}${crate}<div class="ch-ban done">${chapterChestArt(true, true)}<b>ALL CHAPTERS COMPLETE</b></div>`, ready: pendingMail(s).length };
  const chestReady = P.chapterChestReady(s);
  const doneN = ch.quests.filter((q) => s.quests.claimed.includes(q.id)).length;
  const rows = ch.quests.map((q) => {
    const [a, b] = P.questProgress(s, q), claimed = s.quests.claimed.includes(q.id), st = claimed ? 'claimed' : a >= b ? 'ready' : 'open';
    return { st, html: questRow(q.text, a, b, rIcons(q.reward, 2), st, st === 'ready' ? claimBtn('claimquest', q.id, tutClass(ui, s, `quest-${q.id}`)) : goBtn(goKey(q.goal))) };
  }).sort((x, y) => rank(x.st) - rank(y.st));
  const ban = `<div class="ch-ban"><div class="grow"><b>CH. ${ch.n}: ${esc(ch.title.toUpperCase())}</b><div class="bar"><div style="width:${(doneN / ch.quests.length) * 100}%"></div></div></div>
    <button class="ch-chest${chestReady ? ' ready' : ''}" data-act="${chestReady ? 'chapterchest' : 'tip'}" data-v="${esc(`Chapter Chest: ${ch.chest.map(grantText).join(' + ')}`)}" aria-label="Chapter Chest">${chapterChestArt(chapterAnim.opening)}<small>${doneN}/${ch.quests.length}</small>${chestReady ? dot(1) : ''}</button>${ch.lore ? infoBtn('chapter') : ''}</div>`;
  const next = comingUp(s);
  const coming = next.length ? `<div class="cu"><h4>Coming up</h4>${next.map((r) => `<div class="cu-row"><b>${esc(r.title)}</b><span data-until="${r.at}">${fmtTime((r.at - s.now) / 1000)}</span></div>`).join('')}</div>` : '';
  return { body: `${mail}${crate}${ban}<div class="crows">${rows.map((r) => r.html).join('')}</div>${coming}`, ready: rows.filter((r) => r.st === 'ready').length + pendingMail(s).length };
}

/** The five Activity chests' pictures, smallest to grandest. */
const DAILY_CHEST_ART = ['chest_25', 'chest_50', 'chest_75', 'chest_100', 'chest_chapter'];
function dailyTab(s: GameState): { body: string; ready: number } {
  const dp = P.dailyPoints(s), resetAt = (dayIndex(s.now) + 1) * 86400000;
  const chests = DAILY_MILESTONES.map((m, i) => {
    const ok = dp >= m.points, c = s.daily.milestonesClaimed.includes(i), tip = `${m.points} pts: ${m.reward.map(grantText).join(' + ')}`;
    const art = DAILY_CHEST_ART[i] ?? 'chest_100';
    return `<button class="dchest${ok && !c ? ' ready' : ''}${c ? ' claimed' : ''}" style="left:${(m.points / DAILY_POINTS_MAX) * 100}%" data-act="${ok && !c ? 'dailymilestone' : 'tip'}" data-v="${ok && !c ? i : esc(tip)}" title="${esc(tip)}"><img src="${uiSprite(c ? `${art}_open` : art)}" alt="" draggable="false"><b>${m.points}</b></button>`;
  }).join('');
  const track = `<div class="d-head"><span class="d-pts"><b>${Math.min(dp, DAILY_POINTS_MAX)}</b><small>/${DAILY_POINTS_MAX}</small></span><span class="d-reset">⏳ <b data-until="${resetAt}">${fmtTime((resetAt - s.now) / 1000)}</b></span>${infoBtn('daily')}</div>
    <div class="dtrack"><div class="dbar"><div style="width:${Math.min(100, (dp / DAILY_POINTS_MAX) * 100)}%"></div></div>${chests}</div>`;
  const rows = DAILY_QUESTS.map((q) => {
    const p = P.dailyProgress(s, q.id), c = s.daily.claimed.includes(q.id), st = c ? 'claimed' : p >= q.count ? 'ready' : 'open';
    return { st, html: questRow(q.text, p, q.count, `<span class="t36 t-pts" data-act="tip" data-v="+${q.points} activity points"><b class="pts">+${q.points}</b></span>`, st, st === 'ready' ? claimBtn('claimdaily', q.id) : goBtn(STAT_GO[q.stat] ?? 'base')) };
  }).sort((x, y) => rank(x.st) - rank(y.st));
  const nd = P.nextLoginDay(s), canLogin = P.loginClaimable(s);
  const login = `<div class="login-strip">${LOGIN_REWARDS.map((g, i) => { const got = canLogin ? i < nd : i < s.login.streak, today = canLogin && i === nd;
      return `<span class="ld${got ? ' got' : ''}${today ? ' today' : ''}"><small>Day ${i + 1}</small>${rIcons(g, 1)}${got ? '<i class="ld-ok" aria-label="Claimed">✓</i>' : ''}</span>`; }).join('')}
    <button class="btn sm${canLogin ? ' glow' : ''} cr-btn" data-act="claimlogin" ${canLogin ? '' : 'disabled'}>${canLogin ? 'CLAIM' : '✓'}</button></div><p class="meta login-note">${P.loginGraceUsed(s) ? 'You missed a day: your streak is kept.' : 'Miss a day and your streak is kept, once a week.'}</p>`;
  return { body: `${track}<div class="crows">${rows.map((r) => r.html).join('')}</div>${login}`, ready: rows.filter((r) => r.st === 'ready').length };
}

const MS_BADGE: Record<Cu.MilestoneGroup, string> = { stratum: 'sublevel', dome: 'magmacore', covenant: 'covenant' };
function milestonesTab(s: GameState): { body: string; ready: number } {
  let ready = 0;
  const groups = (['stratum', 'dome', 'covenant'] as const).map((g) => {
    const list = Cu.MILESTONES.filter((m) => m.group === g), open = list.filter((m) => !Cu.milestoneClaimed(s, m.id));
    const rows = open.slice(0, 3).map((m) => {
      const [a, b] = Cu.milestoneProgress(s, m), r = Cu.milestoneReady(s, m);
      if (r) ready++;
      return questRow(m.name, a, b, rIcons(m.reward, 2), r ? 'ready' : 'open', r ? claimBtn('milestoneclaim', m.id) : '<span class="cr-lock" aria-label="Locked">🔒</span>');
    }).join('');
    return `<div class="ms-h"><img src="${uiSprite(`badge_${MS_BADGE[g]}`)}" alt="" draggable="false"><b>${Cu.MILESTONE_GROUP_NAME[g]}</b><small>${list.length - open.length}/${list.length}</small></div><div class="crows">${rows || '<div class="crow claimed"><b class="cr-t">✓</b></div>'}</div>`;
  }).join('');
  return { body: `${groups}`, ready };
}

export function questsView(s: GameState, ui: UiState): string {
  const tab: QuestTab = ui.questTab ?? 'chapter', d = questTabDots(s);
  const t = tab === 'daily' ? dailyTab(s) : tab === 'milestones' ? milestonesTab(s) : chapterTab(s, ui);
  const all = tab === 'chapter' ? 'claimallquests' : tab === 'daily' ? 'claimalldaily' : 'claimallmilestones';
  const footer = t.ready > 0 ? `<button class="btn glow claim-all" data-act="${all}">CLAIM ALL · ${t.ready}</button>` : '';
  return tabPane('Quests', subTabs('qtab', tab, [['chapter', 'Chapter', d.chapter], ['daily', 'Daily', d.daily], ['milestones', 'Growth', d.milestones]]), t.body, { footer });
}

// ---------------- Events ----------------
/** What the Events tab can show: one calendar slot (core/calendar.ts) at a time, plus the next if it starts within a day. */
export type EventTab = CalKind;
const CAL_NAME: Record<CalKind, string> = { mobilization: 'Brass Tide', trench_kill: 'Trench Kill Event', throne_clash: 'Trench Conquest', storm: 'Abyssal Pressure Storm', citadel: BATTLE_NAME };
const CAL_SHORT: Record<CalKind, string> = { mobilization: 'Brass Tide', trench_kill: 'Kill Event', throne_clash: 'Conquest', storm: 'Storm', citadel: 'Battle' };
const EV_ICON: Record<EventId, string> = { trench_kill: 'act_assault', mobilization: 'act_build', throne_clash: 'act_pin' };
const img = (k: string) => `<img src="${uiSprite(k)}" alt="" draggable="false">`;
const calIcon = (k: CalKind) => (k === 'storm' ? STORM_ICON : k === 'citadel' ? crownIcon : img(EV_ICON[k]));
const isPointsEvent = (k: CalKind): k is EventId => k === 'mobilization' || k === 'trench_kill' || k === 'throne_clash';
export const CAL_BTN = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M7.5 14h2M11 14h2M14.5 14h2M7.5 17.5h2M11 17.5h2"/></svg>';

/** The slots on show: the one under way, and the next if it starts within 24 hours. */
export function eventSlots(t: number): { slot: CalSlot; active: boolean }[] {
  const cur = slotAt(t), nxt = nextSlot(t);
  return [...(cur ? [{ slot: cur, active: true }] : []), ...(nxt.startAt - t <= DAY ? [{ slot: nxt, active: false }] : [])];
}
/** Which pills carry a dot: claimable points tiers, a live storm defense with milestones ready, the battle. */
export function eventDots(s: GameState): Record<string, boolean> {
  const out: Record<string, boolean> = { citadel: false, storm: Su.claimableCount(s) > 0 };
  for (const w of P.eventWindows(s)) { const pts = s.events.points[w.key] ?? 0, cl = s.events.claimed[w.key] ?? []; out[w.def.id] = w.active && w.def.tiers.some((t, i) => pts >= t.points && !cl.includes(i)); }
  return out;
}

function serverEvent(s: GameState, id: EventId): { body: string; ready: number } {
  const w = P.eventWindows(s).find((x) => x.def.id === id);
  if (!w) return { body: '', ready: 0 };
  const pts = Math.floor(s.events.points[w.key] ?? 0), claimed = s.events.claimed[w.key] ?? [];
  let ready = 0;
  const rows = w.def.tiers.map((t, i) => {
    const c = claimed.includes(i), ok = w.active && pts >= t.points && !c;
    if (ok) ready++;
    return tierRow(`${fmtNum(t.points)} pts`, (pts / t.points) * 100, t.reward, c ? 'claimed' : ok ? 'ready' : 'locked', 'eventclaim', `data-v="${w.def.id}" data-i="${i}"`);
  }).join('');
  return { body: `${evHead({ title: w.def.name, live: w.active, until: w.active ? w.endAt : w.startAt, now: s.now, label: w.active ? 'Ends in' : 'Starts in', pts: fmtNum(pts), info: `ev:${id}`, icon: img(EV_ICON[id]), bg: sprite(`ev/${id}`) })}<div class="crows">${rows}</div>`, ready };
}

function citadelView(s: GameState): string {
  const st = citadelStatus(s), w = st.window, r = st.reign, live = st.phase === 'battle';
  // Later on battle day, once it is over: say so, rather than counting down to next week's.
  const over = !live && slotAt(s.now)?.kind === 'citadel' && w.startAt > s.now + 2 * DAY;
  return `${evHead({ title: BATTLE_NAME, live, tag: live ? 'LIVE' : over ? 'ENDED' : st.phase === 'muster' ? 'MUSTER' : 'WEEKLY', until: live ? w.endAt : w.startAt, now: s.now, label: live ? 'Ends in' : over ? 'Next in' : 'Starts in', info: 'citadel', icon: crownIcon, bg: sprite('ev/throne_clash') })}
    <div class="ev-lord">${crownIcon}<b>${r ? esc(r.lord) : '—'}</b>${r ? `<span class="meta">[${esc(r.tag)}]</span>` : ''}</div>
    <div class="ev-acts"><button class="btn${live ? ' glow' : ' ghost'}" data-act="gocitadel">${live ? 'ENTER CITADEL' : 'VIEW CITADEL'}</button></div>
    ${outpostsCard(s)}`;
}
/** Trench Outposts: six strongholds round the Citadel, each a Covenant-wide buff while you hold it. */
function outpostsCard(s: GameState): string {
  const list = outpostList(s);
  if (!list.length) return '';
  const rows = list.map(({ def, tile }) => {
    const p = tilePos(tile), c = toCoord(p.x, p.y), held = tile.owner === 'player', rival = tile.owner !== 'player' && tile.owner !== 'neutral' ? s.world.pacts.find((a) => a.id === tile.owner)?.tag : '';
    return `<div class="op-li${held ? ' held' : ''}"><i class="op-i" aria-hidden="true">⛯</i><span class="grow"><b>+${def.pct}% ${esc(OUTPOST_BUFF_NAME[def.buff])}</b><small>${esc(def.name)} · ${held ? 'HELD' : rival ? `[${esc(rival)}]` : 'Unclaimed'} · Lv ${tile.level}</small></span><button class="btn sm${held ? ' ghost' : ' glow'}" data-act="gocoord" data-v="${c.X},${c.Y}">GO →</button></div>`;
  }).join('');
  const n = list.filter((x) => x.tile.owner === 'player').length;
  return `<div class="op-card"><div class="row"><b>Trench Outposts</b><span class="meta">${n}/${list.length} held</span></div>${rows}</div>`;
}

/** Rest days: the next event and its countdown. */
function restCard(s: GameState): string {
  const n = nextSlot(s.now);
  return `<div class="ev-rest" style="--ban:url(${sprite(n.kind === 'citadel' ? 'ev/throne_clash' : `ev/${n.kind}`)})"><span class="ev-ico">${calIcon(n.kind)}</span><span class="grow"><small>NEXT EVENT</small><b>${esc(CAL_NAME[n.kind])}</b></span>
    <span class="ev-rest-t"><small>Starts in</small><b data-until="${n.startAt}">${fmtTime((n.startAt - s.now) / 1000)}</b></span></div>`;
}

/**
 * The Events hub: the always-live events lead the icon bar (Trench Mobilization, Abyssal Hunt, Deep Dredge Rush and
 * the daily Leviathan Trial, core/liveops.ts), then the calendar's event of the day (Brass Tide, Kill Event, Storm,
 * Conquest, Battle) when one is on or coming up. Never a lone countdown.
 */
type HubTab = `live:${L.LiveId}` | 'live:trial' | CalKind | 'cal' | 'cvc' | 'svs' | 'roulette' | 'wrath' | 'bc' | 'hadal';
const LIVE_ART: Record<L.LiveId | 'trial', { icon: string; bg: string }> = {
  mobilize: { icon: 'act_build', bg: 'ev/mobilization' }, hunt: { icon: 'act_hunt', bg: 'ev/trench_kill' }, dredge: { icon: 'act_dredge', bg: 'ev/throne_clash' }, trial: { icon: 'act_behemoth', bg: 'ev/storm' },
};
export function eventsView(s: GameState, ui: UiState): string {
  const shown = eventSlots(s.now);
  const liveTabs: HubTab[] = [...L.LIVE_EVENTS.map((e) => `live:${e.id}` as HubTab), 'live:trial'];
  const keys: HubTab[] = ['cal', 'roulette', 'cvc', 'svs', 'wrath', 'bc', 'hadal', ...liveTabs, ...shown.map((x) => x.slot.kind)];
  const pick: HubTab = ui.eventTab && keys.includes(ui.eventTab as HubTab) ? ui.eventTab as HubTab : liveTabs[0];
  const trialDots = Tr.trial(s).attempts < Tr.TRIAL_ATTEMPTS ? 1 : 0;
  const liveBtn = (k: HubTab, name: string, art: { icon: string }, n: number) => `<button class="${pick === k ? 'on' : ''}" data-act="evtab" data-v="${k}"><span class="es-i">${img(art.icon)}</span><small>${esc(name)}</small><i class="es-live" aria-label="Live"></i>${dot(n)}</button>`;
  const strip = `<nav class="ev-strip ev-hub"><button class="es-cal${pick === 'cal' ? ' on' : ''}" data-act="evtab" data-v="cal"><span class="es-i">${CAL_BTN}</span><small>Calendar</small></button><button class="es-rw${pick === 'roulette' ? ' on' : ''}" data-act="evtab" data-v="roulette"><span class="es-i">${WHEEL_SVG}</span><small>Roulette</small><i class="es-live" aria-label="Live"></i>${dot(Lp.rouletteDot(s))}</button>${warBtn('cvc', 'Showdown', CVC_ICON, Wr.cvcLive(s.now), Wr.cvcReady(s), pick)}${warBtn('svs', 'Trench War', SVS_ICON, Wr.svsNow(s.now).phase === 'prep' || Wr.svsNow(s.now).phase === 'battle', Wr.svsReady(s), pick)}${warBtn('wrath', 'Kraken', WRATH_ICON, Wh.wrathWindow(s.now).live, Wh.wrathWindow(s.now).live && s.pact?.id ? Wh.sortiesLeft(s) : 0, pick)}${warBtn('bc', 'Current', BC_ICON, Bk.bcWindow(s.now).live, Bk.bcWindow(s.now).live ? Bk.BC_MILES.filter((m, i) => Bk.bc(s).pts >= m.pts && !Bk.bc(s).got.includes(i)).length : 0, pick)}${warBtn('hadal', 'Hadal War', `<img src="${sprite('map/citadel')}" alt="" draggable="false">`, !!hadalStatus()?.match || warNight(s.now).live, hadalStatus()?.match ? 1 : 0, pick)}${L.LIVE_EVENTS.map((e) => liveBtn(`live:${e.id}`, e.short, LIVE_ART[e.id], L.liveReady(s, e.id))).join('')}${liveBtn('live:trial', 'Trial', LIVE_ART.trial, trialDots)}
    ${shown.map(({ slot, active }) => `<button class="${pick === slot.kind ? 'on' : ''}" data-act="evtab" data-v="${slot.kind}"><span class="es-i">${calIcon(slot.kind)}</span><small>${CAL_SHORT[slot.kind]}</small>${active ? '<i class="es-live" aria-label="Live"></i>' : ''}</button>`).join('')}</nav>`;
  let body = '', footer = '';
  if (pick === 'cal') body = calendarTab(s);
  else if (pick === 'roulette') { const r = rouletteView(s); body = r.body; footer = r.footer; }
  else if (pick === 'cvc') { const r = cvcView(s); body = r.body; footer = r.footer; }
  else if (pick === 'svs') { const r = svsView(s); body = r.body; footer = r.footer; }
  else if (pick === 'wrath') { const r = wrathView(s); body = r.body; footer = r.footer; }
  else if (pick === 'bc') { const r = bcView(s); body = r.body; footer = r.footer; }
  else if (pick === 'hadal') { const r = hadalPanel(!!ui.net, s.now); body = r.body; footer = r.footer; }
  else if (pick.startsWith('live:')) {
    const id = pick.slice(5);
    if (id === 'trial') body = trialEvent(s);
    else { const r = liveEvent(s, id as L.LiveId); body = r.body; if (r.ready > 0) footer = `<button class="btn glow claim-all" data-act="liveclaimall" data-v="${id}">CLAIM ALL · ${r.ready}</button>`; }
  } else {
    const cal = pick as CalKind, sl = shown.find((x) => x.slot.kind === cal)?.slot;
    if (!sl) body = '';
    else if (cal === 'storm') { const r = stormDefenseView(s, ui.xp?.ops.surge ?? null, !!(ui.net && s.pact?.id), sl.endAt); body = r.body; footer = r.footer; }
    else if (cal === 'citadel') body = citadelView(s);
    else if (isPointsEvent(cal)) { const r = serverEvent(s, cal); body = r.body; if (r.ready > 0) footer = `<button class="btn glow claim-all" data-act="eventclaimall" data-v="${cal}">CLAIM ALL · ${r.ready}</button>`; }
    if (!shown.some((x) => x.active)) body = restCard(s) + body;
  }
  const wk = weekLetter(weekIdxOf(s.now));
  const right = `<span class="ph-wk" title="Weeks A and B alternate">WEEK ${wk}</span><button class="ph-cal" data-act="calendar" aria-label="Event calendar" title="Event calendar">${CAL_BTN}</button>`;
  return tabPane('Events', strip, body, { footer, right });
}

/**
 * The 7-Day Event Calendar tab: what is live right now, then a seven-day timeline of what comes next (UTC), each with
 * its countdown, a peek at the top reward and a GO button. One icon per event, almost no reading.
 */
interface CalItem { at: number; end: number; icon: string; name: string; act: string; v: string; reward: Grant[] }
function calItems(s: GameState, from: number, to: number): CalItem[] {
  const out: CalItem[] = [];
  const slotReward = (k: CalKind): Grant[] => (isPointsEvent(k) ? SERVER_EVENTS.find((e) => e.id === k)?.tiers.at(-1)?.reward ?? [] : k === 'storm' ? Su.milestoneReward('p', 2) : k === 'citadel' ? RANK_REWARDS[0] : []);
  for (let w = weekIdxOf(from); weekStart(w) < to; w++) for (const sl of weekSlots(w)) {
    if (sl.endAt <= from || sl.startAt >= to) continue;
    if (sl.kind === 'citadel') { const b = sl.startAt + BATTLE_OFFSET; out.push({ at: b, end: b + BATTLE_DURATION, icon: crownIcon, name: 'Sunken Citadel', act: 'evtab', v: 'citadel', reward: RANK_REWARDS[0] }); continue; }
    out.push({ at: sl.startAt, end: sl.endAt, icon: calIcon(sl.kind), name: CAL_SHORT[sl.kind], act: 'evtab', v: sl.kind, reward: slotReward(sl.kind) });
  }
  for (let k = Te.krakenStart(from); k < to; k += KRAKEN_EVERY) if (k + LURE.huntMs > from) out.push({ at: k, end: k + LURE.huntMs, icon: img('act_behemoth'), name: 'Kraken Hunt', act: 'gokraken', v: '', reward: KRAKEN_COV_MILES.at(-1)!.reward });
  // Covenant Showdown: prep from Monday, Battle Day on Saturday. Trench vs Trench: prep and the Sunday battle of its week.
  for (let w = weekIdxOf(from); weekStart(w) < to; w++) {
    const c = Wr.cvcWindow(weekStart(w));
    if (c.startAt < to && c.startAt >= from - 7 * DAY) out.push({ at: c.startAt, end: c.battleAt, icon: CVC_ICON, name: 'Showdown · Prep', act: 'evtab', v: 'cvc', reward: Wr.CVC_MILES.at(-1)!.reward });
    if (c.battleAt < to && c.battleAt >= from - DAY) out.push({ at: c.battleAt, end: c.endAt, icon: CVC_ICON, name: 'Showdown · Battle', act: 'evtab', v: 'cvc', reward: Wr.CVC_WIN });
    { const k = Bk.bcWindow(c.startAt); if (k.startAt < to && k.endAt > from) out.push({ at: k.startAt, end: k.endAt, icon: BC_ICON, name: 'The Black Current', act: 'evtab', v: 'bc', reward: Bk.BC_MILES.at(-1)!.grants }); }
    { const k = warNight(c.startAt); if (k.startAt < to && k.endAt > from) out.push({ at: k.startAt, end: k.endAt, icon: `<img src="${sprite('map/citadel')}" alt="" draggable="false">`, name: 'Hadal War Night', act: 'evtab', v: 'hadal', reward: hadalRewards('win', true) }); }
    { const k = Wh.wrathWindow(c.startAt); if (k.startAt < to && k.endAt > from) out.push({ at: k.startAt, end: k.endAt, icon: WRATH_ICON, name: 'Wrath of the Kraken', act: 'evtab', v: 'wrath', reward: Wh.REWARD_TIERS[2].grants }); }
    if (Wr.isSvsWeek(w)) { const v = Wr.svsWindow(w); out.push({ at: v.startAt, end: v.prepEnd, icon: SVS_ICON, name: 'Trench War · Prep', act: 'evtab', v: 'svs', reward: Wr.SVS_SERVER_REWARD[2] }, { at: v.battleAt, end: v.endAt, icon: SVS_ICON, name: 'Trench War · Battle', act: 'evtab', v: 'svs', reward: Wr.SVS_WIN }); }
  }
  const tier = Ar.TIERS[Ar.tierOf(s.crucible.rating)];
  for (let wk = Math.floor((from + 3 * DAY) / (7 * DAY)) + 1; wk * 7 * DAY - 3 * DAY < to; wk++) out.push({ at: wk * 7 * DAY - 3 * DAY, end: wk * 7 * DAY - 3 * DAY, icon: CRUCIBLE_ICON, name: 'Crucible Season', act: 'xmode', v: 'crucible', reward: tier.week });
  return out.sort((a, b) => a.at - b.at);
}
const CRUCIBLE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3l9 9M3 4l1-1h3l9 9-3 3-9-9zM20 3l-9 9M21 4l-1-1h-3l-4 4M7 17l-3 3M17 17l3 3M13.5 14.5l3 3 3-3-3-3"/></svg>';
/** Calendar rows with a reminder the player can switch off (keys used by platform/notify.ts). */
const REMINDABLE = new Set(['mobilization', 'trench_kill', 'throne_clash', 'storm', 'citadel', 'hadal', 'bc', 'wrath']);
function calendarTab(s: GameState): string {
  const now = s.now, today = Math.floor(now / DAY) * DAY;
  const items = calItems(s, today, today + 7 * DAY);
  const liveNow = [
    ...L.LIVE_EVENTS.map((e) => ({ icon: img(LIVE_ART[e.id].icon), name: e.short, end: L.liveEndsAt(now), act: 'evtab', v: `live:${e.id}` })),
    { icon: img(LIVE_ART.trial.icon), name: 'Trial', end: (dayIndex(now) + 1) * DAY, act: 'evtab', v: 'live:trial' },
    ...items.filter((x) => x.at <= now && now < x.end).map((x) => ({ icon: x.icon, name: x.name, end: x.end, act: x.act, v: x.v })),
  ];
  const live = `<div class="cl-live"><b class="cl-h"><i class="es-live"></i>LIVE NOW</b><div class="cl-chips">${liveNow.map((x) => `<button class="cl-chip" data-act="${x.act}" data-v="${x.v}"><span class="cl-i">${x.icon}</span><small>${esc(x.name)}</small><u data-until="${x.end}">${fmtTime((x.end - now) / 1000)}</u></button>`).join('')}</div></div>`;
  const days = Array.from({ length: 7 }, (_, i) => {
    const at = today + i * DAY, dt = new Date(at);
    const wd = i === 0 ? 'Today' : dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
    const list = items.filter((x) => x.at >= at && x.at < at + DAY && !(x.at <= now && now < x.end));
    const rows = list.map((x) => {
      const done = x.end <= now && x.end > x.at;
      return `<div class="cl-row${done ? ' done' : ''}"><span class="cl-i">${x.icon}</span><span class="grow"><b>${esc(x.name)}</b><small>${done ? 'Ended' : `in <u data-until="${x.at}">${fmtTime((x.at - now) / 1000)}</u>`} · ${new Date(x.at).toISOString().slice(11, 16)} UTC</small></span>${rIcons(x.reward, 2)}${done || !REMINDABLE.has(x.v) ? '' : `<button class="cl-bell${reminderMuted(x.v) ? ' off' : ''}" data-act="evremind" data-v="${x.v}" aria-pressed="${!reminderMuted(x.v)}" aria-label="${reminderMuted(x.v) ? 'Turn reminder on' : 'Turn reminder off'}">${reminderMuted(x.v) ? '🔕' : '🔔'}</button>`}${done ? '' : `<button class="btn sm glow cl-go" data-act="${x.act}" data-v="${x.v}">GO →</button>`}</div>`;
    }).join('');
    return `<div class="cl-day${i === 0 ? ' today' : ''}"><span class="cl-dt"><small>${wd}</small><b>${dt.getUTCDate()}</b></span><div class="cl-rows">${rows || '<span class="cl-rest">—</span>'}</div></div>`;
  }).join('');
  return `<div class="cl-tab">${live}<div class="cl-days">${days}</div></div>`;
}

// ---------------- Covenant Showdown & Trench vs Trench ----------------
const CVC_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3v18M6 4h10l-2 3 2 3H6"/><path d="M18 21V9"/><path d="M18 10h-6l1.5 2.5L12 15h6"/></svg>';
const SVS_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="7" cy="12" r="4.5"/><circle cx="17" cy="12" r="4.5"/><path d="M11.5 12h1M7 9.5v5M17 9.5v5"/></svg>';
const warBtn = (k: HubTab, name: string, icon: string, live: boolean, n: number, pick: HubTab) => `<button class="es-war${pick === k ? ' on' : ''}" data-act="evtab" data-v="${k}"><span class="es-i">${icon}</span><small>${esc(name)}</small>${live ? '<i class="es-live" aria-label="Live"></i>' : ''}${dot(n)}</button>`;
const ruleChips = (rules: Wr.ScoreRule[], half = false) => `<div class="wr-rules">${rules.map((r) => `<span class="wr-rule" title="${esc(r.label)}">${img(r.icon)}<b>+${fmtNum(half ? Math.round(r.pts / 2) : r.pts)}</b><small>${esc(r.label)}</small></span>`).join('')}</div>`;
const vsCard = (aTag: string, a: number, bTag: string, b: number, aName: string, bName: string) => {
  const pct = a + b > 0 ? (a / (a + b)) * 100 : 50;
  return `<div class="wr-vs"><div class="wr-side you"><small>${esc(aName)}</small><b>${esc(aTag)}</b><em>${fmtCompact(a)}</em></div><i class="wr-x">VS</i><div class="wr-side foe"><small>${esc(bName)}</small><b>${esc(bTag)}</b><em>${fmtCompact(b)}</em></div>
    <div class="wr-bar"><i style="width:${pct.toFixed(1)}%"></i></div></div>`;
};
const phaseChips = (labels: string[], cur: number) => `<div class="wr-phase">${labels.map((l, i) => `<span class="${i < cur ? 'done' : i === cur ? 'on' : ''}${l === 'BATTLE' ? ' battle' : ''}">${l}</span>`).join('')}</div>`;
function cvcView(s: GameState): { body: string; footer: string } {
  if (!s.covenant?.id && !s.pact?.id) return { body: `${evHead({ title: 'Covenant Showdown', live: false, until: Wr.cvcWindow(s.now).startAt, now: s.now, label: 'Next in', info: 'cvc', icon: CVC_ICON })}<p class="meta wr-join">Join a Covenant to fight in the weekly Showdown.</p>`, footer: '<button class="btn glow" data-act="tab" data-v="covenant">FIND A COVENANT</button>' };
  const w = Wr.cvcWindow(s.now), live = Wr.cvcLive(s.now), sc = Wr.cvcScores(s), foe = Wr.cvcFoe(s, w.week), v = Wr.wars(s).cvc;
  const battle = live && w.phase === 'battle';
  const head = evHead({ title: 'Covenant Showdown', live, tag: !live ? 'SOON' : battle ? 'BATTLE' : `PREP ${w.day + 1}/5`, until: !live ? w.startAt : battle ? w.endAt : w.battleAt, now: s.now, label: !live ? 'Starts in' : battle ? 'Ends in' : 'Battle Day in', pts: fmtNum(sc.mine), info: 'cvc', icon: CVC_ICON });
  const tag = `[${s.pact?.tag || s.covenant.tag || s.world.playerPact.tag}]`;
  let ready = 0;
  const rows = Wr.CVC_MILES.map((m, i) => { const got = v.got.includes(i), ok = live && sc.mine >= m.pts && !got; if (ok) ready++; return tierRow(fmtNum(m.pts), (sc.mine / m.pts) * 100, m.reward, got ? 'claimed' : ok ? 'ready' : 'locked', 'cvcclaim', `data-v="${i}"`); }).join('');
  const order = s.pact?.id ? s.covOrder : s.covenant.order, picks = order?.picks ?? 0;
  const last = v.last ? `<div class="wr-last${v.last.won ? ' won' : ''}"><b>${v.last.won ? 'VICTORY' : 'DEFEAT'}</b><span>Last week vs [${esc(v.last.foe)}] · ${fmtCompact(v.last.ours)} – ${fmtCompact(v.last.theirs)}</span></div>` : '';
  const flags = picks > 0 ? `<button class="wr-flag" data-act="gocovflags"><span>${crownIcon}</span><b>${picks} Prestige Flag pick${picks === 1 ? '' : 's'}</b><small>Gold-and-silver flags · the Warlord chooses</small><em>OPEN →</em></button>` : `<p class="wr-flagnote">${crownIcon}Win a Showdown: the Warlord unlocks one gold-and-silver Prestige Flag (${order?.prestige.length ?? 0}/5 unlocked).</p>`;
  const unmatched = !!s.pact?.id && !foe.id;
  const body = `${head}${vsCard(tag, sc.ours, unmatched ? '—' : `[${foe.tag}]`, sc.theirs, s.pact?.name || s.covenant.name || 'Your Covenant', foe.name)}${unmatched ? '<p class="meta wr-join">No rival Covenant has been matched yet: the next real Covenant to score this week becomes your rival. Your points still count toward the milestones.</p>' : ''}
    ${phaseChips(['MON', 'TUE', 'WED', 'THU', 'FRI', 'BATTLE'], !live ? -1 : battle ? 5 : w.day)}
    <div class="wr-sect"><b>${battle ? 'BATTLE DAY' : 'PREP DAYS'}</b><small>${battle ? 'Raids, rallies and strongholds score big; prep actions count half.' : 'Every upgrade, research, sub, Dredging run and Sea Monster scores.'}</small></div>
    ${ruleChips(battle ? Wr.BATTLE_RULES : Wr.PREP_RULES)}${battle ? ruleChips(Wr.PREP_RULES, true) : ''}
    <div class="crows">${rows}</div>${last}${flags}`;
  const go = battle ? '<button class="btn glow" data-act="evgo" data-v="trench">TO THE TRENCH →</button>' : '<button class="btn glow" data-act="evgo" data-v="mobilize">GO →</button>';
  return { body, footer: ready ? `<button class="btn glow claim-all" data-act="cvcclaimall">CLAIM ALL · ${ready}</button>` : go };
}
const WRATH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c-4 0-7 3-7 7 0 2 1 3 2 4l-2 6 3-2 1 3 2-3 1 3 1-3 2 3 1-3 3 2-2-6c1-1 2-2 2-4 0-4-3-7-7-7zM9.5 10a1 1 0 1 0 .01 0M14.5 10a1 1 0 1 0 .01 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
const BC_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8c3-3 6 3 9 0s6 3 9 0M3 13c3-3 6 3 9 0s6 3 9 0M3 18c3-3 6 3 9 0s6 3 9 0" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
/** The Black Current: the competitive Dredging event (core/blackcurrent.ts). */
function bcView(s: GameState): { body: string; footer: string } {
  const w = Bk.bcWindow(s.now), b = Bk.bc(s), f = Bk.field(w.live ? s.now : w.startAt), deg = Math.round((f.angle * 180) / Math.PI);
  const head = evHead({ title: 'The Black Current', live: w.live, tag: w.live ? `SHIFT ${f.slot + 1}` : 'TUE–WED', until: w.live ? w.endAt : w.startAt, now: s.now, label: w.live ? 'Ends in' : 'Rises in', pts: w.live ? fmtNum(b.pts) : undefined, info: 'bc', icon: BC_ICON, bg: 'ev/throne_clash' });
  const compass = `<div class="bc-card"><div class="bc-comp"><i style="transform:rotate(${deg}deg)">➤</i></div><div class="grow"><b>${w.live ? `Flowing ${['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'][Math.round(((deg % 360) + 360) % 360 / 45) % 8]}` : 'Calm before the current'}</b>
    <small>${w.live ? `Strength ${Math.round(f.strength * 100)}% · next shift in ${fmtTime((f.shiftAt - s.now) / 1000)}` : `Forecast: the first heading is set when it rises`}</small>
    <small>Pockets in a band yield +${Math.round(Bk.BAND_BONUS * 100)}% and score double. Sail with it to arrive sooner; against it, later.</small></div></div>`;
  let ready = 0;
  const rows = Bk.BC_MILES.map((m, i) => { const got = b.got.includes(i), ok = w.live && b.pts >= m.pts && !got; if (ok) ready++; return tierRow(fmtNum(m.pts), (b.pts / m.pts) * 100, m.grants, got ? 'claimed' : ok ? 'ready' : 'locked', 'bcclaim', `data-v="${i}"`); }).join('');
  const ranks = Bk.BC_RANK.map((r, i) => `<div class="wk-tier"><b>${i === 0 ? '#1' : `Top ${r.upTo}`}</b>${rIcons(r.grants)}</div>`).join('');
  const body = `${head}${compass}<div class="wr-sect"><b>YOUR CURRENT</b><small>Every resource your Dredging squads bring home scores; dredged in a band, double.</small></div><div class="crows">${rows}</div>
    <div class="wr-sect"><b>TRENCH RANKS</b><small>The Trench leaderboard is kept by the game server; ranks are paid when the event ends.</small></div><div class="wk-tiers">${ranks}</div>`;
  return { body, footer: ready ? `<button class="btn glow claim-all" data-act="bcclaimall">CLAIM ALL · ${ready}</button>` : w.live ? '<button class="btn glow" data-act="tab" data-v="map">TO THE TRENCH →</button>' : '<button class="btn ghost" disabled>Rises on Tuesday 00:00 UTC</button>' };
}
/** Wrath of the Kraken: the Covenant's shared boss (core/wrath.ts, server/src/wrath.ts). */
function wrathView(s: GameState): { body: string; footer: string } {
  const w = Wh.wrathWindow(s.now), v = Wh.wrathSave(s).view, cur = v && v.week === w.week ? v : null;
  const head = evHead({ title: 'Wrath of the Kraken', live: w.live, tag: !w.live ? 'WEEKEND' : cur?.defeated ? 'FELLED' : `PHASE ${cur?.phase ?? 1}/3`, until: w.live ? w.endAt : w.startAt, now: s.now, label: w.live ? 'Ends in' : 'Rises in', info: 'wrath', icon: WRATH_ICON, bg: 'ev/storm' });
  const tiers = Wh.REWARD_TIERS.map((t) => `<div class="wk-tier"><b>${esc(t.label)}</b>${rIcons(t.grants)}</div>`).join('');
  const hist = (cur?.history ?? v?.history ?? []).map((h) => `<span class="${h.won ? 'won' : ''}">${h.won ? '🏆' : '·'} ${h.members} pilots · top ${esc(h.top)}</span>`).join('');
  if (!s.pact?.id) return { body: `${head}<p class="meta wr-join">The Kraken is fought by a whole Covenant together. Join one to fly sorties against it.</p><div class="wk-tiers">${tiers}</div>`, footer: '<button class="btn glow" data-act="tab" data-v="covenant">FIND A COVENANT</button>' };
  const hpPct = cur ? (cur.hp / cur.hpMax) * 100 : 100, left = Wh.sortiesLeft(s);
  const board = cur?.top.length ? cur.top.map((t, i) => `<div class="wk-row${i === cur.rank - 1 ? ' you' : ''}"><b>${i + 1}</b><span>${esc(t.name)}</span><em>${fmtNum(t.share)}</em></div>`).join('') + (cur.rank > 5 ? `<div class="wk-row you"><b>${cur.rank}</b><span>You</span><em>${fmtNum(cur.mine)}</em></div>` : '') : '<p class="meta">No sorties yet this weekend.</p>';
  const body = `${head}<div class="wk-boss"><img src="${sprite('map/kraken')}" alt="" draggable="false">
      <div class="wk-hp"><i style="width:${hpPct.toFixed(1)}%"></i><u style="left:33.3%"></u><u style="left:66.6%"></u><small>${cur ? `${fmtNum(cur.hp)} / ${fmtNum(cur.hpMax)}` : 'A fresh Kraken'}${cur?.defeated ? ' · FELLED' : ''}</small></div>
      <div class="wk-wrath${cur?.enraged ? ' rage' : ''}"><small>WRATH ${cur?.wrath ?? 0}/${Wh.WRATH_MAX}${cur?.enraged ? ' · ENRAGED: strikers deal half' : ''}</small><i style="width:${cur?.wrath ?? 0}%"></i><u style="left:${Wh.WRATH_CALM}%"></u></div></div>
    <div class="wk-roles"><div><b>⚔ Striker</b><small>Your damage goes on the Kraken. Each striker sortie raises its Wrath by ${Wh.STRIKE_WRATH}.</small></div><div><b>🛡 Warden</b><small>Every hull plate you keep drains ${Wh.WARDEN_DRAIN} Wrath. Your damage counts half.</small></div></div>
    <div class="wr-sect"><b>CONTRIBUTION</b><small>Damage + Wrath drained (×400). Paid by rank when it falls.</small></div><div class="wk-board">${board}</div>
    <div class="wk-tiers">${tiers}</div>${hist ? `<div class="wk-hist"><b>PAST WEEKENDS</b>${hist}</div>` : ''}`;
  const can = w.live && !cur?.defeated && left > 0;
  return { body, footer: can ? `<div class="wk-fly"><button class="btn glow" data-act="wrathfly" data-v="striker">⚔ STRIKER · ${left}</button><button class="btn" data-act="wrathfly" data-v="warden">🛡 WARDEN</button></div>` : `<button class="btn ghost" disabled>${!w.live ? 'The Kraken rises on Friday' : cur?.defeated ? 'Felled this weekend' : 'No sorties left today'}</button>` };
}
function svsView(s: GameState): { body: string; footer: string } {
  const n = Wr.svsNow(s.now), w = n.w, sc = Wr.svsScores(s), v = Wr.wars(s).svs, my = Wr.trenchOf(s), rv = Wr.rivalTrench(s);
  const live = n.phase === 'prep' || n.phase === 'battle';
  const until = n.phase === 'upcoming' ? w.startAt : n.phase === 'prep' ? w.prepEnd : n.phase === 'rest' ? w.battleAt : w.endAt;
  const label = n.phase === 'upcoming' ? 'Prep starts in' : n.phase === 'prep' ? 'Prep ends in' : n.phase === 'rest' ? 'Battle in' : 'Battle ends in';
  const head = evHead({ title: 'Trench vs Trench', live, tag: n.phase === 'upcoming' ? 'MONTHLY' : n.phase === 'prep' ? `PREP ${n.day + 1}/5` : n.phase === 'rest' ? 'MUSTER' : 'BATTLE', until, now: s.now, label, pts: fmtNum(Wr.svsMine(s)), info: 'svs', icon: SVS_ICON });
  let ready = 0;
  const today = Wr.svsToday(s);
  const dayRows = Wr.SVS_DAY_MILES.map((p, i) => { const got = v.got.includes(`${w.week}:d${n.day}:${i}`), ok = n.phase === 'prep' && today >= p && !got; if (ok) ready++; return tierRow(fmtNum(p), (today / p) * 100, Wr.SVS_DAY_REWARD[i], got ? 'claimed' : ok ? 'ready' : 'locked', 'svsclaim', `data-v="d" data-i="${i}"`); }).join('');
  const srvRows = Wr.SVS_SERVER_MILES.map((p, i) => { const got = v.got.includes(`${w.week}:s0:${i}`), ok = n.phase === 'prep' && sc.ours >= p && !got; if (ok) ready++; return tierRow(fmtCompact(p), (sc.ours / p) * 100, Wr.SVS_SERVER_REWARD[i], got ? 'claimed' : ok ? 'ready' : 'locked', 'svsclaim', `data-v="s" data-i="${i}"`); }).join('');
  const battleBox = `<div class="wr-battle${n.phase === 'battle' ? ' live' : ''}">${crownIcon}<span class="grow"><b>${esc(Wr.SUPREME_TITLE)}</b><small>Sunday's Battle Of The Abyss decides it: cross-trench teleports open, and the winning Trench's top leader is crowned.</small></span>
    ${n.phase === 'battle' ? '<button class="btn glow" data-act="gocitadel">CROSS-TRENCH TELEPORT</button>' : ''}</div>`;
  const last = v.last ? `<div class="wr-last${v.last.won ? ' won' : ''}"><b>${v.last.won ? 'VICTORY' : 'DEFEAT'}</b><span>Last month vs Trench #${rv}${v.last.supreme ? ` · your leader was ${Wr.SUPREME_TITLE}` : ''}</span></div>` : '';
  const body = `${head}${vsCard(`#${my}`, sc.ours, `#${rv}`, sc.theirs, 'Your Trench', 'Rival Trench')}
    ${phaseChips(['MON', 'TUE', 'WED', 'THU', 'FRI', 'BATTLE'], n.phase === 'upcoming' ? -1 : n.phase === 'prep' ? n.day : n.phase === 'rest' ? 5 : 5)}
    ${ruleChips(Wr.PREP_RULES)}
    <div class="wr-sect"><b>TODAY · YOU</b><small>${fmtNum(today)} points today</small></div><div class="crows">${dayRows}</div>
    <div class="wr-sect"><b>TRENCH #${my}</b><small>Server milestones: every commander shares them</small></div><div class="crows">${srvRows}</div>${battleBox}${last}`;
  return { body, footer: ready ? `<button class="btn glow claim-all" data-act="svsclaimall">CLAIM ALL · ${ready}</button>` : n.phase === 'battle' ? '<button class="btn glow" data-act="gocitadel">TO THE CITADEL →</button>' : '<button class="btn glow" data-act="evgo" data-v="mobilize">GO →</button>' };
}

/** An always-live points event: the round's countdown, points, milestones and where to earn more. */
function liveEvent(s: GameState, id: L.LiveId): { body: string; ready: number } {
  const def = L.LIVE_BY_ID[id], pts = L.livePoints(s, id), got = L.live(s).got[id] ?? [];
  const next = def.tiers.find((t) => pts < t.points);
  let ready = 0;
  const rows = def.tiers.map((t, i) => {
    const c = got.includes(i), ok = pts >= t.points && !c;
    if (ok) ready++;
    return tierRow(`${fmtNum(t.points)}`, (pts / t.points) * 100, t.reward, c ? 'claimed' : ok ? 'ready' : 'locked', 'liveclaim', `data-v="${id}" data-i="${i}"`);
  }).join('');
  const bar = next ? `<div class="lv-next"><span>Next chest at <b>${fmtNum(next.points)}</b></span><div class="lv-bar"><i style="width:${Math.min(100, (pts / next.points) * 100).toFixed(1)}%"></i></div></div>` : '<div class="lv-next"><b>Every milestone reached this round</b></div>';
  return { body: `${evHead({ title: def.name, live: true, until: L.liveEndsAt(s.now), now: s.now, label: 'New round in', pts: fmtNum(pts), info: `live:${id}`, icon: img(LIVE_ART[id].icon), bg: sprite(LIVE_ART[id].bg) })}
    <div class="lv-how"><span>${esc(def.scoring)}</span><button class="btn sm glow lv-go" data-act="${def.go.act}" data-v="${def.go.v}">GO →</button></div>${bar}
    <div class="crows">${rows}</div>`, ready };
}

/** The daily Leviathan Trial, as an event: today's boss, best damage, the instant damage chests, and GO. */
function trialEvent(s: GameState): string {
  const t = Tr.trial(s), boss = Tr.bossOfDay(t.day), left = Tr.TRIAL_ATTEMPTS - t.attempts;
  // The damage chests open by themselves the moment a fight reaches them.
  const rows = Tr.THRESHOLDS.map((c, i) => { const got = t.chests.includes(i) || t.best >= c.at;
    return `<div class="crow tier ${got ? 'claimed' : 'locked'}" style="--p:${Math.min(100, (t.best / c.at) * 100).toFixed(1)}%"><b class="cr-l">${fmtCompact(c.at)}</b>${rIcons(c.grants)}${got ? '<span class="cr-done" aria-label="Opened">✓</span>' : '<span class="cr-lock">dmg</span>'}</div>`; }).join('');
  return `${evHead({ title: `Leviathan Trial: ${boss.name}`, live: true, tag: 'DAILY', until: (t.day + 1) * DAY, now: s.now, label: 'New boss in', pts: fmtCompact(t.best), info: 'live:trial', icon: img(LIVE_ART.trial.icon), bg: sprite(LIVE_ART.trial.bg) })}
    <div class="lv-how"><span>Best damage today: <b>${fmtCompact(t.best)}</b> · ${left} of ${Tr.TRIAL_ATTEMPTS} attempts left · daily leaderboard</span><button class="btn sm glow lv-go" data-act="livego" data-v="trial">GO →</button></div>
    <div class="crows">${rows}</div>`;
}

/** The 14-day schedule: Week A and Week B, each day's event and its top reward. */
export function calendarModal(s: GameState): string {
  const days = fortnight(s.now);
  const reward = (k: CalKind) => (isPointsEvent(k) ? SERVER_EVENTS.find((e) => e.id === k)?.tiers.at(-1)?.reward ?? [] : k === 'storm' ? Su.milestoneReward('p', 2) : []);
  const rows = days.map((d, i) => {
    const dt = new Date(d.at), wd = dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }), md = dt.getUTCDate();
    const head = i % 7 === 0 ? `<div class="cal-wk"><b>Week ${d.week}</b></div>` : '';
    const k = d.slot && d.slot.startAt <= d.at ? d.slot.kind : d.slot && d.slot.startAt < d.at + DAY ? d.slot.kind : null;
    const cont = d.slot && d.slot.startAt < d.at;
    return `${head}<div class="cal-d${d.today ? ' today' : ''}${k ? '' : ' rest'}"><span class="cal-dt"><small>${wd}</small><b>${md}</b></span>
      ${k ? `<span class="cal-i">${calIcon(k)}</span><span class="grow"><b>${esc(CAL_NAME[k])}</b><small>${cont ? 'day 2' : k === 'citadel' ? 'Sunken Citadel · weekly' : `${Math.round((d.slot!.endAt - d.slot!.startAt) / 3_600_000)}h`}</small></span>${cont ? '' : rIcons(reward(k), 3)}`
        : '<span class="grow cal-rest">Rest</span>'}</div>`;
  }).join('');
  return `<div class="info-sheet cal-sheet"><h2>Event Calendar</h2><p class="meta">UTC · one event a day · Weeks A and B alternate</p><div class="cal-list">${rows}</div></div>`;
}

/** The Thermal Forecast popover (from the HUD status pill): heat against demand, the next surge, and the two buildings that fix it. */
export function thermalModal(s: GameState): string {
  const th = E.thermal(s), sg = E.surgeAt(s), live = !!sg?.active, next = sg ? (sg.active ? sg.endAt : sg.startAt) : E.nextSurgeStart(s);
  const pct = th.demand ? Math.min(100, (th.heat / th.demand) * 100) : 100, short = th.heat < th.demand;
  const st = stormInfo(s);
  return `<div class="info-sheet th-pop"><div class="th-h">${plumeIcon}<b>${sg ? esc(sg.name) : 'Thermal Forecast'}</b>${infoBtn('thermal')}</div>
    <div class="heat${short ? ' short' : ''}"><div class="heat-row"><span class="heat-i">${plumeIcon}<b>${fmtNum(th.heat)}</b></span><span>/ <b>${fmtNum(th.demand)}</b></span>${sg ? `<span class="tag">×${sg.intensity.toFixed(2)}</span>` : ''}</div><div class="bar"><div style="width:${pct}%"></div></div></div>
    <div class="th-rows"><span>${live ? 'Surge ends in' : 'Next surge'} <b data-until="${next}">${fmtTime((next - s.now) / 1000)}</b></span>
      <span>${st.phase === 'active' ? 'Storm ends in' : 'Storm in'} <b data-until="${st.until}">${fmtTime((st.until - s.now) / 1000)}</b></span></div>
    <div class="ev-acts"><button class="btn${short ? ' glow' : ' ghost'}" data-act="selplotgo" data-v="p_exchanger">EXCHANGER</button><button class="btn ghost" data-act="selplotgo" data-v="p_magmacore">MAGMA CORE</button><button class="btn ghost" data-act="storm" title="Storm front and Core Overdrive"><img src="${uiSprite('cons_core_fuel_cell')}" alt="" draggable="false"></button></div></div>`;
}

/** Sonar Contacts (the Trench map's button): the 8h and 24h hunting contracts. */
export function contactsBody(s: GameState): string {
  const cards = A.activeBounties(s).map((b) => {
    const done = s.bounties.done.includes(b.id), ep = armyPower(b.enemy, { tier: b.tier, attackPct: 0, defensePct: 0, hpPct: 0 });
    const resetAt = (A.bountyWindow(s, b.window) + 1) * (b.window === '8h' ? 8 * 3600000 : 86400000);
    return `<div class="bty${done ? ' done' : ''}"><div class="bty-h"><b>${esc(b.name)}</b><span class="tag">${b.window.toUpperCase()}</span></div>
      <div class="bty-m">${stat(POW, fmtNum(ep))}${stat(SLC, String(b.stamina))}</div>${rIcons(b.reward, 3)}
      <div class="bty-f"><small>⏳ <b data-until="${resetAt}">${fmtTime((resetAt - s.now) / 1000)}</b></small><button class="btn sm${done ? '' : ' glow'}" data-act="bounty" data-v="${b.id}" ${done ? 'disabled' : ''}>${done ? '✓' : 'HUNT'}</button></div></div>`;
  }).join('');
  return `<div class="bty-head" style="--ban:url(${sprite('ev/bounties')})"><b>SONAR CONTACTS</b>${infoBtn('bounties')}</div><div class="bty-grid">${cards}</div>`;
}

/** Sheets opened from the Events tab, the HUD and the storm defense. */
export function sheetModal(s: GameState, ui: UiState, key: string): string {
  if (key === 'calendar') return calendarModal(s);
  if (key === 'thermal') return thermalModal(s);
  if (key === 'contacts') return `<div class="info-sheet ct-sheet">${contactsBody(s)}</div>`;
  if (key === 'stormsched') return stormSchedModal(s);
  if (key === 'stormhelp') return stormHelpModal(s, ui.xp?.ops.surge ?? null, !!(ui.net && s.pact?.id));
  return '';
}

/** The rules sheet behind each [i] button: everything the cards no longer say. */
export function infoModal(s: GameState, key: string): string {
  const ch = P.currentChapter(s);
  const p = (...l: string[]) => l.map((x) => `<p>${x}</p>`).join('');
  let title = 'Rules', body = '';
  if (key === 'chapter' && ch) { title = `Chapter ${ch.n}: ${esc(ch.title)}`; body = p(esc(ch.lore ?? ''), 'Finish every quest in the chapter, then open the Chapter Chest for the big reward.'); }
  else if (key.startsWith('live:')) {
    const id = key.slice(5);
    if (id === 'trial') { title = 'Leviathan Trial'; body = p('A new Leviathan rises every day at 00:00 UTC. It cannot be killed: deal all the damage you can in 90 seconds.', `Three attempts a day. Damage chests open the moment a fight reaches them; the daily leaderboard pays out by mail.`); }
    else { const d = L.LIVE_BY_ID[id as L.LiveId]; if (d) { title = d.name; body = p(esc(d.blurb), `Scoring: ${esc(d.scoring)}.`, `Always live: a new round, with fresh milestones, every ${L.LIVE_CYCLE_DAYS} days at 00:00 UTC. Claim reached milestones before the round ends.`); } }
  }
  else if (key === 'daily') { title = 'Daily Trench Directives'; body = p('Every directive you finish earns activity points. Chests open at 25, 50, 75 and 100 points: tap a chest to see what is inside.', 'Points, directives and chests reset at 00:00 UTC.', 'Log in every day for the streak reward. Miss a day and the streak resets.', 'A free Supply Drop refills every few hours.'); }
  else if (key === 'thermal') { title = 'Thermal Surges'; body = p('A surge hits every 6 hours and each one is stronger than the last.', 'If the dome\'s heat is below the surge\'s demand, dome integrity drops. Upgrade the Thermal Exchanger and the Magma Core, and research Thermal Weave, to stay ahead.'); }
  else if (key === 'bc') { title = 'The Black Current'; body = p('Every Tuesday and Wednesday (UTC) a cold current crosses the Trench in bands. Its heading and strength shift every four hours.', 'Strata Pockets in a band yield 50% more and score double; fleets sailing with the current arrive sooner, against it later. Every resource your Dredging squads bring home scores Black Current points for the milestones and the Trench leaderboard.'); }
  else if (key === 'wrath') { title = 'Wrath of the Kraken'; body = p('Every weekend (Friday 00:00 to Monday 00:00 UTC) your Covenant shares one Trench Kraken. Each member flies up to three 90-second sorties a day.', 'Strikers strip its hull but stir its Wrath; Wardens keep their hull and drain the Wrath. At 100 Wrath it enrages and strikers deal half until the Wrath is down to 60. Its phase follows the shared hull and changes its attacks. When it falls, everyone who flew is paid by rank.'); }
  else if (key === 'cvc') { title = 'Covenant Showdown'; body = p('Every week your Covenant is matched against one rival Covenant. Monday to Friday are Prep Days: upgrades, Naval Academy research, training, Dredging and Sea Monsters all score.', 'Saturday is Battle Day: raids, rallies and captured strongholds score big. The higher total at Sunday 00:00 UTC wins, and a win gives the Warlord one gold-and-silver Prestige Flag to unlock.'); }
  else if (key === 'svs') { title = 'Trench vs Trench'; body = p('Once a month, in the week of the last Sunday, your Trench races a rival Trench. Monday to Friday is the Prep phase: every commander\'s points add up, with daily personal chests and shared server chests.', 'On Sunday the Battle Of The Abyss opens cross-trench teleports. The winning Trench\'s top leader is crowned Supreme Lord Abyss.'); }
  else if (key === 'citadel') { title = BATTLE_NAME; body = p('A weekly, server-wide battle every Sunday. Covenants rally, attack and defend the Citadel at the centre of the Trench Map.', 'The Covenant that holds it longest wins, and its leader is crowned Lord Abyss.'); }
  else if (key === 'bounties') { title = 'Sonar Contacts'; body = p('Each contact can be hunted once per rotation. 8h contacts rotate every 8 hours, 24h contacts once a day.', 'Hunting costs Oxygen (O₂). Contacts score for the Trench Kill Event.'); }
  else if (key === 'storm') { title = 'Abyssal Pressure Storm'; body = p('Week A Saturdays (UTC). Your whole Covenant defends together against 20 waves, one every 2 minutes.', 'The Commander or an officer can lock in the start time inside the storm window once; otherwise it starts at 20:00 UTC.', 'Waves 10 and 20 are Elite Boss Waves: they strike the three strongest Domes and storm the Abyssal Bastion.', 'After two breaches, later waves pass your Dome by. Keep reinforcing teammates with Sentinel or Rally Submarines: each wave they guard earns double points.', 'Heat counts: a Dome whose heat covers its demand fights at +10%, a cold one at 85%.', 'Personal and Covenant milestones pay Core Fuel Cells, Crystals and Hydro-Accelerators.'); }
  else if (key === 'depths') { title = 'Depth Strata'; body = p('Each hero leads an escort of its own class from your Drydock. Hullguards beat Spearheads, Spearheads beat Divers, Divers beat Hullguards; Goliaths break guards and Leviathans.', 'A squad of three or more heroes fights at full strength.', 'Fights cost nothing and no subs are lost: retry as often as you like. A cleared stage can be replayed for free, without rewards.', `Quick Battle (⏭) opens once your squad has ${Math.round(QUICK_RATIO * 100)}% of the recommended power.`); }
  else if (key === 'crucible') { title = 'Abyssal Crucible'; body = p('Ranked 5v5 hero duels against other commanders\' defense squads.', 'Wins raise your rating and tier; a few challenges refresh every day.'); }
  else if (key.startsWith('ev:')) { const d = SERVER_EVENTS.find((e) => `ev:${e.id}` === key); if (d) { title = d.name; body = p(esc(d.blurb), `<b>Scoring:</b> ${esc(d.scoring)}`, 'Claim each tier while the event is live.'); } }
  return `<div class="info-sheet"><h2>${title}</h2>${body}<button class="btn" data-act="closemodal">OK</button></div>`;
}

// ---------------- Sub-Level Push ----------------
export function sublevelView(s: GameState, ui: UiState): string { return sublevelScreen(s, ui, 'base'); }
export { squadModal, rewardModal } from './sublevel';
export { backpackView, packModal } from './backpack';
import { commanderView as commanderScreen } from './commanderview';
import { WHEEL_SVG, packGiftSection, rouletteView } from './loopsui';
import * as Lp from '../core/loops';
import * as Wh from '../core/wrath';
import * as Bk from '../core/blackcurrent';
import { hadalPanel, hadalStatus } from './hadal';
import { hadalRewards, warNight } from '../core/hadal';
import { reminderMuted } from '../platform/notify';
/** The Commander screen, with the Leaderboards drawn by this module. */
export const commanderView = (s: GameState, ui: UiState, canInstall: boolean) => commanderScreen(s, ui, () => rankingsTab(s, ui), canInstall);

function reportCard(s: GameState) {
  const r = s.reports?.[0];
  if (!r) return '';
  return `<div class="card mt"><h3>Last battle · ${linkCoords(r.title)}</h3><div class="report"><div class="${r.won ? 'win' : 'loss'}">${r.won ? 'VICTORY' : 'DEFEAT'} in ${r.battle.rounds.length} rounds · power ${fmtNum(r.battle.attackerPower)} vs ${fmtNum(r.battle.defenderPower)}</div></div><button class="btn sm mt" data-act="reportview" data-v="${r.id}">Read report</button></div>`;
}


export function heroesView(s: GameState, ui: UiState): string {
  const tut = !s.tutorial.done && P.TUTORIAL[s.tutorial.step]?.target === 'recruit-silver';
  return heroesScreen(s, ui.selectedHero, !!ui.heroDetail, tut);
}

/** Sonar Beacon drawer: the Relic Key recruitment that used to sit on top of the hero screen. */
export const beaconModal = (s: GameState, ui: UiState) => relayModal(s, ui);

// ---------------- Covenant & leaderboards ----------------
export type CovTop = 'mine' | 'chat' | 'war' | 'gifts';
export type CovSolo = 'create' | 'join' | 'invites';

/** Rankings: pinned board pills, then dense rows (#, name, tag, value); your rank stays visible. */
export function rankingsTab(s: GameState, ui: UiState): string {
  const you = { power: A.totalPower(s), magmacore: E.magmaCoreLevel(s), crucible: s.crucible.rating };
  const fmtV = (v: number) => (ui.board === 'magmacore' ? `Lv ${v}` : fmtNum(v));
  const pills = `<div class="rk-pills">${(['power', 'magmacore', 'crucible'] as Board[]).map((b) => `<button data-act="board" data-v="${b}" class="${ui.board === b ? 'on' : ''}">${b === 'power' ? 'Global Power' : b === 'magmacore' ? 'Magma Core' : 'Crucible'}</button>`).join('')}</div>`;
  const row = (r: { rank: number; name: string; tag?: string; value: number; you?: boolean; npc?: boolean }) => `<div class="rk-row${r.you ? ' you' : ''}${r.rank <= 3 ? ` top${r.rank}` : ''}"><b class="rk-n">${r.rank}</b><span class="rk-name">${r.npc ? '<i class="npc-tag">NPC</i>' : ''}${esc(r.name)}${r.tag ? ` <em>[${esc(r.tag)}]</em>` : ''}</span><span class="rk-v">${fmtV(r.value)}</span></div>`;
  const live = ui.net?.boards[ui.board];
  if (live) {
    const rows = live.rows.slice(0, 12).map((r) => row({ rank: r.rank, name: r.name, value: r.value, you: r.you })).join('') || '<p class="meta">—</p>';
    return `${pills}<div class="rk-list">${rows}</div>${live.you ? `<div class="rk-you">${row({ rank: live.you.rank, name: live.you.name, value: live.you.value, you: true })}</div>` : ''}`;
  }
  const lb = leaderboard(s, ui.board, you);
  const yr = lb.rows[lb.yourRank - 1];
  // Offline: the ladder is your save against simulated commanders, every one of them labelled NPC.
  return `${pills}<p class="meta rk-note">Offline ladder: other commanders here are NPCs. Sign in to see the real Trench.</p><div class="rk-list">${lb.rows.slice(0, 12).map((r) => { const you = (r as { you?: boolean }).you; return row({ rank: r.rank, name: r.name, tag: r.covenant, value: r.value, you, npc: !you }); }).join('')}</div>${yr ? `<div class="rk-you">${row({ rank: lb.yourRank, name: yr.name, tag: yr.covenant, value: yr.value, you: true })}</div>` : ''}`;
}

/** Crucible: tier, rating, challenges left and the way in, then the last battle report as one row. */
function crucibleTab(s: GameState): string {
  const left = Ar.attemptsLeft(s), r = s.reports?.[0];
  const last = r ? `<div class="crow ${r.won ? 'ready' : 'lost'}"><span class="tag ${r.won ? 'live' : 'bad'}">${r.won ? 'VICTORY' : 'DEFEAT'}</span><b class="cr-t">${linkCoords(r.title)}</b>${stat(POW, `${fmtNum(r.battle.attackerPower)} / ${fmtNum(r.battle.defenderPower)}`, 'cr-n')}<button class="btn sm ghost cr-btn" data-act="reportview" data-v="${r.id}">VIEW</button></div>` : '';
  return `<div class="cru-card"><img class="cru-art" src="${uiSprite('act_crucible')}" alt="" draggable="false"><div class="grow"><div class="ev-t"><b>ABYSSAL CRUCIBLE</b><span class="tag">5v5</span></div>
      <div class="cru-m"><span>${esc(Ar.TIERS[Ar.tierOf(s.crucible.rating)].name)}</span>${stat('<span class="st-g">★</span>', fmtNum(s.crucible.rating))}${stat(`<img class="st14" src="${uiSprite('act_crucible')}" alt="Challenges" draggable="false">`, String(left))}</div></div>${infoBtn('crucible')}</div>
    <button class="btn glow big-cta" data-act="gocrucible">🏟 CHALLENGE</button>
    ${last ? `<div class="sect-h">LAST BATTLE</div>${last}<button class="btn sm ghost" data-act="reports">ALL REPORTS</button>` : ''}`;
}

/** Today's three Covenant gifts: one row each with its progress, the reward icons and CLAIM. */
function giftsTab(s: GameState): string {
  const gs = covGifts(s);
  if (!gs.length) return '<div class="shop-empty"><b>Join a Covenant to open its daily gifts</b><p class="meta">Every member gets free chests each day: one for showing up, more for assists, donations, rallies and supply beacons.</p></div>';
  const ready = gs.filter((g) => g.ready).length;
  return `${packGiftSection(s)}<div class="sect-h">TODAY · FREE FOR EVERY MEMBER</div>${ready ? `<button class="btn glow claim-all cg-all" data-act="covgiftall">CLAIM ALL · ${ready}</button>` : ''}<div class="crows">${gs.map((g) => tierRow(`${esc(g.name)} <small>${g.have}/${g.need}</small>`, (g.have / g.need) * 100, g.grants, g.claimed ? 'claimed' : g.ready ? 'ready' : 'locked', 'covgift', `data-v="${g.id}"`)).join('')}</div>`;
}

export function covenantView(s: GameState, ui: UiState): string {
  const net = ui.net, a = net?.covenants ?? null, mine = a?.mine;
  const pills = (act: string, cur: string, items: [string, string][]) => `<nav class="rk-pills">${items.map(([k, n]) => `<button data-act="${act}" data-v="${k}" class="${cur === k ? 'on' : ''}">${n}</button>`).join('')}</nav>`;
  // One answer for every gate: the server roster once it has loaded, else the membership the save carries.
  const member = net ? (a ? !!mine : !!C.membership(s)) : C.inCovenant(s);
  if (!member) {
    // Sailing alone: found one, join an open one, or answer an invitation.
    const t: CovSolo = ui.covSolo ?? 'join';
    const netRows = (cta: string) => (a?.open ?? []).map((g) => `<div class="crow open"><span class="cv-tag sm">${esc(g.tag)}</span><b class="cr-t">${esc(g.name)}</b>${stat(PPL, `${g.members}/${g.max}`, 'cr-n')}<button class="btn sm glow cr-btn" data-act="netcovjoin" data-v="${g.id}">${cta}</button></div>`).join('');
    let body = '';
    if (net && !a) body = '<p class="meta">…</p>';
    else if (t === 'create') body = net ? covFoundForm(ui, 'netcovcreate', 500, s.crystals) : covFoundForm(ui, 'covfound', FOUND_COST_CRYSTALS, s.crystals);
    else if (t === 'join') body = `<div class="crows">${(net ? netRows('JOIN') : covRows(COVENANTS)) || '<p class="meta">—</p>'}</div>`;
    else {
      const inv = ui.covInv ?? 'invite';
      const invited = net ? '' : covRows(covInvites(), 'ACCEPT');
      body = `${pills('covinv', inv, [['invite', 'Invite'], ['apply', 'Apply']])}${inv === 'invite'
        ? (invited ? `<div class="crows">${invited}</div>` : '<div class="shop-empty"><b>No invitations yet</b><button class="btn glow" data-act="covsolo" data-v="join">JOIN A COVENANT</button></div>')
        : '<div class="shop-empty"><b>No applications waiting</b><button class="btn glow" data-act="covsolo" data-v="join">JOIN A COVENANT</button></div>'}`;
    }
    return tabPane('Covenant', subTabs('covsolo', t, [['create', 'Create'], ['join', 'Join'], ['invites', 'Invites']]), body, {});
  }
  // The Covenant screen opens on its chat.
  const t: CovTop = ui.covTop ?? 'chat';
  let body = '', footer = '';
  if (t === 'chat') body = chatPanel(s, ui);
  else if (t === 'gifts') body = giftsTab(s);
  else if (t === 'war') {
    const w = ui.covWar ?? 'rallies';
    body = `${pills('covwar', w, [['rallies', 'Rallies'], ['crucible', 'Crucible']])}${w === 'rallies' ? `<div class="cp-inline">${covenantRallies(s, ui)}</div>` : crucibleTab(s)}`;
    footer = `<button class="btn glow" data-act="gosys" data-v="surge">BENTHIC SURGE</button>`;
  }
  // Leaving lives in the Covenant's Settings, behind a confirmation (not a button pinned under every page).
  else body = covenantHub(s, { ...ui, rankings: () => rankingsTab(s, ui) });
  return tabPane('Covenant', subTabs('covtop', t, [['chat', 'Chat', unreadMentions(s, ui).size > 0], ['mine', 'My Covenant'], ['war', 'War / Crucible', Ar.payoutReady(s)], ['gifts', 'Gifts', giftsReady(s) + Lp.packGifts(s).length > 0]]), body, { footer, fill: t === 'chat', cls: 'covenant' });
}

// ---------------- Raids (PvP) ----------------
export function raidsView(s: GameState, ui: UiState): string {
  const targets = V.pvpTargets(s);
  const sel = targets.find((t) => t.id === ui.selectedTarget) ?? null;
  const prot = G.veiled(s), newcomer = prot && s.pvp.veilKind === 'newcomer';
  const status = `<div class="card gv-card"><h3>Dome Defense</h3>${veilStatus(s, true)}<dl class="kv">
    <dt>Home defense fleet</dt><dd>${fmtNum(squadSize(s.troops))} · ⚔ ${fmtNum(A.homePower(s))}</dd>
    <dt>Habitat wall bonus</dt><dd>+${(E.level(s, 'dome') * 1.5).toFixed(1)}% DEF</dd>
    <dt>Vault-protected</dt><dd>${fmtNum(E.vaultProtected(s))} of each resource</dd>
    <dt>Medbay</dt><dd>${squadSize(s.wounded)}/${E.hospitalCap(s)}</dd></dl>
    <p class="meta mt">${prot ? `Scouting or attacking another Commander shatters your ${newcomer ? 'Newcomer ' : ''}Ghost Veil and starts a ${G.VEIL_COOLDOWN_MIN}-minute cooldown. Monster hunts, Stranded Pods and Covenant Hunts do not.` : `Losing a defense raises a ${G.EMERGENCY_VEIL_MIN}-minute Emergency Ghost Veil. Raiders take 25% of unprotected resources.`}</p>
    <div class="row-flex mt"><button class="btn sm" data-act="veil">${veilIcon()} Ghost Veil · ${G.veilsOwned(s)} in inventory</button><button class="btn sm ghost" data-act="gotostore" data-v="veils">Packs</button></div></div>`;
  const list = targets.map((t) => {
    const sc = V.isScouted(s, t.id);
    const ep = armyPower(t.squad, t.defense);
    return `<button class="hero-card target ${sel?.id === t.id ? 'sel' : ''}" data-act="seltarget" data-v="${t.id}"><div class="tgt-dome t${Math.min(5, Math.ceil(t.magmacore / 5.5))}"></div>
      <div class="grow"><b>${esc(t.name)}</b> <span class="meta">[${t.covenant}]</span>${Wd.isRogue(s, t.name) ? `<span class="rogue-tag">${predatorIcon}Rogue</span>` : ''}<div class="meta">Magma Core Lv ${t.magmacore} · ${fmtTime(E.marchTravel(s, V.raidTravelSeconds(s, t)))} away</div>
      <div class="meta">${t.veiled ? `<span class="gv-tag">${veilIcon()}Ghost Veil · ${veilTimer(s, t.veilUntil)}</span>` : sc ? `⚔ ${fmtNum(ep)} · loot ~${fmtNum(RESOURCE_IDS.reduce((a, r) => a + (t.loot[r] ?? 0), 0) * V.RAID_LOOT_PCT * 2)}` : '❔ Unscouted'}</div></div></button>`;
  }).join('') || '<p class="meta">No commanders in range.</p>';
  let detail = '<div class="card"><h3>Pick a target</h3><p class="meta">Scout first: raiding blind is how armies die.</p></div>';
  if (sel) {
    const sc = V.isScouted(s, sel.id);
    detail = `<div class="card"><h3>${esc(sel.name)} [${sel.covenant}]</h3><dl class="kv"><dt>Magma Core</dt><dd>Lv ${sel.magmacore} · ${esc(domeName(sel.magmacore))}</dd>
      <dt>Commander power</dt><dd>${fmtNum(sel.power)}</dd>
      ${Wd.isBullying(A.totalPower(s), sel.power) ? `<dt>Far weaker dome</dt><dd class="wd-weak">Plunder cut to ${Math.round(Wd.lootScale(A.totalPower(s), sel.power) * 100)}% · counts toward ${Wd.PREDATOR_TITLE}</dd>` : ''}
      ${sc ? `<dt>Defenders</dt><dd>${TROOP_CLASSES.map((c) => `${sel.squad[c]} ${c}`).join(' · ')}</dd><dt>Defense power</dt><dd>${fmtNum(armyPower(sel.squad, sel.defense))}</dd>
        ${RESOURCE_IDS.map((r) => `<dt>${RESOURCES[r].short} lootable</dt><dd>${fmtNum((sel.loot[r] ?? 0) * V.RAID_LOOT_PCT * 2)}</dd>`).join('')}` : '<dt>Defenders</dt><dd>Unknown</dd>'}</dl>
      ${sel.veiled ? veilRivalRow(s, sel.veilUntil) : `<div class="row-flex mt">${costHtml(s, V.scoutCost(s))}<button class="btn sm ghost" data-act="scout" data-v="${sel.id}">📡 Scout</button></div>`}<div class="row-flex mt"><button class="btn sm ghost" data-act="vaultvisit" data-v="${esc(sel.id)}|${esc(sel.name)}|${sel.power}">Observation Vault</button></div></div>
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
    : net.targets.map((t) => `<button class="hero-card target ${ui.selectedTarget === 'real:' + t.id ? 'sel' : ''}" data-act="seltarget" data-v="real:${t.id}"><div class="tgt-dome t${Math.min(5, Math.ceil(t.magmacore / 5.5))}"></div>
      <div class="grow"><b>${esc(t.name)}</b> ${t.pact ? `<span class="meta">[${esc(t.pact)}]</span>` : ''}<div class="meta">Magma Core Lv ${t.magmacore} · ⚔ ${fmtNum(t.power)} · ${fmtTime(t.travelSec)} away</div>
      <div class="meta">${t.protected ? `<span class="gv-tag">${veilIcon()}Ghost Veil${t.veilUntil ? ` · ${veilTimer(s, t.veilUntil)}` : ''}</span>` : !t.inRange ? 'Out of range (±5 Magma Core levels)' : net.intel[t.id] ? `Scouted · defense ${fmtNum(net.intel[t.id].defensePower)}` : '❔ Unscouted'}</div></div></button>`).join('') || '<p class="meta">No other players yet — invite friends to the trench!</p>';
  const list = `<div class="card"><h3>Real commanders <button class="btn sm ghost" data-act="refreshtargets" style="float:right">↻</button></h3><div class="hero-list">${items}</div></div>`;
  const id = ui.selectedTarget?.startsWith('real:') ? ui.selectedTarget.slice(5) : null;
  const t = id ? net.targets?.find((x) => x.id === id) : null;
  if (!t) return { list, detail: null };
  const intel = net.intel[t.id];
  const blocked = t.protected ? G.VEIL_BOUNCE : !t.inRange ? 'Target is out of range' : undefined;
  const detail = `<div class="card"><h3>${esc(t.name)}${t.pact ? ` [${esc(t.pact)}]` : ''} <span class="pill net online" style="font-size:11px">Player</span></h3><dl class="kv">
      <dt>Magma Core</dt><dd>Lv ${t.magmacore} · ${esc(domeName(t.magmacore))}</dd><dt>Commander power</dt><dd>${fmtNum(t.power)}</dd><dt>Travel</dt><dd>${fmtTime(t.travelSec)} — they will see you coming</dd>
      ${intel ? `<dt>Defenders</dt><dd>${TROOP_CLASSES.map((c) => `${fmtNum(intel.troops[c] ?? 0)} ${TROOPS[c].name}`).join(' · ')}</dd><dt>Defense power</dt><dd>${fmtNum(intel.defensePower)}</dd>
        ${RESOURCE_IDS.map((r) => `<dt>${RESOURCES[r].short} lootable</dt><dd>${fmtNum(intel.lootable[r] ?? 0)}</dd>`).join('')}` : '<dt>Defenders</dt><dd>Unknown — scout first</dd>'}</dl>
      <div class="row-flex mt">${costHtml(s, V.scoutCost(s))}<button class="btn sm ghost" data-act="scoutreal" data-v="${t.id}" ${t.inRange && !t.protected ? '' : 'disabled'}>📡 Scout</button><button class="btn sm ghost" data-act="vaultvisit" data-v="${esc(t.id)}|${esc(t.name)}">Observation Vault</button></div>${t.protected ? veilRivalRow(s, t.veilUntil ?? 0) : ''}</div>
    <div class="card mt">${marchComposer(s, ui, { act: 'raidreal', target: t.id, reason: blocked, label: 'Raid' })}</div>`;
  return { list, detail };
}
const domeName = (o: number) => ['Salvage Pressure Dome', 'Pressurized Brass Habitat', 'Sunken Vault Sanctuary', 'Cobalt Spire Citadel', 'Sovereign Abyssal Metropolis'][Math.min(4, Math.max(0, o <= 5 ? 0 : o <= 10 ? 1 : o <= 15 ? 2 : o <= 20 ? 3 : 4))];

export { gearModal } from './heroui';
export { playbackModal } from './expcov';
