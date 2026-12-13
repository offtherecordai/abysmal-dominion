/**
 * Sub-Level Push screens: the depth strata (a winding trench of numbered nodes), the stage card, the 5-hero squad,
 * the Idle Salvage Pod, Depth Milestones, Sortie Skills and the Blueprint forge. The live battle is ui/expbattle.ts.
 */
import { symbiontScreen } from './symbionts';
import { newRigUi, rigScreen } from './rig';
import { directiveScreen, newDirectiveUi } from './directive';
import { newVaultUi, vaultScreen } from './vault';
import { biomeSvg } from './biomes';
import { freighterScreen, newFreighterUi } from './freighter';
import {
  BEATS, COUNTER_PCT, EXP_SKILL_COST, EXP_SKILL_MAX, FORGE_BLUEPRINTS, NODES_PER_CHAPTER, PASSIVE_TEXT, SALVAGE_CAP_HOURS, ULT_TEXT,
  chapterName, chapterOf, depthMeters, depthText, pressureAtm, stratumLabel, expSkillOf, forgeLevel, milestonesThrough, nodeOf, passivePct, salvagePerMinute, stageDef, ultPct, type StageDef,
  stratumOf,
} from '../data/sublevel';
import { GEAR_DEFS, GEAR_SLOTS, HEROES, HERO_BY_ID } from '../data/heroes';
import { RESOURCES, RESOURCE_IDS } from '../data/resources';
import { TROOPS, type TroopClass } from '../data/troops';
import * as X from '../core/sublevel';
import * as Dv from '../core/ops/rogueliteDive';
import { fmtNum, fmtTime } from '../core/format';
import { heroPower, isRecruited } from '../core/heroes';
import type { GameState } from '../core/state';
import type { Grant } from '../monetization/catalog';
import { CLASS_COLOR, RARITY_COLOR, classIcon, heroPortrait, heroShort } from './art';
import { chips, tutClass } from './common';
import { infoBtn, rIcons, rewardIcons } from './compact';
import { BPR, CRY, SRM, esc, resIcon, sprite, uiSprite } from './html';
import type { UiState } from './types';
import { OPENS, crucibleScreen, diveScreen, hubScreen, newOpsUi, sonarScreen, trialScreen, type OpsMode, type OpsUi } from './trenchops';
import * as Ar from '../core/ops/crucible';

export type ExpPanel = 'road' | 'miles' | 'skills';
export interface ExpUi { panel: ExpPanel; chapter: number | null; sel: number | null; mode: OpsMode; ops: OpsUi }
// The Depths tab opens on the battle stage map (Sub-Level Push); the other modes are one tap away under MODES.
export const newExpUi = (): ExpUi => ({ panel: 'road', chapter: null, sel: null, mode: 'road', ops: newOpsUi() });

const CLASS_NAME = (c: TroopClass) => TROOPS[c].name;
const fmtRate = (v: number) => (v >= 10 ? fmtNum(Math.round(v)) : v >= 1 ? v.toFixed(1) : v.toFixed(2));

/** Serpentine layout: 4 rows of 5 nodes in a 100 × 100 box, the trench winding down. */
function nodeXY(node: number): [number, number] {
  const i = node - 1, row = Math.floor(i / 5), col = i % 5;
  const x = 12 + (row % 2 === 0 ? col : 4 - col) * 19;
  const y = 11 + row * 26 + (col % 2 ? 4 : -2);
  return [x, y];
}

