/**
 * Trench Ops: the hub of solo and asynchronous modes inside the Sub-Level Push tab (the Depth Strata, the Abyssal Crucible,
 * the Deep-Core Dive, Sonar Salvage, the Leviathan Trial, and a door to the Sunken Citadel), and each mode's screen.
 * Battles open in ui/expbattle.ts; the rules live in core/ops.
 */
import { freighterArt, type FreighterUi } from './freighter';
import type { SurgeView } from './surgeui';
import type { RigUi } from './rig';
import type { DirectiveUi } from './directive';
import type { VaultUi } from './vault';
import * as Vt from '../core/systems/pressureVault';
import * as Dr from '../core/systems/trenchDirective';
import * as Pb from '../core/systems/benthicProbes';
import * as Fr from '../core/ops/freighterEscort';
import { HERO_BY_ID } from '../data/heroes';
import { MILESTONE_EVERY, chapterName, chapterOf, depthMeters, pressureAtm, stageDef } from '../data/sublevel';
import * as X from '../core/sublevel';
import * as Ar from '../core/ops/crucible';
import * as Dv from '../core/ops/rogueliteDive';
import * as So from '../core/ops/sonarSalvage';
import * as Tr from '../core/ops/leviathanTrial';
import { ops } from '../core/ops/state';
import { battleWindow, citadelOf } from '../core/citadel';
import { fmtNum, fmtTime } from '../core/format';
import { pilotDeck } from './minigames';
import { TUTORIAL } from '../core/progress';
import { DAY, dayIndex, type GameState } from '../core/state';
import { RARITY_COLOR, classIcon, heroPortrait, heroShort } from './art';
import { chips } from './common';
import { CRY, esc, sprite, uiSprite } from './html';
import { squadStrip } from './sublevel';

export type OpsMode = 'hub' | 'road' | 'crucible' | 'dive' | 'sonar' | 'trial' | 'freighter' | 'surge' | 'symbiont' | 'rig' | 'directive' | 'vault';
export interface TrialBoardView { day: number; solo: { rank: number; name: string; tag: string; score: number; you: boolean }[]; covenants: { rank: number; tag: string; total: number; you: boolean }[]; you: { rank: number; score: number } | null }
export interface OpsUi {
  crucibleTab: 'battle' | 'shop' | 'ranks';
  /** Real commanders from the game server (null: not asked yet, or offline). */
  real: Ar.CrucibleOpponent[] | null;
  diveTab: 'run' | 'armory';
  trialTab: 'fight' | 'solo' | 'covenant';
  board: TrialBoardView | null;
  /** The last Sonar pulse, for the ring animation. */
  ping: number | null;
  /** Sunken Freighter Escort (ui/freighter.ts). */
  freighter?: FreighterUi;
  /** Storm defense standings from the server (ui/surgeui.ts). */
  surge?: SurgeView | null;
  /** Pressure Rig selection (ui/rig.ts). */
  rig?: RigUi;
  /** Trench Directive tab and boards (ui/directive.ts). */
  directive?: DirectiveUi;
  /** Observation Vault tab, selected pad and visits (ui/vault.ts). */
  vault?: VaultUi;
}
export const newOpsUi = (): OpsUi => ({ crucibleTab: 'battle', real: null, diveTab: 'run', trialTab: 'fight', board: null, ping: null });

const untilUtcMidnight = (now: number) => fmtTime(((dayIndex(now) + 1) * DAY - now) / 1000);
const head = (title: string, sub: string, back = 'xmode', backV = 'hub') => `<header class="ex-head"><button class="hs2-back" data-act="${back}" data-v="${backV}" aria-label="Back">«</button>
  <div class="grow"><h2>${title}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}</div></header>`;
const tabs = (act: string, cur: string, list: [string, string][]) => `<nav class="xt-row">${list.map(([k, n]) => `<button class="xt${cur === k ? ' on' : ''}" data-act="${act}" data-v="${k}">${n}</button>`).join('')}</nav>`;

// ---------------- Hub ----------------
/** The chapter each Depths mode opens in (the Sub-Level Push and the Freighter Escort, which a daily directive uses, are open from the start). */
export const OPENS = { sonar: 2, crucible: 2, dive: 3, trial: 3, citadel: 4, programs: 4 };

