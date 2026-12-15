/**
 * Fast-forward battle playback for written reports (the Sub-Level Push itself is ui/sublevel.ts).
 * Covenant: join or found one, Assist All, Covenant Doctrines, Trench Kraken rallies and the member roster.
 */
import { PPL, stat } from './compact';
import { SEA_MONSTERS } from '../data/content';
import { COVENANTS, DOCTRINES, DOCTRINE_BY_ID, DOCTRINE_MAX, DONATIONS, DONATION_CHARGES_MAX, ASSISTS_PER_DAY, doctrineXpNeed, type DoctrineId } from '../data/covenant';
import { RESOURCES } from '../data/resources';
import { TROOPS, TROOP_CLASSES, squadSize } from '../data/troops';
import * as A from '../core/actions';
import * as C from '../core/covenant';
import * as E from '../core/economy';
import { fmtNum, fmtTime } from '../core/format';
import type { CombatReport } from '../core/reports';
import type { GameState } from '../core/state';
import { CLASS_COLOR, hasArt, heroPortrait, heroShort, subSvg } from './art';
import { marchComposer, type ComposerUi } from './command';
import { CRY, esc, sprite } from './html';
import { reignStrip } from './citadel';
import { chips } from './common';
import { accordsTab, territoryTab } from './territory';
import { charterHead, charterOf, flagsPage, membersPage, warlordPage } from './charter';
import type { UiState } from './types';
import { covReports, helpBoard, rallyBoard, realHelp, realHelpCount } from '../net/helpboard';
import * as G from '../core/picket';

/** Fast-forward battle playback: round-by-round fleet strength for both sides, hero bursts, then the verdict. */
export function playbackModal(_s: GameState, r: CombatReport, round: number, speed: number): string {
  const b = r.battle, total = b.rounds.length, done = round >= total;
  const at = round <= 0 ? null : b.rounds[Math.min(total, round) - 1];
  const left = (side: 'a' | 'd') => (at ? (side === 'a' ? at.attackerLeft : at.defenderLeft) : side === 'a' ? b.attackerStart : b.defenderStart);
  const bar = (side: 'a' | 'd') => {
    const start = side === 'a' ? b.attackerStart : b.defenderStart, now = left(side);
    return TROOP_CLASSES.filter((c) => (start[c] ?? 0) > 0).map((c) => `<div class="pb-row" style="--sc:${CLASS_COLOR[c]}">${subSvg(c, 'pb-sub')}<span class="pb-bar"><i style="width:${(((now[c] ?? 0) / Math.max(1, start[c])) * 100).toFixed(0)}%"></i></span><b>${fmtNum(Math.round(now[c] ?? 0))}</b></div>`).join('');
  };
  const pctOf = (side: 'a' | 'd') => { const st = squadSize(side === 'a' ? b.attackerStart : b.defenderStart) || 1; return Math.round((squadSize(left(side)) / st) * 100); };
  const bursts = (b.bursts ?? []).filter((u) => u.round === round);
  return `<div class="pb${done ? (r.won ? ' win' : ' loss') : ''}">
    <div class="pb-head"><h2>${esc(r.title)}</h2><span class="pb-round">${done ? (r.won ? 'VICTORY' : 'DEFEAT') : `Round ${Math.max(1, round)} / ${total}`}</span></div>
    <div class="pb-sides"><div class="pb-side a"><h3>Your fleet <b>${pctOf('a')}%</b></h3>${bar('a')}${(b.heroes ?? []).length ? `<div class="pb-heroes">${(b.heroes ?? []).map((id) => heroPortrait(id, 'pb-img')).join('')}</div>` : ''}</div>
      <div class="pb-side d"><h3>Abyss <b>${pctOf('d')}%</b></h3>${bar('d')}</div></div>
    <div class="pb-burst">${bursts.map((u) => `<span>✹ ${esc(heroShort(u.hero))} · ${esc(u.skill)} +${u.pct}%</span>`).join('')}</div>
    ${done ? `${r.won && r.loot.length ? `<div class="meta">First clear</div>${chips(r.loot)}` : r.won ? '' : '<p class="meta">Level heroes, enhance gear and commission more subs, then try again.</p>'}
      <div class="pb-acts"><button class="btn" data-act="reportview" data-v="${r.id}">Full report</button><button class="btn glow" data-act="closemodal">Continue</button></div>`
      : `<div class="pb-acts">${[1, 2, 4].map((x) => `<button class="btn sm${speed === x ? ' glow' : ' ghost'}" data-act="pbspeed" data-v="${x}">×${x}</button>`).join('')}<button class="btn sm" data-act="pbskip">Skip ⏭</button></div>`}</div>`;
}