function roadSvg(s: GameState, chapter: number, sel: number): string {
  const e = X.exp(s), next = e.stage + 1, first = (chapter - 1) * NODES_PER_CHAPTER + 1;
  const pts = Array.from({ length: NODES_PER_CHAPTER }, (_, i) => nodeXY(i + 1));
  const path = pts.map(([x, y], i) => {
    if (!i) return `M${x} ${y}`;
    const [px, py] = pts[i - 1];
    return py === y || Math.abs(py - y) < 10 ? `L${x} ${y}` : `C${px + (px > 50 ? 10 : -10)} ${py} ${x + (x > 50 ? 10 : -10)} ${y} ${x} ${y}`;
  }).join(' ');
  const doneUpto = Math.max(0, Math.min(NODES_PER_CHAPTER, e.stage - first + 1));
  const donePath = doneUpto > 0 ? pts.slice(0, doneUpto + (doneUpto < NODES_PER_CHAPTER ? 1 : 0)).map(([x, y], i, arr) => {
    if (!i) return `M${x} ${y}`;
    const [px, py] = arr[i - 1];
    return Math.abs(py - y) < 10 ? `L${x} ${y}` : `C${px + (px > 50 ? 10 : -10)} ${py} ${x + (x > 50 ? 10 : -10)} ${y} ${x} ${y}`;
  }).join(' ') : '';
  const nodes = pts.map(([x, y], i) => {
    const g = first + i, st = stageDef(g);
    const state = g <= e.stage ? 'done' : g === next ? 'cur' : 'lock';
    const click = state !== 'lock' ? ` data-act="xsel" data-v="${g}" role="button" tabindex="0"` : '';
    return `<g class="xr-node ${state} k-${st.kind}${g === sel ? ' sel' : ''}"${click} aria-label="Stage ${st.label}">${beacon(x, y, st.kind, state, nodeOf(g))}</g>`;
  }).join('');
  return `<div class="xr-stage"><svg class="xr-bg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${biomeSvg(stratumOf(chapter) - 1, chapter)}</svg>
    <svg class="xr-svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-label="Stage road, chapter ${chapter}">
    <defs><radialGradient id="xra"><stop offset="0" stop-color="#a855f7" stop-opacity=".7"/><stop offset="1" stop-color="#a855f7" stop-opacity="0"/></radialGradient>
      <radialGradient id="xrc"><stop offset="0" stop-color="#5eead4" stop-opacity=".8"/><stop offset="1" stop-color="#5eead4" stop-opacity="0"/></radialGradient></defs>
    <path class="xr-trench" d="${path}"/><path class="xr-path" d="${path}"/>${donePath ? `<path class="xr-done" d="${donePath}"/><path class="xr-flow" d="${donePath}"/>` : ''}${nodes}</svg></div>`;
}

/**
 * A stage as a sonar relay beacon set into the canyon floor: an iso base plate, a mast and a light. Cleared beacons
 * glow a steady teal; the current one pulses with a bioluminescent ring under a floating target reticle; every 5th
 * (Pressure Bulkhead) and 10th (Leviathan Gate) node carries a sculpted sea-monster crest in a violet aura.
 */
function beacon(x: number, y: number, kind: StageDef['kind'], state: 'done' | 'cur' | 'lock', n: number): string {
  const big = kind !== 'normal', k = kind === 'boss' ? 1.45 : kind === 'guard' ? 1.2 : 1;
  const plate = `<ellipse class="rb-plate" cx="${x}" cy="${y + 1.6 * k}" rx="${4.2 * k}" ry="${1.7 * k}"/><ellipse class="rb-rim" cx="${x}" cy="${y + 1.2 * k}" rx="${3.4 * k}" ry="${1.25 * k}"/>`;
  const glow = state === 'lock' ? '' : `<circle class="rb-glow" cx="${x}" cy="${y - 1}" r="${(big ? 7 : 5) * k}" fill="url(#${big ? 'xra' : 'xrc'})"/>`;
  const body = big
    ? `<path class="rb-crest" d="M${x} ${y - 5.6 * k} l${2.6 * k} ${1.6 * k} l${0.9 * k} ${3.1 * k} l${-1.3 * k} ${2.6 * k} h${-4.4 * k} l${-1.3 * k} ${-2.6 * k} l${0.9 * k} ${-3.1 * k}Z"/>
       <path class="rb-skull" d="M${x - 1.5 * k} ${y - 2.6 * k} a${1.5 * k} ${1.5 * k} 0 1 1 ${3 * k} 0 v${1.1 * k} h${-3 * k}Z"/>
       <circle class="rb-eye" cx="${x - 0.6 * k}" cy="${y - 2.5 * k}" r="${0.35 * k}"/><circle class="rb-eye" cx="${x + 0.6 * k}" cy="${y - 2.5 * k}" r="${0.35 * k}"/>
       ${kind === 'boss' ? `<path class="rb-horn" d="M${x - 2.6 * k} ${y - 4.4 * k} q${-1.4 * k} ${-1.6 * k} ${-0.4 * k} ${-3 * k} M${x + 2.6 * k} ${y - 4.4 * k} q${1.4 * k} ${-1.6 * k} ${0.4 * k} ${-3 * k}"/>` : ''}`
    : `<path class="rb-mast" d="M${x - 0.7} ${y + 1} L${x - 0.35} ${y - 3} h0.7 L${x + 0.7} ${y + 1}Z"/><circle class="rb-lamp" cx="${x}" cy="${y - 3.4}" r="1.15"/>`;
  const cur = state === 'cur'
    ? `<ellipse class="rb-pulse" cx="${x}" cy="${y + 1.4 * k}" rx="${4.4 * k}" ry="${1.9 * k}"/>
       <g class="rb-reticle" style="transform-origin:${x}px ${y - (big ? 9.5 : 7.5) * k}px"><circle cx="${x}" cy="${y - (big ? 9.5 : 7.5) * k}" r="1.6"/><path d="M${x - 2.6} ${y - (big ? 9.5 : 7.5) * k}h1.6M${x + 1} ${y - (big ? 9.5 : 7.5) * k}h1.6M${x} ${y - (big ? 12.1 : 10.1) * k}v1.6M${x} ${y - (big ? 8.9 : 6.9) * k + 1}v1.6"/></g>`
    : '';
  const label = big ? '' : `<text x="${x}" y="${y + 5.2}">${n}</text>`;
  return `${glow}${plate}${body}${cur}${label}`;
}