export function hubScreen(s: GameState, back: string): string {
  const e = X.exp(s), next = e.stage + 1, sal = X.salvage(s);
  const left = Ar.attemptsLeft(s), tier = Ar.TIERS[Ar.tierOf(s.crucible.rating)];
  const run = Dv.dive(s), cycleEnd = (Dv.diveCycle(s.now) + 1) * Dv.CYCLE_MS;
  const so = So.sonar(s), tr = Tr.trial(s), boss = Tr.bossOfDay(dayIndex(s.now));
  const w = battleWindow(s), c = citadelOf(s);
  const card = (mode: string, cls: string, art: string, title: string, line: string, badge = '', act = 'xmode') =>
    `<button class="to-card ${cls}" data-act="${act}" data-v="${mode}"><span class="to-art" style="background-image:url('${sprite(art)}')"></span>
      <span class="to-txt"><b>${title}</b><small>${line}</small></span>${badge ? `<em class="to-badge">${badge}</em>` : ''}</button>`;
  // The Depths grow with the player: one new mode or two per chapter, so the first visit is not seven counters at once.
  const ch = s.quests.chapter;
  const locked = (cls: string, art: string, title: string, n: number) =>
    `<button class="to-card ${cls} to-locked" data-act="tip" data-v="${title} opens in Chapter ${n}."><span class="to-art" style="background-image:url('${sprite(art)}')"></span>
      <span class="to-txt"><b>${title}</b><small>Opens in Chapter ${n}</small></span><em class="to-lock" aria-hidden="true">🔒</em></button>`;
  const cit = w.active && c.live ? `Battle under way · ${fmtTime((Math.min(w.endAt, c.live.endAt) - s.now) / 1000)} left` : `${w.phase === 'muster' ? 'Muster' : 'Next battle'} in ${fmtTime((w.startAt - s.now) / 1000)}`;
  // Depths is a descent: one layer per mode, each deeper and under more pressure than the last, opening as you go.
  const layers: { m: number; name: string; hazard: string; open: number; html: () => string; shut: () => string }[] = [
    { m: 200, name: 'Sunlit Shelf', hazard: 'Pirate raiders', open: 1, html: () => freighterCard(s), shut: () => '' },
    { m: 800, name: 'Twilight Reach', hazard: 'Maw swarms', open: 1, html: () => card('road', `k-road${!s.tutorial.done && TUTORIAL[s.tutorial.step]?.target === 'exp-fight' ? ' tut-target' : ''}`, 'boss_maw_cluster', 'Sub-Level Push', `Next ${stageDef(next).label} · ${esc(chapterName(chapterOf(next)))}`, sal.full ? 'Pod full' : sal.minutes >= 60 ? 'Salvage' : ''), shut: () => '' },
    { m: 1500, name: 'Sonar Trench', hazard: 'Crushing silt', open: OPENS.sonar, html: () => card('sonar', 'k-sonar', 'boss_carrion_crab', 'Sonar Salvage', `Depth ${so.depth} · ${so.charges} charge${so.charges === 1 ? '' : 's'} · ${so.claws} Deep-Claw${so.claws === 1 ? '' : 's'}`, so.charges ? `${so.charges}` : ''), shut: () => locked('k-sonar', 'boss_carrion_crab', 'Sonar Salvage', OPENS.sonar) },
    { m: 2400, name: 'Crucible Rift', hazard: 'Rival champions', open: OPENS.crucible, html: () => card('crucible', 'k-crucible', 'guardian_colossus', 'Abyssal Crucible', `${tier.name} · ${fmtNum(s.crucible.rating)} rating · ${left} challenge${left === 1 ? '' : 's'} left`, left ? `${left}` : ''), shut: () => locked('k-crucible', 'guardian_colossus', 'Abyssal Crucible', OPENS.crucible) },
    { m: 3800, name: 'Midnight Core', hazard: 'Collapsing floors', open: OPENS.dive, html: () => card('dive', 'k-dive', 'beast_angler', 'Deep-Core Dive', run ? (run.done ? 'Dive complete · resets in ' : `Floor ${run.floor} of ${Dv.FLOORS} · resets in `) + fmtTime((cycleEnd - s.now) / 1000) : `Three floors, twelve nodes each · resets in ${fmtTime((cycleEnd - s.now) / 1000)}`, run && !run.done ? 'Live' : !run ? 'New' : ''), shut: () => locked('k-dive', 'beast_angler', 'Deep-Core Dive', OPENS.dive) },
    { m: 6000, name: 'Leviathan Deep', hazard: 'Leviathans', open: OPENS.trial, html: () => card('trial', 'k-trial', boss.sprite, 'Leviathan Trial', `${esc(boss.name)} · best ${fmtNum(tr.best)}`, Tr.TRIAL_ATTEMPTS - tr.attempts ? `${Tr.TRIAL_ATTEMPTS - tr.attempts}` : ''), shut: () => locked('k-trial', boss.sprite, 'Leviathan Trial', OPENS.trial) },
    { m: 10900, name: 'Hadal Citadel', hazard: 'Covenant war', open: OPENS.citadel, html: () => card('', 'k-citadel', 'guardian_colossus', 'The Sunken Citadel', cit, w.active && c.live ? 'Live' : '', 'gocitadel'), shut: () => locked('k-citadel', 'guardian_colossus', 'The Sunken Citadel', OPENS.citadel) },
  ];
  const reached = layers.filter((l) => ch >= l.open).length;
  const deepest = depthMeters(Math.max(1, e.stage));
  const nextMs = (Math.floor(e.stage / MILESTONE_EVERY) + 1) * MILESTONE_EVERY;
  const haz = '<svg class="dp-hz" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l10 18H2zM12 10v5M12 18v.5"/></svg>';
  const descent = layers.map((l, i) => {
    const open = ch >= l.open;
    return `<li class="dp-layer${open ? ' open' : ' locked'}${deepest >= l.m ? ' passed' : ''}" style="--dl:${i / (layers.length - 1)}">
      <div class="dp-mark"><b>${fmtNum(l.m)} m</b><small>${fmtNum(pressureAtm(l.m))} ATM</small></div>
      <div class="dp-main"><div class="dp-lh"><b>${l.name}</b><span class="dp-haz">${haz}${l.hazard}</span></div>${open ? l.html() : l.shut()}</div></li>`;
  }).join('');
  const gauge = `<div class="dp-gauge"><div class="dp-g1"><small>DEEPEST DIVE</small><b>${fmtNum(deepest)} m</b><span>${fmtNum(pressureAtm(deepest))} ATM</span></div>
    <div class="dp-g2"><small>LAYERS</small><b>${reached}/${layers.length}</b><span class="dp-bar"><i style="width:${(reached / layers.length) * 100}%"></i></span></div>
    <div class="dp-g3"><small>NEXT MILESTONE</small><b>${stageDef(nextMs).label}</b><span>${fmtNum(depthMeters(nextMs))} m</span></div></div>`;
  return `<section class="ex-screen to-screen dp-screen">
    ${head('Depths', '', 'tab', back)}
    <div class="ex-body dp-body">${gauge}${pilotDeck(s)}<ol class="dp-descent">${descent}</ol>
    <h3 class="to-sect">Command Programs</h3>
    ${ch >= OPENS.programs ? `<div class="to-grid to-programs">${programCards(s)}</div>` : `<p class="meta to-foot">Symbionts, the Trench Directive and the Observation Vault open in Chapter ${OPENS.programs}.</p>`}
    <p class="meta to-foot">Daily counters reset at 00:00 UTC · ${untilUtcMidnight(s.now)}</p></div></section>`;
}

