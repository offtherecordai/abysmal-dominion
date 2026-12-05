/**
 * Expedition: a sector-by-sector descent with a 3-hero vanguard, fast-forward battle playback and the idle salvage chest.
 * Covenant: join or found one, Assist All, Covenant Doctrines, Trench Kraken rallies and the member roster.
 */
import { HEROES, HERO_BY_ID } from '../data/heroes';
import { IDLE_CAP_HOURS, SEA_MONSTERS, expeditionStage } from '../data/content';
import { COVENANTS, DOCTRINES, DOCTRINE_BY_ID, DOCTRINE_MAX, DONATIONS, DONATIONS_PER_DAY, ASSISTS_PER_DAY, FOUND_COST_GEMS, doctrineXpNeed, type DoctrineId } from '../data/covenant';
import { RESOURCES } from '../data/resources';
import { TROOPS, TROOP_CLASSES, squadSize } from '../data/troops';
import * as A from '../core/actions';
import * as C from '../core/covenant';
import * as E from '../core/economy';
import { armyPower } from '../core/combat';
import { fmtNum, fmtTime } from '../core/format';
import { heroPower, isRecruited } from '../core/heroes';
import type { CombatReport } from '../core/reports';
import type { GameState } from '../core/state';
import { CLASS_COLOR, RARITY_COLOR, hasArt, heroPortrait, heroShort, subSvg } from './art';
import { marchComposer, type ComposerUi } from './command';
import { CRY, esc, sprite } from './html';
import { reignStrip } from './citadel';
import { crownIcon } from './icons';
import { chips } from './common';

export const SECTOR_SIZE = 10;
export const sectorOf = (stage: number) => Math.floor((Math.max(1, stage) - 1) / SECTOR_SIZE) + 1;
const SECTOR_NAME = ['Kelp Shelf', 'Vent Fields', 'Brine Abyss', 'Glyph Canyons', 'Drowned Colonnades', 'Ember Rift', 'Hadal Shelf', 'Citadel Deep'];
const depthM = (stage: number) => 180 + stage * 42;