// ---------------- Covenant ----------------
export type CovTab = 'picket' | 'flags' | 'charter' | 'territory' | 'accords' | 'assist' | 'doctrines' | 'vault' | 'rallies' | 'members' | 'rankings' | 'crucible' | 'reports';
export interface CovUi extends ComposerUi { net?: UiState['net']; covTab: CovTab; covDoctrine: DoctrineId; rallyJoin: string | null; forms: { covName: string; covTag: string }; covPage?: UiState['covPage']; covMember?: string | null; covDraft?: UiState['covDraft'] }
/** A doctrine's icon inside the card's medallion: the painted icon once delivered, else the line icon. */
const docIcon = (d: { id: string; icon: string }) => {
  const art = `doctrines/${d.id}.png`;
  return hasArt(art)
    ? `<span class="cv-dico art"><img src="${sprite(art)}" alt="" draggable="false"></span>`
    : `<span class="cv-dico"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d.icon}"/></svg></span>`;
};

/** One line per Covenant: tag, name, members and the button. The motto is the row's tooltip. */
export function covRows(list: readonly typeof COVENANTS[number][], cta = 'JOIN'): string {
  return list.map((c) => `<div class="crow open" title="${esc(c.motto)}"><span class="cv-tag sm" style="background:${c.color}">${esc(c.tag)}</span><b class="cr-t">${esc(c.name)}</b>${stat(PPL, String(c.members), 'cr-n')}<button class="btn sm glow cr-btn" data-act="covjoin" data-v="${c.id}">${cta}</button></div>`).join('');
}
/** Covenants that take new crews as they come: these send a commander who sails alone an invitation. */
export const covInvites = () => COVENANTS.filter((c) => c.powerMult <= 1);
/** The form that founds a Covenant: a name, a tag and the price. */
export function covFoundForm(ui: { forms: { covName: string; covTag: string } }, act: string, cost: number, crystals: number): string {
  return `<div class="cv-found"><input class="txt" data-input="f-covname" maxlength="24" placeholder="Covenant name" value="${esc(ui.forms.covName)}"><input class="txt" data-input="f-covtag" maxlength="4" placeholder="TAG" value="${esc(ui.forms.covTag)}">
    <button class="btn glow" data-act="${act}" ${crystals >= cost ? '' : 'disabled'}>CREATE · ${CRY}${cost}</button></div>`;
}