/** The long-term Command Programs (core/systems/): one card each. */
function programCards(s: GameState): string {
  const prog = (mode: string, glyph: string, title: string, line: string, badge = '') =>
    `<button class="to-card to-prog k-${mode}" data-act="xmode" data-v="${mode}"><span class="to-glyph" aria-hidden="true">${glyph}</span>
      <span class="to-txt"><b>${title}</b><small>${line}</small></span>${badge ? `<em class="to-badge">${badge}</em>` : ''}</button>`;
  return [
    prog('symbiont', '<svg viewBox="0 0 24 24"><path d="M3 14c3-5 6 1 9-2s5-6 8-3c1.5 1.5 1 3-1 3"/><circle cx="19" cy="9" r=".8"/><path d="M7 13l1.5-2 1 1.5 1.5-2"/></svg>', 'Symbionts &amp; Probes', symLine(s), Pb.pulseOn(s) ? 'Pulse' : ''),
    prog('directive', '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/><path d="M8 4l2-2 2 2"/></svg>', 'Trench Directive', dirLine(s), dirBadge(s)),
    prog('vault', '<svg viewBox="0 0 24 24"><path d="M3 20h18M5 20V11a7 7 0 0 1 14 0v9"/><path d="M9 20v-4h6v4"/><circle cx="12" cy="10" r="1.6"/></svg>', 'Observation Vault', vaultLine(s)),
  ].join('');
}
function vaultLine(s: GameState): string {
  const v = Vt.vault(s), r = Vt.rating(v);
  return `Habitation Rating ${fmtNum(r)} · ${Vt.RATING_TIERS[Vt.ratingTier(r)].name} · ${Vt.placed(v).length}/${v.sectors * 4} pads`;
}
function dirLine(s: GameState): string {
  const ph = Dr.phaseOf(dayIndex(s.now)), d = Dr.directive(s);
  return `Day ${ph + 1}/5 · ${Dr.PHASES[ph].short} · ${fmtNum(d.today)} pts today`;
}
function dirBadge(s: GameState): string {
  const ph = Dr.phaseOf(dayIndex(s.now)), d = Dr.directive(s);
  const ready = Dr.PODS[ph].filter((n, t) => d.today >= n && !d.pods.includes(t)).length;
  return ready ? `${ready}` : '';
}
function symLine(s: GameState): string {
  const p = Pb.probes(s), n = Object.keys(p.owned).length;
  return p.linked ? `${Pb.SYMBIONTS[p.linked].name.split(' ').slice(-1)[0]} linked to your ${p.link === 'march' ? 'march' : 'squad'} · ${n} bonded` : `${n} bonded · none linked`;
}