// ---------------- Expedition ----------------
export function expeditionScreen(s: GameState, back: string): string {
  const next = s.expedition.stage + 1, st = expeditionStage(next), sector = sectorOf(next);
  const first = (sector - 1) * SECTOR_SIZE + 1;
  const nodes = Array.from({ length: SECTOR_SIZE }, (_, i) => {
    const n = first + i, d = expeditionStage(n);
    const cls = n <= s.expedition.stage ? 'done' : n === next ? 'current' : 'ahead';
    return `<div class="ex-node ${cls}${d.boss ? ' boss' : ''}" title="Stage ${n}: ${esc(d.name)}"><b>${d.boss ? '☠' : n}</b></div>`;
  }).join('<i class="ex-link"></i>');
  const ep = armyPower(st.enemy, { tier: st.tier, attackPct: 0, defensePct: 0, hpPct: 0 });
  const mine = A.vanguardPower(s);
  const van = A.vanguard(s), bonus = A.expeditionBonus(s);
  const slots = [0, 1, 2].map((i) => {
    const id = van[i];
    return id ? `<button class="ex-slot" style="--rc:${RARITY_COLOR[HERO_BY_ID[id].rarity]}" data-act="vanpicker">${heroPortrait(id, 'ex-img')}<small>${i === 0 ? 'Lead' : 'Support'}</small></button>`
      : '<button class="ex-slot empty" data-act="vanpicker"><span>＋</span><small>Empty</small></button>';
  }).join('');
  const idle = A.idleLoot(s), fullAt = s.expedition.idleSince + IDLE_CAP_HOURS * 3600000;
  const chest = s.expedition.stage
    ? `${chips([{ type: 'resources', bag: idle.bag }])}<div class="ex-extra"><span>📘 ${fmtNum(idle.manuals)} Manuals</span><span>✦ ${fmtNum(idle.essence)} Essence</span></div>`
    : '<p class="meta">Clear stage 1 to start the salvage chest.</p>';
  const ratio = mine / Math.max(1, ep);
  return `<section class="ex-screen">
    <header class="ex-head"><button class="hs2-back" data-act="tab" data-v="${back}" aria-label="Back">«</button>
      <div class="grow"><h2>Trench Expedition</h2><p class="sub">Sector ${sector} · ${esc(SECTOR_NAME[(sector - 1) % SECTOR_NAME.length])} · depth ${fmtNum(depthM(next))} m</p></div>
      <button class="btn sm ghost" data-act="reports" title="Battle reports">Reports</button></header>
    <div class="ex-path">${nodes}</div>
    <div class="ex-body">
      <section class="ex-card ex-stage${st.boss ? ' boss' : ''}">
        <div class="row"><h3>Stage ${next} · ${esc(st.name)}</h3>${st.boss ? '<span class="tag boss">BOSS</span>' : ''}</div>
        <div class="ex-vs"><span><small>Vanguard</small><b style="color:${ratio >= 1 ? 'var(--ok)' : 'var(--danger)'}">${fmtNum(mine)}</b></span><i>vs</i><span><small>Abyss</small><b>${fmtNum(ep)}</b></span></div>
        <div class="ex-odds"><i style="width:${Math.min(100, ratio * 50).toFixed(0)}%"></i></div>
        <div class="meta">First clear</div>${chips(st.firstClear)}
        <button class="btn ex-go" data-act="expfight" ${squadSize(s.troops) ? '' : 'disabled'}>⚔ Battle · fast-forward</button>
        <small class="meta">Simulation: no subs are lost.</small>
      </section>
      <section class="ex-card ex-van"><div class="row"><h3>Vanguard</h3><span class="meta">+${bonus.toFixed(1)}% Expedition power</span></div><div class="ex-slots">${slots}</div>
        <div class="ex-fleet">${TROOP_CLASSES.map((c) => `<span style="--sc:${CLASS_COLOR[c]}">${subSvg(c, 'ex-sub')}<b>${fmtNum(s.troops[c])}</b></span>`).join('')}</div></section>
      <section class="ex-card ex-chest"><div class="row"><h3>Abyssal Salvage Chest</h3><span class="meta">${!s.expedition.stage ? 'Not started' : idle.hours >= IDLE_CAP_HOURS ? 'Full' : `full in <b data-until="${fullAt}">${fmtTime((fullAt - s.now) / 1000)}</b>`}</span></div>
        ${s.expedition.stage ? `<div class="ex-cbar"><i style="width:${((idle.hours / IDLE_CAP_HOURS) * 100).toFixed(1)}%"></i><small>${idle.hours.toFixed(1)}h / ${IDLE_CAP_HOURS}h</small></div>` : ''}
        ${chest}<button class="btn glow ex-collect" data-act="claimidle" ${s.expedition.stage && idle.hours > 0.01 ? '' : 'disabled'}>Collect</button></section>
    </div></section>`;
}

/** Vanguard picker: toggle up to three heroes (lead first). */
export function vanguardModal(s: GameState): string {
  const van = A.vanguard(s), picked = s.expedition.heroes ?? [];
  const list = HEROES.filter((h) => isRecruited(s.heroes[h.id])).sort((a, b) => heroPower(s.heroes[b.id]!) - heroPower(s.heroes[a.id]!));
  return `<div class="vp"><h2>Expedition Vanguard</h2><p class="sub">Pick up to three heroes. Expedition skills and Expedition Power gear apply in full for the lead, half for supports.${picked.length ? '' : ' Your three strongest sail until you choose.'}</p>
    <div class="vp-grid">${list.map((h) => { const i = van.indexOf(h.id); return `<button class="mc-hero big${i >= 0 ? ' on' : ''}" style="--rc:${RARITY_COLOR[h.rarity]}" data-act="vanpick" data-v="${h.id}">${heroPortrait(h.id, 'mc-img')}${i >= 0 ? `<i class="mc-ord">${i === 0 ? 'Lead' : i + 1}</i>` : ''}<small>${esc(heroShort(h.id))}</small></button>`; }).join('')}</div>
    <button class="btn big mt" data-act="closemodal">Done</button></div>`;
}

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
export type CovTab = 'assist' | 'doctrines' | 'rallies' | 'members' | 'rankings' | 'arena';
export interface CovUi extends ComposerUi { covTab: CovTab; covDoctrine: DoctrineId; rallyJoin: string | null; forms: { covName: string; covTag: string } }
/** A doctrine's icon inside the card's medallion: the painted icon once delivered, else the line icon. */
const docIcon = (d: { id: string; icon: string }) => {
  const art = `doctrines/${d.id}.png`;
  return hasArt(art)
    ? `<span class="cv-dico art"><img src="${sprite(art)}" alt="" draggable="false"></span>`
    : `<span class="cv-dico"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d.icon}"/></svg></span>`;
};