/** Which troop classes this squad brings an edge against. */
function counterNote(st: StageDef): string {
  const counts = new Map<TroopClass, number>();
  for (const e of st.enemies) counts.set(e.cls, (counts.get(e.cls) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!top) return '';
  const beater = (Object.entries(BEATS) as [TroopClass, TroopClass][]).find(([, v]) => v === top)?.[0];
  return beater ? `Mostly ${esc(CLASS_NAME(top))}s: ${esc(CLASS_NAME(beater))} heroes hit them +15% and take 15% less.` : `${esc(CLASS_NAME(top))}s lead: Goliaths smash guards and Leviathans for +30%.`;
}

function enemyStrip(st: StageDef): string {
  const one = (slot: number) => {
    const e = st.enemies.find((x) => x.slot === slot);
    if (!e) return '<span class="xe empty"></span>';
    return `<span class="xe${e.boss ? ` ${e.boss}` : ''}" style="--sc:${CLASS_COLOR[e.cls]}" title="${esc(e.name)} · ${esc(CLASS_NAME(e.cls))}"><img src="${sprite(e.sprite)}" alt="" draggable="false">${classIcon(e.cls)}</span>`;
  };
  return `<div class="xe-grid"><div class="xe-col"><small>Front</small>${one(0)}${one(1)}</div><div class="xe-col"><small>Back</small>${one(2)}${one(3)}${one(4)}</div></div>`;
}

export function squadStrip(s: GameState, slots = X.formation(s), act = 'xsquad'): string {
  const one = (i: number) => {
    const id = slots[i];
    if (!id) return `<button class="xs-slot empty" data-act="${act}"><span>＋</span></button>`;
    const h = HERO_BY_ID[id];
    return `<button class="xs-slot" data-act="${act}" style="--rc:${RARITY_COLOR[h.rarity]}">${heroPortrait(id, 'xs-img')}${classIcon(h.specialty)}</button>`;
  };
  return `<div class="xs-row"><div class="xs-line"><small>Frontline</small><div>${one(0)}${one(1)}</div></div><div class="xs-line"><small>Backline</small><div>${one(2)}${one(3)}${one(4)}</div></div></div>`;
}

function stageCard(s: GameState, g: number): string {
  const e = X.exp(s), st = stageDef(g), rec = X.recommended(s, g), mine = X.squadPower(s), odds = X.winChance(s, g);
  const ratio = mine / Math.max(1, rec), cleared = g <= e.stage;
  const tag = st.kind === 'boss' ? '<span class="tag boss">LEVIATHAN GATE</span>' : st.kind === 'guard' ? '<span class="tag">PRESSURE BULKHEAD</span>' : '';
  return `<section class="ex-card xc-stage k-${st.kind}">
    <div class="row xc-top"><h3>${st.label} · ${esc(st.name)}</h3>${tag}
      ${X.canQuick(s, g) ? `<button class="btn sm ghost xc-quick" data-act="xquick" data-v="${g}" title="Quick Battle" aria-label="Quick Battle">⏭</button>` : ''}${infoBtn('depths')}</div>
    <div class="xc-mid"><span class="xc-foes" data-act="tip" data-v="${counterNote(st)}">${enemyStrip(st)}</span><span class="xc-depth"><b>${depthText(g)}</b><small>${esc(stratumLabel(st.chapter))}</small></span></div>
    <div class="ex-vs"><span><small>Your squad</small><b style="color:${ratio >= 1 ? 'var(--ok)' : ratio >= 0.8 ? 'var(--glow)' : 'var(--danger)'}">${fmtNum(mine)}</b></span><i>vs</i><span><small>Recommended</small><b>${fmtNum(rec)}</b></span></div>
    <div class="ex-odds" title="About ${Math.round(odds * 100)}% from test runs of this matchup"><i style="width:${Math.round(odds * 100)}%"></i></div>
    <div class="xc-first"><b class="xc-chance ${odds >= 0.75 ? 'ok' : odds >= 0.35 ? 'close' : 'hard'}">${odds >= 0.75 ? 'Likely win' : odds >= 0.35 ? 'Close fight' : odds > 0 ? 'Unlikely' : 'Out of reach'} · ${Math.round(odds * 100)}%</b>
      ${cleared ? '<span class="tag ok">CLEARED</span>' : rIcons(st.firstClear, 5)}</div>
  </section>`;
}

function upgradeHint(s: GameState): string {
  if (X.showSquadHint(s)) {
    const g = X.squadGap(s), ch1 = s.quests.chapter <= 1;
    const how = g.bench > 0 ? `You have ${g.bench} more hero${g.bench === 1 ? '' : 'es'} on the bench: Quick Deploy fields every one.`
      : ch1 ? 'Finish Chapter 1: its chest recruits a third commander.' : 'Scan the Sonar Relay for BioTags to recruit another commander.';
    const btn = g.bench > 0 ? '<button class="btn sm glow" data-act="xqdeploy">Quick Deploy</button>' : ch1 ? '<button class="btn sm glow" data-act="tab" data-v="quests">Chapter 1</button>' : '<button class="btn sm glow" data-act="beacon">Sonar Relay</button>';
    return `<section class="ex-card xc-hint"><div class="row"><h3>A guard holds the next stage</h3></div>
    <p class="meta">Guards are built for a squad of three or more; you are fielding ${g.fielded}. ${how}</p><div class="xc-acts">${btn}</div></section>`;
  }
  if (!X.showUpgradeHint(s)) return '';
  return `<section class="ex-card xc-hint"><div class="row"><h3>Upgrade your squad</h3></div>
    <p class="meta">This Leviathan has held twice. A stronger squad gets through: every stage stays open, and retries are free.</p>
    <div class="xc-acts"><button class="btn sm" data-act="tab" data-v="heroes">Level heroes</button><button class="btn sm" data-act="tab" data-v="heroes">Enhance gear</button><button class="btn sm ghost" data-act="xpanel" data-v="skills">Sortie Skills</button></div></section>`;
}

function salvagePod(s: GameState): string {
  const e = X.exp(s);
  if (!e.stage) return `<section class="ex-card xc-pod"><div class="row"><h3>Idle Salvage Pod</h3><span class="meta">Offline</span></div><p class="meta">Clear stage 1-1 and the pod starts salvaging while you are away: Hero XP, Sortie Manuals, Gear Blueprints and materials, for up to ${SALVAGE_CAP_HOURS} hours.</p></section>`;
  const sv = X.salvage(s), r = salvagePerMinute(e.stage), k = X.salvageMult(s), fast = X.fastSalvageInfo(s);
  const pct = (sv.minutes / (SALVAGE_CAP_HOURS * 60)) * 100;
  const rate = [
    `<span><b>+${fmtRate(r.heroXp * 100 * k * 60)}</b> Hero XP</span>`, `<span>${SRM}<b>+${fmtRate(r.expManuals * k * 60)}</b> Sortie Manuals</span>`, `<span>${BPR}<b>+${fmtRate(r.blueprints * k * 60)}</b> Blueprints</span>`,
    `<span><b>+${fmtRate(X.salvageTagsPerMinute(e.stage) * k * 60)}</b> BioTags</span>`,
    ...RESOURCE_IDS.map((id) => `<span>${resIcon(id)}<b>+${fmtRate((r.bag[id] ?? 0) * k * 60)}</b> ${RESOURCES[id].short}</span>`),
  ].join('');
  const held: Grant[] = X.salvageGrants(sv.loot);
  return `<section class="ex-card xc-pod${sv.full ? ' full' : ''}"><div class="row"><h3>Idle Salvage Pod</h3><span class="meta">${sv.full ? 'Full: claim to restart' : `full in <b data-until="${sv.fullAt}">${fmtTime((sv.fullAt - s.now) / 1000)}</b>`}</span></div>
    <div class="xp-pod"><i class="xp-orb" aria-hidden="true"></i><div class="grow"><div class="ex-cbar"><i style="width:${pct.toFixed(1)}%"></i><small>${(sv.minutes / 60).toFixed(1)}h / ${SALVAGE_CAP_HOURS}h</small></div>
      <div class="xp-rate"><small>Per hour</small>${rate}</div></div></div>
    ${held.length ? chips(held) : '<p class="meta">Salvaging…</p>'}
    <div class="xc-acts"><button class="btn glow" data-act="xclaim" ${held.length ? '' : 'disabled'}>Claim Salvage</button>
      <button class="btn ghost" data-act="xfast" ${fast.crystals === null ? 'disabled' : ''}>⏩ Quick Salvage · ${fast.free ? 'Free' : fast.crystals === null ? 'Used' : `${CRY}${fast.crystals}`}</button></div>
    <small class="meta">Quick Salvage: 2 hours of salvage at once. One free a day${fast.used ? `, ${Math.max(0, 5 - Math.max(0, fast.used - 1))} more with Crystals today` : ''}.</small></section>`;
}

/** The chapter on show and the stage picked in it (the next uncleared one unless another was tapped). */
function roadSel(s: GameState, xu: ExpUi): { chapter: number; first: number; sel: number } {
  const next = X.exp(s).stage + 1;
  const chapter = Math.max(1, Math.min(chapterOf(next), xu.chapter ?? chapterOf(next)));
  const first = (chapter - 1) * NODES_PER_CHAPTER + 1, last = first + NODES_PER_CHAPTER - 1;
  return { chapter, first, sel: xu.sel && xu.sel >= first && xu.sel <= last && xu.sel <= next ? xu.sel : Math.min(next, last) };
}

function roadPanel(s: GameState, xu: ExpUi): string {
  const next = X.exp(s).stage + 1, { chapter, first, sel } = roadSel(s, xu), last = first + NODES_PER_CHAPTER - 1;
  return `<section class="ex-card xr-card">
      <div class="row xr-head"><button class="btn sm ghost" data-act="xchapter" data-v="${chapter - 1}" ${chapter > 1 ? '' : 'disabled'} aria-label="Previous chapter">‹</button>
        <div class="grow"><b>${stratumLabel(chapter)} · ${esc(chapterName(chapter))}</b><small class="meta">${fmtNum(depthMeters(first))}–${fmtNum(depthMeters(last))} m · ${fmtNum(pressureAtm(depthMeters(first)))}–${fmtNum(pressureAtm(depthMeters(last)))} ATM</small></div>
        <button class="btn sm ghost" data-act="xchapter" data-v="${chapter + 1}" ${chapter < chapterOf(next) ? '' : 'disabled'} aria-label="Next chapter">›</button></div>
      ${roadSvg(s, chapter, sel)}
    </section>
    ${upgradeHint(s)}
    ${stageCard(s, sel)}
    <section class="ex-card xc-squad"><div class="row"><h3>Squad</h3><span class="meta">Power <b>${fmtNum(X.squadPower(s))}</b></span><button class="btn sm ghost" data-act="xsquad">EDIT</button></div>${squadStrip(s)}</section>
    ${salvagePod(s)}`;
}
/** Pinned under the Depth Strata: the chapter's stage numbers, and the one button that fights the picked stage. */
function fightFoot(s: GameState, ui: UiState, xu: ExpUi): string {
  const e = X.exp(s), next = e.stage + 1, { first, sel } = roadSel(s, xu);
  // One button per stage of the chapter: cleared, the next one, and the ones still sealed.
  const strip = Array.from({ length: NODES_PER_CHAPTER }, (_, i) => { const g = first + i, st = stageDef(g);
    return `<button class="${g === sel ? 'on ' : ''}${g <= e.stage ? 'done' : g === next ? 'next' : 'sealed'}${st.kind !== 'normal' ? ` k-${st.kind}` : ''}" data-act="xsel" data-v="${g}" ${g > next ? 'disabled' : ''}>${st.label}</button>`; }).join('');
  return `<div class="xp-foot"><nav class="xs-strip" data-keep="xstrip" aria-label="Stages">${strip}</nav><button class="btn ghost xc-qd${X.squadUnits(s).length < 2 ? tutClass(ui, s, 'exp-fight') : ''}" data-act="xqdeploy" title="Quick Deploy: your five strongest heroes, tanks in front">QUICK<br>DEPLOY</button><button class="btn glow big-cta xc-go${X.squadUnits(s).length >= 2 ? tutClass(ui, s, 'exp-fight') : ''}" data-act="xfight" data-v="${sel}" ${X.squadUnits(s).length ? '' : 'disabled'}>⚔ ${sel <= X.exp(s).stage ? 'REPLAY' : 'FIGHT'} ${stageDef(sel).label}</button></div>`;
}

function milesPanel(s: GameState): string {
  const e = X.exp(s);
  const list = milestonesThrough(Math.max(e.stage, 10) + 10);
  const rows = list.map((m) => {
    const reached = e.stage >= m.g;
    const free = e.miles.free.includes(m.g), paid = e.miles.pass.includes(m.g);
    const fbtn = free ? '<span class="tag ok">Claimed</span>' : `<button class="btn sm glow" data-act="xmile" data-v="${m.g}" data-track="free" ${reached ? '' : 'disabled'}>Claim</button>`;
    const pbtn = paid ? '<span class="tag ok">Claimed</span>' : e.pass ? `<button class="btn sm glow" data-act="xmile" data-v="${m.g}" data-track="pass" ${reached ? '' : 'disabled'}>Claim</button>` : '<span class="tag lock">🔒 Pass</span>';
    return `<div class="xm-row${reached ? ' reached' : ''}"><div class="xm-stage"><b>${m.label}</b><small>${reached ? 'Breached' : depthText(m.g)}</small></div>
      <div class="xm-cell"><small>Free Salvage</small>${chips(m.free)}${fbtn}</div><div class="xm-cell pass"><small>Deep-Sea Pass</small>${chips(m.pass)}${pbtn}</div></div>`;
  }).join('');
  return `<section class="ex-card xm-card"><div class="row"><h3>Depth Milestones</h3>${e.pass ? '<span class="tag badge">PASS ACTIVE</span>' : '<button class="btn sm glow" data-act="buy" data-v="deep_sea_pass">Unlock Deep-Sea Pass</button>'}</div>
    <p class="meta">Every 10th stage cleared pays out. The Deep-Sea Pass is a one-time unlock: it adds Apex BioTags, a Gear Chest, Sortie Manuals and skill manuals to every milestone, including the ones already behind you. The descent itself is never locked.</p>
    <div class="xm-list">${rows}</div></section>`;
}

function skillsPanel(s: GameState): string {
  const e = X.exp(s);
  const heroes = HEROES.filter((h) => isRecruited(s.heroes[h.id])).sort((a, b) => heroPower(s.heroes[b.id]!) - heroPower(s.heroes[a.id]!));
  const rows = heroes.map((h) => {
    const lvl = X.skillLevel(s, h.id), sk = expSkillOf(h.id), cost = EXP_SKILL_COST[lvl];
    return `<div class="xk-row" style="--rc:${RARITY_COLOR[h.rarity]}">${heroPortrait(h.id, 'xk-img')}<div class="grow">
      <b>${esc(heroShort(h.id))}</b> <small class="meta">Lv ${lvl}/${EXP_SKILL_MAX}</small>
      <p><em>Ultimate · ${esc(sk.ult.name)}</em> ${esc(ULT_TEXT[sk.ult.kind](ultPct(sk.ult.kind, lvl, h.rarity)))}</p>
      <p><em>Trait · ${esc(sk.passive.name)}</em> ${esc(PASSIVE_TEXT[sk.passive.kind](passivePct(sk.passive.kind, lvl, h.rarity)))}</p></div>
      ${lvl >= EXP_SKILL_MAX ? '<span class="tag ok">MAX</span>' : `<button class="btn sm" data-act="xskill" data-v="${h.id}" ${e.manuals >= cost ? '' : 'disabled'}>Train · ${cost}</button>`}</div>`;
  }).join('') || '<p class="meta">Unlock heroes with BioTags to train their Sortie Skills.</p>';
  const lvl = forgeLevel(e.stage);
  return `<section class="ex-card xk-card"><div class="row"><h3>Sortie Skills</h3><span class="meta"><b>${fmtNum(e.manuals)}</b> Sortie Manuals</span></div>
      <p class="meta">Separate from Trench Skills (world-map marches): these only work in the Sub-Level Push. The Ultimate fires when the energy bar fills, from dealing and taking damage (or when you tap it in Manual).</p>${rows}</section>
    <section class="ex-card xk-forge"><div class="row"><h3>Blueprint Forge</h3><span class="meta"><b>${fmtNum(e.blueprints)}</b> Gear Blueprints</span></div>
      <p class="meta">${FORGE_BLUEPRINTS} Blueprints forge a +${lvl} piece into the Armory (deeper chapters forge stronger gear).</p>
      <div class="xc-acts">${GEAR_SLOTS.map((g) => `<button class="btn sm" data-act="xforge" data-v="${g}" ${e.blueprints >= FORGE_BLUEPRINTS ? '' : 'disabled'}>${esc(GEAR_DEFS[g].label)}</button>`).join('')}</div></section>`;
}


/** Abyssal Crucible: a crossed-blades button beside MODES, with a red ! while free daily battles remain. */
export const crucibleReady = (s: GameState) => s.quests.chapter >= OPENS.crucible && (Ar.attemptsLeft(s) > 0 || Ar.payoutReady(s));
function crucibleBtn(s: GameState): string {
  const open = s.quests.chapter >= OPENS.crucible;
  return `<button class="btn sm ghost xp-crucible${open ? '' : ' off'}" data-act="${open ? 'xmode' : 'tip'}" data-v="${open ? 'crucible' : `The Abyssal Crucible opens in Chapter ${OPENS.crucible}.`}" aria-label="Abyssal Crucible"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3l9 9M3 4l1-1 3 0 9 9-3 3-9-9zM20 3l-9 9M21 4l-1-1-3 0-4 4M7 17l-3 3M17 17l3 3M13.5 14.5l3 3 3-3-3-3"/></svg>CRUCIBLE${crucibleReady(s) ? '<i class="dot bang">!</i>' : ''}</button>`;
}

export function sublevelScreen(s: GameState, ui: UiState, back: string): string {
  const xu = ui.xp ?? newExpUi();
  xu.ops ??= newOpsUi();
  switch (xu.mode ?? 'hub') {
    case 'hub': return hubScreen(s, back);
    case 'crucible': return crucibleScreen(s, xu.ops);
    case 'dive': return diveScreen(s, xu.ops);
    case 'sonar': return sonarScreen(s, xu.ops);
    case 'trial': return trialScreen(s, xu.ops);
    case 'freighter': return freighterScreen(s, xu.ops.freighter ??= newFreighterUi(), !!ui.net);
    case 'symbiont': return symbiontScreen(s);
    case 'rig': return rigScreen(s, xu.ops.rig ??= newRigUi());
    case 'directive': return directiveScreen(s, xu.ops.directive ??= newDirectiveUi(), !!ui.net);
    case 'vault': return vaultScreen(s, xu.ops.vault ??= newVaultUi(), !!ui.net);
  }
  const e = X.exp(s), next = e.stage + 1;
  const miles = X.unclaimedMilestones(s);
  const tabs = ([['road', 'Depth Strata'], ['miles', 'Milestones'], ['skills', 'Skills & Forge']] as const)
    .map(([k, n]) => `<button class="xt${xu.panel === k ? ' on' : ''}" data-act="xpanel" data-v="${k}">${n}${k === 'miles' && miles ? `<i class="dot">${miles}</i>` : ''}</button>`).join('');
  const road = xu.panel !== 'miles' && xu.panel !== 'skills';
  const body = xu.panel === 'miles' ? milesPanel(s) : xu.panel === 'skills' ? skillsPanel(s) : roadPanel(s, xu);
  return `<section class="ex-screen xp-screen">
    <header class="ex-head"><button class="hs2-back" data-act="xmode" data-v="hub" aria-label="All Depths modes">«</button>
      <div class="grow"><h2>Depths</h2><p class="sub">Next: ${stageDef(next).label} · ${esc(chapterName(chapterOf(next)))} · ${depthText(next)}</p></div>
      ${crucibleBtn(s)}<button class="btn sm ghost xp-modes" data-act="xmode" data-v="hub" title="Freighter Escort, Sonar Salvage, Crucible, Deep-Core Dive, Leviathan Trial, Citadel"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>MODES</button></header>
    <nav class="xt-row">${tabs}</nav>
    <div class="ex-body xp-body">${body}</div>${road ? fightFoot(s, ui, xu) : ''}</section>`;
}

// ---------------- Squad editor ----------------
export type SquadTarget = 'exp' | 'attack' | 'defense' | 'dive' | 'escort';
const SQUAD_TITLE: Record<SquadTarget, [string, string]> = {
  exp: ['Strike Squad', 'Two frontline, three backline. Frontliners take the hits; Divers in the enemy line flank your backline. Tap a slot, then a hero.'],
  attack: ['Crucible Attack Squad', 'The five heroes you challenge with. Two frontline, three backline. Tap a slot, then a hero.'],
  defense: ['Crucible Defense Squad', 'Other commanders fight these five while you are away. Put your toughest heroes in front.'],
  escort: ['Escort Squad', 'These five guard your Sunken Freighter on its 4-hour transit. Raiders fight them; heroes stay free for every other mode.'],
  dive: ['Dive Squad', 'Swap injured or fallen heroes for fresh ones. Fallen heroes stay down until a Thermal Vent.'],
};
/** FRONT carries a shield (takes the hits), BACK a crosshair (fires from cover). */
const lineBadge = (i: number) => i < 2
  ? '<i class="xq-line-b front" title="Frontline"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/></svg>FRONT</i>'
  : '<i class="xq-line-b back" title="Backline"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/></svg>BACK</i>';
export function squadModal(s: GameState, draft: string[], pick: number | null, g: number, target: SquadTarget = 'exp'): string {
  const st = stageDef(g);
  const enemyCls = new Set(target === 'exp' ? st.enemies.map((e) => e.cls) : []);
  const run = target === 'dive' ? Dv.dive(s) : null;
  const power = X.squadPower(s, draft);
  const slot = (i: number) => {
    const id = draft[i];
    const on = pick === i ? ' pick' : '';
    if (!id) return `<button class="xq-slot empty${on}" data-act="xqslot" data-v="${i}">${lineBadge(i)}<span>＋</span><small>${i < 2 ? 'Front' : 'Back'}</small></button>`;
    const h = HERO_BY_ID[id], u = X.heroUnit(s, id, i);
    const adv = BEATS[h.specialty] && enemyCls.has(BEATS[h.specialty]!);
    return `<button class="xq-slot${on}${adv ? ' adv' : ''}" data-act="xqslot" data-v="${i}" style="--rc:${RARITY_COLOR[h.rarity]}">${heroPortrait(id, 'xq-img')}${classIcon(h.specialty)}${lineBadge(i)}${adv ? `<i class="xq-adv">+${COUNTER_PCT}% Advantage</i>` : ''}<small>${esc(heroShort(id))}</small>${u?.escort?.n ? `<em>+${fmtNum(u.escort.n)} ${esc(CLASS_NAME(h.specialty))}s</em>` : '<em>No escort</em>'}</button>`;
  };
  const roster = HEROES.filter((h) => isRecruited(s.heroes[h.id])).sort((a, b) => heroPower(s.heroes[b.id]!) - heroPower(s.heroes[a.id]!));
  const list = roster.map((h) => {
    const at = draft.indexOf(h.id);
    const good = BEATS[h.specialty] && enemyCls.has(BEATS[h.specialty]!);
    const fallen = !!run && (run.heroes[h.id]?.hp ?? 1) <= 0;
    return `<button class="xq-hero${at >= 0 ? ' in' : ''}${good ? ' adv' : ''}${fallen ? ' fallen' : ''}" ${fallen ? 'disabled' : ''} data-act="xqhero" data-v="${h.id}" style="--rc:${RARITY_COLOR[h.rarity]}">${heroPortrait(h.id, 'xq-img')}${classIcon(h.specialty)}
      <small>${esc(heroShort(h.id))}</small><em>${fmtNum(heroPower(s.heroes[h.id]!))}</em>${good ? `<i class="xq-good">+${COUNTER_PCT}%</i>` : ''}${at >= 0 ? `<i class="xq-at">${at < 2 ? 'F' : 'B'}${at < 2 ? at + 1 : at - 1}</i>` : ''}</button>`;
  }).join('');
  const [title, sub] = SQUAD_TITLE[target];
  return `<div class="xq"><h2>${title}</h2>
    <p class="sub">${sub}</p>
    <div class="xq-lines"><div class="xq-line"><small>Frontline</small><div>${slot(0)}${slot(1)}</div></div><div class="xq-line"><small>Backline</small><div>${slot(2)}${slot(3)}${slot(4)}</div></div></div>
    <div class="row xq-pow"><span>Squad power <b>${fmtNum(power)}</b></span>${target === 'exp' ? `<span class="meta">${st.label} recommends ${fmtNum(X.recommended(s, g, draft))}</span>` : ''}</div>
    <div class="xq-roster">${list || '<p class="meta">Unlock heroes with BioTags first.</p>'}</div>
    <div class="xc-acts"><button class="btn ghost" data-act="xqauto">Auto-fill</button><button class="btn ghost" data-act="xqclear">Clear</button><button class="btn glow" data-act="xqsave">Save squad</button></div></div>`;
}

/**
 * The reward pop-up. A chest opening shows the open chest on a glow burst and its rewards as large icons; a finished
 * quest, directive, milestone or event tier shows a short tag and title over the same icons. No sentences: the one
 * button (or a tap anywhere) dismisses it. `note` shows only when there is nothing to hand over.
 */
export function rewardModal(title: string, grants: Grant[], note = '', tag = '', chest = '', pts = 0): string {
  const icons = grants.length || pts ? rewardIcons(grants, pts) : '';
  // CONGRATULATIONS! over glowing item icons; a tap anywhere closes it at once.
  const congrats = icons ? '<b class="cel-congrats">CONGRATULATIONS!</b>' : '';
  const head = chest ? `${congrats}<span class="cel-chest"><img src="${uiSprite(chest)}" alt="" draggable="false"></span>${tag ? `<span class="cel-tag">${esc(tag)}</span>` : ''}`
    : `${congrats}${tag ? `<span class="cel-tag">${esc(tag)}</span>` : ''}<h2>${esc(title)}</h2>`;
  return `<div class="cel${chest ? ' is-chest' : ''}" data-act="closemodal" role="button" aria-label="${esc(title)}"><i class="cel-burst" aria-hidden="true"></i><i class="cel-rays" aria-hidden="true"></i>${head}
    ${icons || `<p class="meta">${esc(note || 'Nothing yet.')}</p>`}<button class="btn big glow cel-claim" data-act="closemodal">${icons ? 'CLAIM' : 'OK'}</button></div>`;
}