/** The hub card: freighters at sea, permits left, and raids waiting for an answer. */
function freighterCard(s: GameState): string {
  const sea = Fr.atSea(s), left = Fr.dispatchesLeft(s), raids = Fr.raidsLeft(s), revenge = Fr.freighter(s).log.filter((e) => e.revenge).length;
  const next = sea.slice().sort((a, b) => a.arriveAt - b.arriveAt)[0];
  const line = next ? `${sea.length} at sea · next in port in ${fmtTime((next.arriveAt - s.now) / 1000)} · ${raids} ambush${raids === 1 ? '' : 'es'} left` : `${left} dispatch${left === 1 ? '' : 'es'} · ${raids} ambush${raids === 1 ? '' : 'es'} left today`;
  const badge = revenge ? 'Revenge' : left ? `${left}` : '';
  return `<button class="to-card k-freighter" data-act="xmode" data-v="freighter"><span class="to-art fe-hubart">${freighterArt(next?.tier ?? Fr.freighter(s).manifest, 'fe-art hub')}</span>
    <span class="to-txt"><b>Sunken Freighter Escort</b><small>${line}</small></span>${badge ? `<em class="to-badge">${badge}</em>` : ''}</button>`;
}

// ---------------- Abyssal Crucible ----------------
/** Your place on the server's Crucible ladder: from the rating, on a ladder of about 2,000 simulated commanders (a live server sends the real one). */
export const crucibleRank = (rating: number) => Math.max(1, Math.round(2000 / (1 + Math.exp((rating - 1150) / 180))));
/** The four rivals on screen: real commanders first, simulated rivals fill the rest. */
export function crucibleList(s: GameState, ou: OpsUi): Ar.CrucibleOpponent[] {
  const real = (ou.real ?? []).slice(0, Ar.RIVALS), bots = Ar.botOpponents(s);
  return [...real, ...bots.slice(0, Ar.RIVALS - real.length)];
}
function opponentRow(o: Ar.CrucibleOpponent, i: number, can: boolean): string {
  const lead = o.front[0] ?? o.units[0]?.id;
  const ava = lead && HERO_BY_ID[lead] ? heroPortrait(lead, 'ar-ava') : '<span class="ar-ava"></span>';
  const front = o.front.map((id) => (HERO_BY_ID[id] ? `<span class="ar-front" style="--rc:${RARITY_COLOR[HERO_BY_ID[id].rarity]}">${heroPortrait(id, 'ar-fimg')}${classIcon(HERO_BY_ID[id].specialty)}</span>` : '')).join('');
  return `<div class="ar-opp${o.real ? ' real' : ''}">${ava}
    <span class="grow"><b>${o.real ? '' : '<i class="npc-tag">NPC</i>'}${o.tag ? `<i class="ar-tag">[${esc(o.tag)}]</i> ` : ''}${esc(o.name)}</b><small>${fmtNum(o.rating)} rating · ${esc(Ar.TIERS[Ar.tierOf(o.rating)].name)} · power ${fmtNum(o.power)}</small><span class="ar-fronts">${front}</span></span>
    <button class="btn glow sm" data-act="ocruciblefight" data-v="${i}" ${can ? '' : 'disabled'}>FIGHT</button></div>`;
}
function crucibleBattleTab(s: GameState, ou: OpsUi): string {
  const o = ops(s).crucible, left = Ar.attemptsLeft(s), wait = Math.max(0, o.refreshAt - s.now);
  const passN = o.passes.day === dayIndex(s.now) ? o.passes.n : 0, passCost = Ar.PASS_CRYSTALS[passN];
  const list = crucibleList(s, ou);
  return `<section class="ex-card ar-squads">
      <div class="row"><h3>Attack squad</h3><span class="ar-btns"><button class="btn sm ghost xc-qd" data-act="ocruciblequick">QUICK DEPLOY</button><button class="btn sm ghost" data-act="osquad" data-v="attack">Edit</button></span></div>${squadStrip(s, Ar.attackSquad(s), 'osquad" data-v="attack')}
      <div class="row"><h3>Defense squad</h3><button class="btn sm ghost" data-act="osquad" data-v="defense">Edit</button></div>${squadStrip(s, Ar.defenseSquad(s), 'osquad" data-v="defense')}
      <p class="meta">Other commanders fight your defense squad while you are away. An empty attack squad uses your Strike Squad.</p></section>
    <section class="ex-card ar-list">
      <div class="row"><h3>Rivals</h3><button class="btn sm" data-act="ocruciblerefresh" ${wait ? 'disabled' : ''}>${wait ? `${Math.ceil(wait / 1000)}s` : '⟳ REFRESH'}</button></div>
      ${list.map((x, i) => opponentRow(x, i, left > 0)).join('')}
      <div class="row ar-left"><span>Battles left today <b>${left}</b> <small class="meta">(${Ar.CRUCIBLE_DAILY} free · reset in ${untilUtcMidnight(s.now)})</small></span>
        ${passCost !== undefined ? `<button class="btn sm ghost" data-act="ocruciblepass">+1 Battle · ${CRY}${passCost}</button>` : '<small class="meta">No more passes today</small>'}</div></section>`;
}
function crucibleShopTab(s: GameState): string {
  const o = ops(s).crucible, week = Math.floor((s.now + 3 * DAY) / (7 * DAY)), bought = o.shop.week === week ? o.shop.bought : {};
  return `<section class="ex-card"><div class="row"><h3>Crucible Shop</h3><span class="meta"><b>${fmtNum(o.tokens)}</b> Crucible Tokens</span></div>
    <p class="meta">Stock refills every Monday at 00:00 UTC.</p>
    ${Ar.CRUCIBLE_SHOP.map((it) => { const n = bought[it.id] ?? 0, out = n >= it.limit; return `<div class="ar-shop"><span class="grow"><b>${esc(it.name)}</b><small>${n}/${it.limit} this week</small></span><button class="btn sm" data-act="ocrucibleshop" data-v="${it.id}" ${out || o.tokens < it.cost ? 'disabled' : ''}>${out ? 'Sold out' : `${fmtNum(it.cost)} tokens`}</button></div>`; }).join('')}</section>`;
}
function crucibleRanksTab(s: GameState): string {
  const cur = Ar.tierOf(s.crucible.rating);
  return `<section class="ex-card"><div class="row"><h3>Rank tiers</h3></div>
    <p class="meta">Daily rank payout: Crucible Tokens and Crystals for the tier you hold at 00:00 UTC. Weekly season chest: your best tier of the week, every Monday.</p>
    ${Ar.TIERS.map((t, i) => `<div class="ar-tier${i === cur ? ' on' : ''}"><span class="ar-tn">${i + 1}</span><span class="grow"><b>${esc(t.name)}</b><small>${t.from ? `${fmtNum(t.from)}+ rating` : 'Starting tier'} · ${t.tokens} tokens a win · daily ${Ar.DAILY_TOKENS(i)} tokens</small>${chips([...t.daily, ...t.week])}</span></div>`).join('')}</section>`;
}
export function crucibleScreen(s: GameState, ou: OpsUi): string {
  const t = Ar.tierOf(s.crucible.rating), tier = Ar.TIERS[t], nextT = Ar.TIERS[t + 1];
  const pct = nextT ? Math.max(0, Math.min(100, ((s.crucible.rating - tier.from) / (nextT.from - tier.from)) * 100)) : 100;
  const body = ou.crucibleTab === 'shop' ? crucibleShopTab(s) : ou.crucibleTab === 'ranks' ? crucibleRanksTab(s) : crucibleBattleTab(s, ou);
  return `<section class="ex-screen to-screen">${head('Abyssal Crucible', `${esc(tier.name)} · ${fmtNum(s.crucible.rating)} rating · ${fmtNum(ops(s).crucible.tokens)} Crucible Tokens`)}
    <div class="ar-rank"><b>${esc(tier.name)}</b><span class="ar-bar"><i style="width:${pct.toFixed(0)}%"></i></span><small>${nextT ? `${fmtNum(nextT.from - s.crucible.rating)} to ${esc(nextT.name)}` : 'The highest tier'}</small></div>
    <div class="ar-live"><span class="ar-pos"><small>RANK</small><b>#${fmtNum(crucibleRank(s.crucible.rating))}</b></span><span class="ar-rew"><small>TODAY · ${untilUtcMidnight(s.now)}</small>${chips(tier.daily)}<i class="ar-tok">+${Ar.DAILY_TOKENS(t)} tokens</i></span><span class="ar-rew"><small>WEEK</small>${chips(tier.week)}</span></div>
    ${tabs('ocrucibletab', ou.crucibleTab, [['battle', 'Battle'], ['shop', 'Crucible Shop'], ['ranks', 'Leaderboard']])}
    <div class="ex-body">${body}</div></section>`;
}