function joinScreen(s: GameState, ui: CovUi): string {
  const cards = COVENANTS.map((c) => `<div class="cv-pick" style="--cc:${c.color}"><div class="cv-badge">${esc(c.tag)}</div><div class="grow"><b>${esc(c.name)}</b><small>${esc(c.motto)}</small><span class="meta">${c.members} members · ${c.powerMult >= 1.2 ? 'Elite' : c.powerMult >= 1 ? 'Active' : 'Casual'}</span></div>
      <button class="btn sm" data-act="covjoin" data-v="${c.id}">Join</button></div>`).join('');
  return `<div class="cv-join"><p class="sub">Covenant members assist each other's timers, level shared Doctrines together and rally on Trench Krakens.</p>
    <div class="cv-list">${cards}</div>
    <div class="cv-found"><h3>Found your own · ${CRY}${FOUND_COST_GEMS}</h3>
      <div class="row-flex"><input class="txt grow" data-input="f-covname" maxlength="24" placeholder="Covenant name" value="${esc(ui.forms.covName)}"><input class="txt cv-tag" data-input="f-covtag" maxlength="4" placeholder="TAG" value="${esc(ui.forms.covTag)}">
      <button class="btn" data-act="covfound" ${s.gems >= FOUND_COST_GEMS ? '' : 'disabled'}>Found</button></div></div></div>`;
}

function assistTab(s: GameState): string {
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
    const st = s.covenant.doctrines[d.id] ?? { level: 0, xp: 0 }, need = doctrineXpNeed(st.level), max = st.level >= DOCTRINE_MAX;
    return `<button class="cv-doc${d.id === sel.id ? ' on' : ''}${d.id === focus ? ' focus' : ''}" data-act="covdoc" data-v="${d.id}">
      ${docIcon(d)}<b>${esc(d.name)}</b><small>+${(st.level * d.pctPerLevel).toFixed(1).replace(/\.0$/, '')}% ${esc(d.effect)}</small>
      <span class="cv-dlv">Lv ${st.level}/${DOCTRINE_MAX}</span><span class="cv-dbar"><i style="width:${max ? 100 : ((st.xp / need) * 100).toFixed(0)}%"></i></span>${d.id === focus ? '<em class="cv-focus">×2 today</em>' : ''}</button>`;
  }).join('');
  const st = s.covenant.doctrines[sel.id] ?? { level: 0, xp: 0 }, max = st.level >= DOCTRINE_MAX;
  const left = C.donationsLeft(s), mult = sel.id === focus ? 2 : 1;
  const packs = DONATIONS.map((p) => `<button class="btn cv-don" data-act="donate" data-v="${sel.id}" data-p="${p.id}" ${!max && left > 0 && s.resources[p.res] >= p.amount ? '' : 'disabled'}><span>${fmtNum(p.amount)} ${esc(RESOURCES[p.res].short)}</span><small>+${p.xp * mult} XP · +${p.honor * mult} Honor</small></button>`).join('');
  return `<div class="cv-docs"><div class="cv-dgrid">${cards}</div>
    <div class="cv-donate"><div class="row"><b>${esc(sel.name)}</b><span class="meta">${max ? 'Maxed' : `${fmtNum(st.xp)}/${fmtNum(doctrineXpNeed(st.level))} XP`} · ${left}/${DONATIONS_PER_DAY} donations left</span></div><div class="cv-packs">${packs}</div></div></div>`;
}