/** Real Covenant (online): the server's help board, other members' actual timers. */
function realAssistTab(s: GameState): string {
  const b = helpBoard(), reqs = b.requests.filter((r) => r.endAt > s.now && r.helps < r.maxHelps), left = b.assistsLeft;
  return `<div class="cv-assist"><div class="cv-bigact"><div class="grow"><b>${reqs.length} open request${reqs.length === 1 ? '' : 's'}</b><small>Each assist cuts a member's real build, research or repair timer by 1% (at least 1 minute) · +3 Honor · ${left} left today</small></div>
      <button class="btn glow cv-all" data-act="assistall" ${reqs.length && left > 0 ? '' : 'disabled'}>🤝 Assist All</button></div>
    <div class="cv-reqs">${reqs.map((r) => `<div class="cv-req"><span class="cv-rk k-${r.kind}">${r.kind === 'build' ? '⚒' : r.kind === 'research' ? '⚙' : '✚'}</span><span class="grow"><b>${esc(r.name)}</b><small>${esc(r.label)}</small></span>
      <span class="cv-rh">${r.helps}/${r.maxHelps}<small>${fmtTime(Math.max(0, r.endAt - s.now) / 1000)}</small></span></div>`).join('') || '<p class="meta">No open requests. When a member taps Help on a timer it shows here.</p>'}</div></div>`;
}
function assistTab(s: GameState): string {
  if (realHelp(s)) return realAssistTab(s);
  const reqs = C.allyRequests(s, A.totalPower(s)), open = reqs.filter((r) => !r.helpedByYou && r.helps < r.maxHelps).length;
  const left = C.assistsLeft(s);
  return `<div class="cv-assist"><div class="cv-bigact"><div class="grow"><b>${open} open request${open === 1 ? '' : 's'}</b><small>Each assist cuts a member's build, research or repair timer by 1% (at least 1 minute) · +3 Honor · ${left}/${ASSISTS_PER_DAY} left today</small></div>
      <button class="btn glow cv-all" data-act="assistall" ${open && left > 0 ? '' : 'disabled'}>🤝 Assist All</button></div>
    <div class="cv-reqs">${reqs.map((r) => `<div class="cv-req${r.helpedByYou ? ' done' : ''}"><span class="cv-rk k-${r.kind}">${r.kind === 'build' ? '⚒' : r.kind === 'research' ? '⚙' : '✚'}</span><span class="grow"><b>${esc(r.member)}</b><small>${esc(r.label)}</small></span>
      <span class="cv-rh">${r.helps}/${r.maxHelps}<small>${fmtTime(r.left / 1000)}</small></span></div>`).join('') || '<p class="meta">No open requests. Members post new ones every few minutes.</p>'}</div></div>`;
}

function doctrineTab(s: GameState, ui: CovUi): string {
  const focus = C.focusDoctrine(s), sel = DOCTRINE_BY_ID[ui.covDoctrine] ?? DOCTRINES[0];
  const cards = DOCTRINES.map((d) => {
    const st = C.doctrinesOf(s)[d.id] ?? { level: 0, xp: 0 }, need = doctrineXpNeed(st.level), max = st.level >= DOCTRINE_MAX;
    return `<button class="cv-doc${d.id === sel.id ? ' on' : ''}${d.id === focus ? ' focus' : ''}" data-act="covdoc" data-v="${d.id}">
      ${docIcon(d)}<b>${esc(d.name)}</b><small>+${(st.level * d.pctPerLevel).toFixed(1).replace(/\.0$/, '')}% ${esc(d.effect)}</small>
      <span class="cv-dlv">Lv ${st.level}/${DOCTRINE_MAX}</span><span class="cv-dbar"><i style="width:${max ? 100 : ((st.xp / need) * 100).toFixed(0)}%"></i></span>${d.id === focus ? '<em class="cv-focus">×2 today</em>' : ''}</button>`;
  }).join('');
  const st = C.doctrinesOf(s)[sel.id] ?? { level: 0, xp: 0 }, max = st.level >= DOCTRINE_MAX;
  const left = C.donationsLeft(s), mult = sel.id === focus ? 2 : 1;
  const packs = DONATIONS.map((p) => `<button class="btn cv-don" data-act="donate" data-v="${sel.id}" data-p="${p.id}" ${!max && left > 0 && s.resources[p.res] >= p.amount ? '' : 'disabled'}><span>${fmtNum(p.amount)} ${esc(RESOURCES[p.res].short)}</span><small>+${p.xp * mult} XP · +${p.honor * mult} Honor</small></button>`).join('');
  return `<div class="cv-docs"><div class="cv-dgrid">${cards}</div>
    <div class="cv-donate"><div class="row"><b>${esc(sel.name)}</b><span class="meta">${max ? 'Maxed' : `${fmtNum(st.xp)}/${fmtNum(doctrineXpNeed(st.level))} XP`} · <b class="cv-charges">${left}/${DONATION_CHARGES_MAX}</b> charges${C.donationCharges(s).nextAt ? ` · +1 in <b data-until="${C.donationCharges(s).nextAt}">${fmtTime((C.donationCharges(s).nextAt - s.now) / 1000)}</b>` : ''}</span></div><div class="cv-packs">${packs}</div></div></div>`;
}