// ---------------- Deep-Core Dive ----------------
const RELIC_COLOR: Record<Dv.RelicRarity, string> = { blue: '#38bdf8', purple: '#a78bfa', gold: '#d8b76a' };
const nodeImg = (k: string) => `<img src="${uiSprite(k)}" alt="" draggable="false">`;
const NODE_ICON: Record<Dv.NodeKind, string> = { skirmish: nodeImg('act_assault'), elite: nodeImg('node_elite'), vent: nodeImg('node_vent'), blackbox: nodeImg('node_blackbox'), boss: nodeImg('node_boss') };
const NODE_NAME: Record<Dv.NodeKind, string> = { skirmish: 'Skirmish', elite: 'Elite', vent: 'Thermal Vent', blackbox: 'Sunken Blackbox', boss: 'Floor Guardian' };
const relicChip = (id: string) => { const r = Dv.RELIC_BY_ID[id]; return r ? `<span class="dv-relic" style="--rc:${RELIC_COLOR[r.rarity]}" title="${esc(r.text)}"><b>${esc(r.name)}</b></span>` : ''; };
function diveMap(run: NonNullable<ReturnType<typeof Dv.dive>>): string {
  const nodes = Dv.nodesOf(run), open = new Set(Dv.openNodes(run).map((n) => n.id)), cur = Dv.currentNode(run);
  const blocked = !!(run.draft || run.event || run.done);
  const rows = Dv.LAYERS.map((_, layer) => `<div class="dv-row">${nodes.filter((n) => n.layer === layer).map((n) => {
    const st = run.path.includes(n.id) ? (cur?.id === n.id ? 'cur' : 'done') : open.has(n.id) && !blocked ? 'open' : 'lock';
    const nxt = cur && cur.next.includes(n.id) ? ' next' : '';
    return `<button class="dv-node k-${n.kind} ${st}${nxt}" ${st === 'open' ? `data-act="odivego" data-v="${n.id}"` : 'disabled'} title="${NODE_NAME[n.kind]}"><span>${NODE_ICON[n.kind]}</span><small>${NODE_NAME[n.kind]}</small></button>`;
  }).join('')}</div>`).join('');
  return `<div class="dv-map">${rows}</div>`;
}
function diveHeroes(run: NonNullable<ReturnType<typeof Dv.dive>>): string {
  return `<div class="dv-heroes">${run.squad.map((id) => {
    if (!id) return '<span class="dv-h empty"></span>';
    const h = run.heroes[id] ?? { hp: 1, energy: 0 }, dead = h.hp <= 0;
    return `<span class="dv-h${dead ? ' dead' : ''}" style="--rc:${RARITY_COLOR[HERO_BY_ID[id].rarity]}">${heroPortrait(id, 'dv-img')}<small>${esc(heroShort(id))}</small>
      <i class="dv-hp"><u style="width:${Math.round(h.hp * 100)}%"></u></i><i class="dv-en"><u style="width:${Math.round(h.energy)}%"></u></i>${dead ? '<em>Fallen</em>' : ''}</span>`;
  }).join('')}</div>`;
}
function diveChoice(run: NonNullable<ReturnType<typeof Dv.dive>>): string {
  if (run.done) return `<section class="ex-card dv-choice"><h3>The core is breached</h3><p class="meta">All ${Dv.FLOORS} floors cleared. A new dive opens when the trench resets.</p></section>`;
  if (run.draft) return `<section class="ex-card dv-choice"><h3>Choose a relic</h3><p class="meta">Relics stack for the rest of this dive.</p><div class="dv-draft">${run.draft.map((id) => {
    const r = Dv.RELIC_BY_ID[id];
    return `<button class="dv-card" style="--rc:${RELIC_COLOR[r.rarity]}" data-act="odiverelic" data-v="${id}"><em>${r.rarity}</em><b>${esc(r.name)}</b><small>${esc(r.text)}</small></button>`;
  }).join('')}</div></section>`;
  if (run.event) return `<section class="ex-card dv-choice"><h3>Sunken Blackbox</h3><p class="meta">A flight recorder wedged in the silt, still humming. Its vault could hold anything.</p>
    <div class="xc-acts"><button class="btn glow" data-act="odivebox" data-v="vault">Crack the vault<small>60%: a gold relic · else −15% hull to the squad</small></button><button class="btn" data-act="odivebox" data-v="strip">Strip the hull<small>+8 Abyssal Pearls, no risk</small></button></div></section>`;
  const cur = Dv.currentNode(run);
  if (cur?.kind === 'vent' && run.vented !== cur.id) {
    const fallen = Object.entries(run.heroes).filter(([, h]) => h.hp <= 0).map(([id]) => id);
    return `<section class="ex-card dv-choice"><h3>Thermal Vent</h3><p class="meta">Warm water pours from the crust. Rest here once.</p>
      <div class="xc-acts"><button class="btn glow" data-act="odivevent" data-v="heal">Mend<small>+50% hull and +50 energy to every living hero</small></button>
      ${fallen.map((id) => `<button class="btn" data-act="odivevent" data-v="revive" data-hero="${id}">Revive ${esc(heroShort(id))}<small>Back at 40% hull</small></button>`).join('')}</div></section>`;
  }
  return '';
}
export function diveScreen(s: GameState, ou: OpsUi): string {
  const d = ops(s).dive, run = Dv.dive(s), end = (Dv.diveCycle(s.now) + 1) * Dv.CYCLE_MS;
  const sub = `${fmtNum(d.pearls)} Abyssal Pearls · resets in ${fmtTime((end - s.now) / 1000)}`;
  let body: string;
  if (ou.diveTab === 'armory') {
    const bought = d.shop.cycle === Dv.diveCycle(s.now) ? d.shop.bought : {};
    body = `<section class="ex-card"><div class="row"><h3>Dive Armory</h3><span class="meta"><b>${fmtNum(d.pearls)}</b> Abyssal Pearls</span></div><p class="meta">Stock refills with every new dive.</p>
      ${Dv.DIVE_SHOP.map((it) => { const n = bought[it.id] ?? 0, out = n >= it.limit; return `<div class="ar-shop"><span class="grow"><b>${esc(it.name)}</b><small>${n}/${it.limit} this dive</small></span><button class="btn sm" data-act="odiveshop" data-v="${it.id}" ${out || d.pearls < it.cost ? 'disabled' : ''}>${out ? 'Sold out' : `${it.cost} Abyssal Pearls`}</button></div>`; }).join('')}</section>`;
  } else if (!run) {
    body = `<section class="ex-card dv-intro"><h3>Descend to the Deep Core</h3>
      <p class="meta">Three floors of twelve branching nodes. Hull and energy carry from fight to fight, fallen heroes stay down until a Thermal Vent, and every win drafts one of three stacking relics. Floor Guardians pay Crystals and manuals; every fight pays Abyssal Pearls for the Armory.</p>
      <p class="meta">Best: ${d.best ? `floor ${d.best}` : 'no floor cleared yet'}.</p>
      <div class="xc-acts"><button class="btn ghost" data-act="xsquad">Squad</button><button class="btn glow" data-act="odivestart" ${X.squadUnits(s).length ? '' : 'disabled'}>Begin the dive</button></div></section>`;
  } else {
    body = `${diveChoice(run)}
      <section class="ex-card"><div class="row"><h3>Floor ${run.floor} of ${Dv.FLOORS}</h3><button class="btn sm ghost" data-act="osquad" data-v="dive" ${run.done ? 'disabled' : ''}>Swap heroes</button></div>
      ${diveHeroes(run)}${diveMap(run)}</section>
      <section class="ex-card"><div class="row"><h3>Relics</h3><span class="meta">${run.relics.length}</span></div><div class="dv-relics">${run.relics.map(relicChip).join('') || '<small class="meta">None yet: win a fight to draft one.</small>'}</div>
      <div class="xc-acts"><button class="btn sm ghost danger" data-act="odiveabandon">Abandon dive</button></div></section>`;
  }
  return `<section class="ex-screen to-screen">${head('Deep-Core Dive', sub)}${tabs('odivetab', ou.diveTab, [['run', 'The Dive'], ['armory', 'Dive Armory']])}<div class="ex-body">${body}</div></section>`;
}