function ralliesTab(s: GameState, ui: CovUi): string {
  const power = A.totalPower(s);
  const mine = s.marches.filter((m) => m.rally && m.returnAt > s.now);
  const mineHtml = mine.map((m) => {
    const r = m.rally!, arrived = C.rallyArrived(m, s.now), gathering = s.now < r.launchAt;
    const roster = [{ name: r.you ? `${s.commander} (you)` : r.leader, power: A.fleetPower(s, m.squad, m.heroIds ?? []), at: r.startAt }, ...r.joiners];
    return `<div class="cv-rally mine"><div class="row"><b>🐙 ${esc(m.targetName ?? 'Trench Kraken')}</b><span class="cv-rt">${gathering ? `Launch in <b data-until="${r.launchAt}">${fmtTime((r.launchAt - s.now) / 1000)}</b>` : s.now < m.arriveAt ? `Arrives <b data-until="${m.arriveAt}">${fmtTime((m.arriveAt - s.now) / 1000)}</b>` : `Home <b data-until="${m.returnAt}">${fmtTime((m.returnAt - s.now) / 1000)}</b>`}</span></div>
      <div class="fl-bar"><div data-bar="${r.startAt},${r.launchAt}" style="width:0%"></div></div>
      <div class="cv-joiners">${roster.map((j, i) => { const here = i === 0 || j.at <= s.now; return `<span class="${here ? 'in' : ''}">${here ? '●' : '○'} ${esc(j.name.split(' ')[0])}<small>${fmtNum(j.power)}</small></span>`; }).join('')}</div>
      <div class="row"><span class="meta">${r.you ? 'You lead' : `Led by ${esc(r.leader)}`} · ${arrived.length + 1}/${r.joiners.length + 1} at the rally point</span>${r.you && gathering ? `<button class="btn sm ghost" data-act="rallycancel" data-v="${m.id}">Cancel</button>` : ''}</div></div>`;
  }).join('');
  const open = C.openRallies(s, power);
  const openHtml = open.map((r) => {
    const b = SEA_MONSTERS.find((x) => x.id === r.bossId)!;
    const sel = ui.rallyJoin === r.id;
    return `<div class="cv-rally${sel ? ' sel' : ''}"><div class="row"><b>${esc(r.leader)} → ${esc(b.name)} <small>Lv ${b.level}</small></b><span class="cv-rt">Launch <b data-until="${r.launchAt}">${fmtTime((r.launchAt - s.now) / 1000)}</b></span></div>
      <div class="fl-bar"><div data-bar="${r.startAt},${r.launchAt}" style="width:0%"></div></div>
      <div class="row"><span class="meta">${r.joiners.filter((j) => j.at <= s.now).length + 1}/${r.joiners.length + 1} joined · needs 1+ Rally Vessel</span>${r.joined ? '<span class="tag">Joined</span>' : `<button class="btn sm" data-act="rallypick" data-v="${sel ? '' : r.id}">${sel ? 'Close' : 'Join'}</button>`}</div>
      ${sel && !r.joined ? marchComposer(s, ui, { act: 'rallyjoin', target: r.id, travel: 60 + b.level * 5, label: 'Join Rally', rally: true }) : ''}</div>`;
  }).join('');
  return `<div class="cv-rallies">${mineHtml ? `<h3>Your rallies</h3>${mineHtml}` : ''}
    <h3>Open rallies</h3>${openHtml || '<p class="meta">No rallies gathering. A member starts one about every 10 minutes.</p>'}
    <button class="btn ghost mt" data-act="startrally">📯 Start a Kraken rally</button>
    <p class="meta">Rallies gather for 5 minutes, then launch together. Every contingent needs at least one ${esc(TROOPS.rally.name)}.</p></div>`;
}