function ralliesTab(s: GameState, ui: CovUi): string {
  const power = A.totalPower(s);
  const mine = s.marches.filter((m) => m.rally && m.returnAt > s.now);
  const mineHtml = mine.map((m) => {
    const r = m.rally!, mustering = s.now < r.launchAt;
    // A real rally's roster comes from the server's board: real commanders only.
    const live = r.realId ? [...rallyBoard().open, ...rallyBoard().recent].find((x) => x.id === r.realId) : undefined;
    const roster = live ? live.members.map((j) => ({ name: j.you ? `${s.commander} (you)` : j.name, power: j.power, at: r.startAt }))
      : [{ name: r.you ? `${s.commander} (you)` : r.leader, power: A.fleetPower(s, m.squad, m.heroIds ?? []), at: r.startAt }, ...r.joiners];
    const arrived = live ? roster.slice(1) : C.rallyArrived(m, s.now);
    const outcome = m.rallyOutcome ? `<span class="tag ${m.rallyOutcome.won ? 'ok' : 'bad'}">${m.rallyOutcome.won ? 'Victory' : 'Defeat'} · ${m.rallyOutcome.members} commanders</span>` : '';
    return `<div class="cv-rally mine"><div class="row"><b>🐙 ${esc(m.targetName ?? 'Trench Kraken')}</b><span class="cv-rt">${mustering ? `Launch in <b data-until="${r.launchAt}">${fmtTime((r.launchAt - s.now) / 1000)}</b>` : s.now < m.arriveAt ? `Arrives <b data-until="${m.arriveAt}">${fmtTime((m.arriveAt - s.now) / 1000)}</b>` : `Home <b data-until="${m.returnAt}">${fmtTime((m.returnAt - s.now) / 1000)}</b>`}</span></div>
      <div class="fl-bar"><div data-bar="${r.startAt},${r.launchAt}" style="width:0%"></div></div>
      <div class="cv-joiners">${roster.map((j, i) => { const here = i === 0 || j.at <= s.now; return `<span class="${here ? 'in' : ''}">${here ? '●' : '○'} ${esc(j.name.split(' ')[0])}<small>${fmtNum(j.power)}</small></span>`; }).join('')}</div>
      <div class="row"><span class="meta">${r.you ? 'You lead' : `Led by ${esc(r.leader)}`} · ${r.realId ? `${roster.length} commander${roster.length === 1 ? '' : 's'}${mustering ? ' so far' : ''}` : `${arrived.length + 1}/${r.joiners.length + 1} at the rally point · NPC crews`}</span>${outcome}${r.you && mustering ? `<button class="btn sm ghost" data-act="rallycancel" data-v="${m.id}">Cancel</button>` : ''}</div></div>`;
  }).join('');
  if (realHelp(s)) return realRallies(s, ui, mineHtml);
  const open = C.openRallies(s, power);
  const openHtml = open.map((r) => {
    const b = SEA_MONSTERS.find((x) => x.id === r.bossId)!;
    const sel = ui.rallyJoin === r.id;
    return `<div class="cv-rally${sel ? ' sel' : ''}"><div class="row"><b>${esc(r.leader)} → ${esc(b.name)} <small>Lv ${b.level}</small></b><span class="cv-rt">Launch <b data-until="${r.launchAt}">${fmtTime((r.launchAt - s.now) / 1000)}</b></span></div>
      <div class="fl-bar"><div data-bar="${r.startAt},${r.launchAt}" style="width:0%"></div></div>
      <div class="row"><span class="meta">${r.joiners.filter((j) => j.at <= s.now).length + 1}/${r.joiners.length + 1} joined · needs 1+ Goliath</span>${r.joined ? '<span class="tag">Joined</span>' : `<button class="btn sm" data-act="rallypick" data-v="${sel ? '' : r.id}">${sel ? 'Close' : 'Join'}</button>`}</div>
      ${sel && !r.joined ? marchComposer(s, ui, { act: 'rallyjoin', target: r.id, travel: 60 + b.level * 5, label: 'Join Rally', rally: true }) : ''}</div>`;
  }).join('');
  return `<div class="cv-rallies">${mineHtml ? `<h3>Your rallies</h3>${mineHtml}` : ''}
    <h3>Open rallies <i class="npc-tag">NPC</i></h3>${openHtml || '<p class="meta">No rallies mustering. A member starts one about every 10 minutes.</p>'}
    <button class="btn ghost mt" data-act="startrally">📯 Start a Kraken rally</button>
    <p class="meta">Rallies muster for 5 minutes, then launch together. Every contingent needs at least one ${esc(TROOPS.rally.name)}.</p></div>`;
}