// ---------------- Sonar Salvage ----------------
export function sonarScreen(s: GameState, ou: OpsUi): string {
  const o = So.sonar(s), cells = So.cellsOf(s);
  const grid = cells.map((c, i) => {
    if (!o.revealed.includes(i)) return `<button class="sn-cell fog" data-act="osonar" data-v="${i}" ${o.charges ? '' : 'disabled'} aria-label="Pulse cell ${i + 1}"></button>`;
    const ring = So.ringOf(cells, i), ping = ou.ping === i ? ' ping' : '';
    const inner = c === 'mine' ? '<b class="sn-mine">✸</b>' : c === 'beacon' ? '<b class="sn-beacon">◎</b>'
      : c === 'cache' ? (o.taken.includes(i) ? '<b class="sn-taken">✓</b>' : `<button class="sn-claw" data-act="oclaw" data-v="${i}" ${o.claws ? '' : 'disabled'}>Claw</button>`) : '';
    return `<div class="sn-cell r-${ring} k-${c}${ping}">${inner}</div>`;
  }).join('');
  const share = Math.round(So.clearedShare(o) * 100);
  return `<section class="ex-screen to-screen">${head('Sonar Salvage', `Depth ${o.depth} · ${o.charges} Sonar Charge${o.charges === 1 ? '' : 's'} · ${o.claws} Deep-Claw${o.claws === 1 ? '' : 's'} · refills in ${untilUtcMidnight(s.now)}`)}
    <div class="ex-body"><section class="ex-card sn-wrap">
      <div class="sn-grid">${grid}</div>
      <div class="sn-legend"><span class="r-teal">Empty seabed nearby</span><span class="r-purple">Cache or beacon nearby</span><span class="r-red">Mine or vent nearby</span></div>
      <p class="meta">Each pulse clears a cell and rings it by its eight neighbours. A mine costs an extra charge. Lift caches with a Deep-Claw: ${So.CACHE_NAMES.join(', ')}.</p>
      <div class="row"><span>Seabed cleared <b>${share}%</b> · Master Beacon ${o.beacon ? '<b class="ok">found</b>' : 'hidden'}</span>
        <button class="btn sm glow" data-act="odescend" ${So.canDescend(o) ? '' : 'disabled'}>Descend to depth ${o.depth + 1}</button></div>
      ${So.canDescend(o) ? '' : `<small class="meta">Find the Master Beacon or clear ${Math.round(So.CLEAR_TO_DESCEND * 100)}% to descend.</small>`}
    </section></div></section>`;
}