function membersTab(s: GameState): string {
  const you = A.totalPower(s);
  const list = [{ id: 'you', name: `${s.commander} (you)`, role: s.covenant.founded ? 'R5' : 'R2', power: you, online: true }, ...C.covMembers(s, you)].sort((a, b) => (a.role === b.role ? b.power - a.power : a.role < b.role ? 1 : -1));
  return `<div class="cv-members">${list.map((m) => `<div class="cv-mem${m.id === 'you' ? ' you' : ''}"><span class="cv-role r-${m.role}">${m.role}</span><span class="grow"><b>${esc(m.name)}</b>${m.role === 'R5' && s.citadel?.reign?.covenant === 'player' ? `<em class="cv-lord">${crownIcon}Lord Abyss</em>` : ''}</span><span class="cv-pow">${fmtNum(m.power)}</span><i class="cv-on${m.online ? ' on' : ''}" title="${m.online ? 'Online' : 'Offline'}"></i></div>`).join('')}</div>`;
}

export function covenantScreen(s: GameState, ui: CovUi, rankings: string, arena: string): string {
  if (!C.inCovenant(s)) return `<section class="cv-screen"><header class="cv-head"><button class="hs2-back" data-act="tab" data-v="base" aria-label="Back">«</button><div class="grow"><h2>Covenant</h2><p class="sub">You sail alone</p></div></header><div class="cv-body" data-keep="pane">${joinScreen(s, ui)}<h3 class="sect">Rankings</h3>${rankings}<h3 class="sect">Arena</h3>${arena}</div></section>`;
  const c = s.covenant;
  const tabs: [CovTab, string][] = [['assist', 'Assist'], ['doctrines', 'Doctrines'], ['rallies', 'Rallies'], ['members', 'Members'], ['rankings', 'Rankings'], ['arena', 'Arena']];
  const openReq = C.allyRequests(s, A.totalPower(s)).filter((r) => !r.helpedByYou && r.helps < r.maxHelps).length && C.assistsLeft(s) > 0;
  const rallyCount = C.openRallies(s, A.totalPower(s)).filter((r) => !r.joined).length;
  const badge = (t: CovTab) => (t === 'assist' && openReq ? '<i class="pip"></i>' : t === 'rallies' && rallyCount ? '<i class="pip"></i>' : '');
  const body = ui.covTab === 'assist' ? assistTab(s) : ui.covTab === 'doctrines' ? doctrineTab(s, ui) : ui.covTab === 'rallies' ? ralliesTab(s, ui) : ui.covTab === 'members' ? membersTab(s) : ui.covTab === 'arena' ? arena : rankings;
  const members = (C.covMembers(s, 1).length || 0) + 1;
  return `<section class="cv-screen">
    <header class="cv-head" style="--cc:${c.color}"><button class="hs2-back" data-act="tab" data-v="base" aria-label="Back">«</button><div class="cv-badge">${esc(c.tag)}</div>
      <div class="grow"><h2>${esc(c.name)}</h2><p class="sub" title="${C.donationsLeft(s)} donations and ${C.assistsLeft(s)} assists left today">${members} members · Honor ${fmtNum(c.honor)}</p></div>
      <button class="btn sm ghost" data-act="covleave">Leave</button></header>
    ${reignStrip(s)}<nav class="cv-tabs">${tabs.map(([t, l]) => `<button class="${ui.covTab === t ? 'on' : ''}" data-act="covtab" data-v="${t}">${l}${badge(t)}</button>`).join('')}</nav>
    <div class="cv-body" data-keep="pane">${body}</div></section>`;
}
export const covBonusLine = (s: GameState) => DOCTRINES.filter((d) => E.covenantBonus(s, d.id)).map((d) => `+${E.covenantBonus(s, d.id)}% ${d.effect}`).join(' · ');