/** A real Covenant's rallies: mustering ones from real members (join with your own fleet) and recent outcomes. */
function realRallies(s: GameState, ui: CovUi, mineHtml: string): string {
  const b = rallyBoard();
  const open = b.open.filter((r) => r.launchAt > s.now && !s.marches.some((m) => m.rally?.realId === r.id));
  const openHtml = open.map((r) => {
    const sel = ui.rallyJoin === r.id;
    return `<div class="cv-rally${sel ? ' sel' : ''}"><div class="row"><b>${esc(r.leader)} → ${esc(r.name)} <small>Lv ${r.level}</small></b><span class="cv-rt">Launch <b data-until="${r.launchAt}">${fmtTime((r.launchAt - s.now) / 1000)}</b></span></div>
      <div class="fl-bar"><div data-bar="${r.startAt},${r.launchAt}" style="width:0%"></div></div>
      <div class="cv-joiners">${r.members.map((j) => `<span class="in">● ${esc(j.name.split(' ')[0])}<small>${fmtNum(j.power)}</small></span>`).join('')}</div>
      <div class="row"><span class="meta">${r.members.length} commander${r.members.length === 1 ? '' : 's'} · needs 1+ ${esc(TROOPS.rally.name)}</span><button class="btn sm" data-act="rallypick" data-v="${sel ? '' : r.id}">${sel ? 'Close' : 'Join'}</button></div>
      ${sel ? marchComposer(s, ui, { act: 'rallyjoin', target: r.id, travel: 60 + r.level * 5, label: 'Join Rally', rally: true }) : ''}</div>`;
  }).join('');
  const recent = b.recent.filter((r) => r.outcome).slice(0, 5).map((r) => `<div class="cv-rally done"><div class="row"><b>${esc(r.leader)} → ${esc(r.name)} <small>Lv ${r.level}</small></b><span class="tag ${r.outcome!.won ? 'ok' : 'bad'}">${r.outcome!.won ? 'Victory' : 'Defeat'}</span></div><span class="meta">${r.members.map((j) => esc(j.name)).join(', ')}</span></div>`).join('');
  return `<div class="cv-rallies">${mineHtml ? `<h3>Your rallies</h3>${mineHtml}` : ''}
    <h3>Open rallies</h3>${openHtml || '<p class="meta">No Covenant rallies mustering right now. Start one and every member is called.</p>'}
    ${recent ? `<h3>Recent rallies</h3>${recent}` : ''}
    <button class="btn ghost mt" data-act="startrally">📯 Start a Kraken rally</button>
    <p class="meta">Rallies muster for 5 minutes, then launch together. The battle is fought once with every commander's fleet and each of you gets the same result. Every contingent needs at least one ${esc(TROOPS.rally.name)}.</p></div>`;
}