// ---------------- Leviathan Trial ----------------
export function trialScreen(s: GameState, ou: OpsUi): string {
  const o = Tr.trial(s), boss = Tr.bossOfDay(dayIndex(s.now)), left = Tr.TRIAL_ATTEMPTS - o.attempts;
  const next = Tr.THRESHOLDS.find((t) => o.best < t.at);
  const board = ou.board;
  let body: string;
  if (ou.trialTab === 'solo' || ou.trialTab === 'covenant') {
    const rows = !board ? '<p class="meta">Connect to the game server to see today\'s boards.</p>'
      : ou.trialTab === 'solo' ? (board.solo.length ? board.solo.map((r) => `<div class="lb-row${r.you ? ' you' : ''}"><b>#${r.rank}</b><span class="grow">${r.tag ? `[${esc(r.tag)}] ` : ''}${esc(r.name)}</span><em>${fmtNum(r.score)}</em></div>`).join('') : '<p class="meta">Nobody has scored yet today.</p>')
        : (board.covenants.length ? board.covenants.map((r) => `<div class="lb-row${r.you ? ' you' : ''}"><b>#${r.rank}</b><span class="grow">[${esc(r.tag || '???')}]</span><em>${fmtNum(r.total)}</em></div>`).join('') : '<p class="meta">No Covenant has scored yet today.</p>');
    const table = ou.trialTab === 'solo' ? Tr.SOLO_PAYOUT : Tr.COVENANT_PAYOUT;
    body = `<section class="ex-card"><div class="row"><h3>${ou.trialTab === 'solo' ? 'Commanders' : 'Covenants'} · today</h3>${board?.you ? `<span class="meta">You: #${board.you.rank} · ${fmtNum(board.you.score)}</span>` : ''}</div>${rows}</section>
      <section class="ex-card"><h3>Daily payout (by mail after 00:00 UTC)</h3>${table.map((t, i) => `<div class="ar-shop"><span class="grow"><b>${t.upTo === Infinity ? 'Every other score' : i === 0 ? '#1' : `Top ${t.upTo}`}</b></span>${chips(t.grants)}</div>`).join('')}
      ${ou.trialTab === 'covenant' ? '<p class="meta">A Covenant scores the sum of its members\' best runs.</p>' : ''}</section>`;
  } else {
    body = `<section class="ex-card tr-boss k-${boss.id}"><img class="tr-art" src="${sprite(boss.sprite)}" alt="" draggable="false">
        <div class="tr-txt"><small>Today's Leviathan · ${esc(boss.title)}</small><h3>${esc(boss.name)}</h3><p class="meta"><b>Mechanic:</b> ${esc(boss.mechanic)}</p><p class="meta"><b>Counter:</b> ${esc(boss.counter)}</p></div></section>
      <section class="ex-card"><div class="ex-vs"><span><small>Today's best</small><b>${fmtNum(o.best)}</b></span><i>·</i><span><small>Attempts left</small><b>${left} / ${Tr.TRIAL_ATTEMPTS}</b></span></div>
        <p class="meta">The Leviathan cannot die. Deal all the damage you can in 90 seconds.</p>
        <div class="xc-acts"><button class="btn ghost" data-act="xsquad">Squad</button>
          <button class="btn glow" data-act="otrialfight" ${left > 0 && X.squadUnits(s).length ? '' : 'disabled'}>⚔ Fight</button>
          <button class="btn" data-act="oblitz" ${left > 0 && o.manual && o.best > 0 ? '' : 'disabled'} title="Records 95% of today's best">⏭ Quick Blitz ${o.best ? fmtNum(Math.floor(o.best * Tr.BLITZ_SHARE)) : ''}</button></div>
        ${o.manual ? '' : '<small class="meta">Quick Blitz opens after one fought run today.</small>'}</section>
      <section class="ex-card"><div class="row"><h3>Damage chests</h3>${next ? `<span class="meta">Next at ${fmtNum(next.at)}</span>` : '<span class="meta">All open</span>'}</div>
        ${Tr.THRESHOLDS.map((t) => `<div class="ar-shop${o.chests.includes(t.at) ? ' done' : ''}"><span class="grow"><b>${fmtNum(t.at)}</b><small>${o.chests.includes(t.at) ? 'Opened' : 'Locked'}</small></span>${chips(t.grants)}</div>`).join('')}</section>
      ${o.history.length ? `<section class="ex-card"><h3>Recent days</h3>${o.history.slice(0, 5).map((h) => `<div class="lb-row"><span class="grow">${esc(Tr.bossOfDay(h.day).name)}</span><em>${fmtNum(h.best)}</em></div>`).join('')}</section>` : ''}`;
  }
  return `<section class="ex-screen to-screen">${head('Leviathan Trial', `${esc(boss.name)} · rotates in ${untilUtcMidnight(s.now)}`)}
    ${tabs('otrialtab', ou.trialTab, [['fight', 'Fight'], ['solo', 'Solo board'], ['covenant', 'Covenant board']])}<div class="ex-body">${body}</div></section>`;
}