/** Pickets (core/picket.ts): subs stationed in fellow members' domes, which fight beside the host when raided. */
function picketTab(s: GameState, roster: { id: string; name: string; you: boolean; power: number }[]): string {
  const here = G.pickets(s), out = G.picketsOut(s), home = squadSize(s.troops);
  // A Picket Fleet still sailing shows its arrival countdown; once in the dome it defends with the host.
  const when = (at: number, there: string) => (at > s.now ? `arrives in <b data-until="${at}">${fmtTime((at - s.now) / 1000)}</b>` : there);
  const hereRows = here.map((g) => `<div class="cv-gar"><span class="grow"><b>${esc(g.name)}</b><small>${fmtNum(squadSize(g.squad))} subs · ${when(g.at, 'stationed here, defending your dome')}</small></span><button class="btn sm ghost" data-act="picketend" data-v="from:${g.from}">Send home</button></div>`).join('');
  const outRows = out.map((g) => `<div class="cv-gar"><span class="grow"><b>${esc(g.name)}</b><small>${fmtNum(squadSize(g.squad))} subs · ${when(g.at, 'on station')} · all that is left returns at once when recalled</small></span><button class="btn sm" data-act="picketend" data-v="to:${g.to}">Recall</button></div>`).join('');
  const members = roster.filter((m) => !m.you).map((m) => `<div class="cv-gar"><span class="grow"><b>${esc(m.name)}</b><small>${fmtNum(m.power)} power</small></span>
    ${[10, 25].map((p) => `<button class="btn sm${p === 25 ? '' : ' ghost'}" data-act="picketsend" data-v="${m.id}" data-p="${p}" ${home > 0 ? '' : 'disabled'}>Send ${p}%</button>`).join('')}</div>`).join('');
  return `<div class="cv-picket">
    <p class="meta">Send subs to a fellow member's dome: once they arrive they fight beside that commander's own fleet when a raid lands and share its losses. Up to ${G.PICKET_SLOTS} Picket Fleets per dome. A send bigger than a dome's room is trimmed to fit. Your dome houses <b>${fmtNum(G.picketSize(s))} / ${fmtNum(G.picketCap(s))}</b> picket subs.</p>
    <h3>Stationed in your dome</h3>${hereRows || '<p class="meta">No Picket Fleets here.</p>'}
    <h3>Your Picket Fleets abroad</h3>${outRows || '<p class="meta">None sent.</p>'}
    <h3>Reinforce a member <small>${fmtNum(home)} subs in port</small></h3>${members || '<p class="meta">No other members yet.</p>'}</div>`;
}

const REPORT_ICON: Record<string, string> = { rally: '🐙', assault: '⚔', raid: '⚔', defense: '🛡', contest: '⛏' };
/** The real Covenant's shared battle archive: every member's rallies, assaults, raids, defences and pocket fights. */
function reportsTab(s: GameState): string {
  const list = covReports().reports;
  const ago = (t: number) => { const m = Math.max(0, Math.round((s.now - t) / 60_000)); return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };
  const rows = list.map((r) => `<div class="cv-rep ${r.won ? 'won' : 'lost'}"><span class="cv-rk">${REPORT_ICON[r.kind] ?? '⚔'}</span><span class="grow"><b>${esc(r.name)}</b><small>${esc(r.title)}${r.allies ? ` · ${r.allies + 1} commanders` : ''}</small><small>${fmtNum(r.power)} vs ${fmtNum(r.enemy)} power · ${fmtNum(r.lost)} subs lost · ${ago(r.at)}</small></span><span class="tag ${r.won ? 'ok' : 'bad'}">${r.won ? 'Victory' : 'Defeat'}</span></div>`).join('');
  return `<div class="cv-reps"><p class="meta">Every member's rallies, assaults, raids, defences and Strata Pocket fights, newest first.</p>${rows || '<p class="meta">No shared battles yet.</p>'}</div>`;
}

/** Members, flags and the Warlord's controls: the charter screen shared with server play (ui/charter.ts). */
function membersTab(s: GameState, ui: CovUi): string {
  const c = charterOf(s, { net: ui.net ?? null });
  if (!c) return '';
  return ui.covTab === 'flags' ? flagsPage(c) : ui.covTab === 'charter' ? warlordPage(c, ui.covDraft) : membersPage(c, ui.covMember);
}

/** My Covenant: its header, then Territory, Accords, Assist, Hullworks and Members behind a row of pills. */
export function covenantHub(s: GameState, ui: CovUi): string {
  const c = s.covenant, online = !!ui.net, ch = charterOf(s, { net: ui.net ?? null });
  // Online (a real Covenant) the shared systems are real: Assist, Tech, Accords, Picket, Reports and the Territory
  // board (structures, reserves, pins: server/src/covterritory.ts).
  const tabs: [CovTab, string][] = online
    ? [['members', 'Members'], ['flags', 'Flags'], ['charter', ch?.warlord ? 'Warlord' : 'Charter'], ['territory', 'Territory'], ['assist', 'Assist'], ['doctrines', 'Tech'], ['accords', 'Accords'], ['picket', 'Picket'], ['reports', 'Reports']]
    : [['members', 'Members'], ['flags', 'Flags'], ['charter', ch?.warlord ? 'Warlord' : 'Charter'], ['territory', 'Territory'], ['accords', 'Accords'], ['assist', 'Assist'], ['doctrines', 'Tech']];
  const cur: CovTab = tabs.some(([t]) => t === ui.covTab) ? ui.covTab : 'members';
  const openReq = realHelp(s) ? realHelpCount(s) > 0 : C.allyRequests(s, A.totalPower(s)).filter((r) => !r.helpedByYou && r.helps < r.maxHelps).length && C.assistsLeft(s) > 0;
  // A pip marks a claimable reward or a member asking for help, never an action that is merely available.
  const badge = (t: CovTab) => ((t === 'assist' && openReq) || (t === 'flags' && ch?.warlord && ch.order.picks > 0) ? '<i class="pip"></i>' : '');
  const body = cur === 'territory' ? territoryTab(s, ui) : cur === 'accords' ? accordsTab(s, !!ch?.warlord) : cur === 'assist' ? assistTab(s) : cur === 'doctrines' ? doctrineTab(s, ui) : cur === 'reports' ? reportsTab(s) : cur === 'picket' ? picketTab(s, ch?.roster ?? []) : membersTab(s, { ...ui, covTab: cur });
  const extra = `<div class="ch-side"><span title="${C.donationsLeft(s)} donations and ${C.assistsLeft(s)} assists left today">${stat('<span class="st-g">✦</span>', fmtNum(c.honor))}</span>${online ? '' : '<button class="btn sm ghost" data-act="covleave">Leave</button>'}</div>`;
  return `${ch ? charterHead(ch, extra) : ''}
    ${reignStrip(s)}<nav class="cv-tabs">${tabs.map(([t, l]) => `<button class="${cur === t ? 'on' : ''}" data-act="covtab" data-v="${t}">${l}${badge(t)}</button>`).join('')}</nav>
    <div class="cv-in">${body}</div>`;
}
/** War: the Covenant's open rallies. */
export const covenantRallies = (s: GameState, ui: CovUi) => ralliesTab(s, ui);
export const covBonusLine = (s: GameState) => DOCTRINES.filter((d) => E.covenantBonus(s, d.id)).map((d) => `+${E.covenantBonus(s, d.id)}% ${d.effect}`).join(' · ');
