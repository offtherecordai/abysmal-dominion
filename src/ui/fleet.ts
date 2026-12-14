/**
 * Submarine Drydock and Trench Medbay: zero-scroll fleet overlays inside the locked 100dvh viewport.
 * The Drydock trains the four troop types in batches; the Medbay repairs the wounded.
 */
import { TROOPS, TROOP_CLASSES, squadSize, type Squad, type TroopClass } from '../data/troops';
import * as A from '../core/actions';
import * as E from '../core/economy';
import { fmtNum, fmtTime } from '../core/format';
import type { GameState, QueueItem } from '../core/state';
import { isMember } from '../core/covenant';
import { TUTORIAL } from '../core/progress';
import { prestigePerks } from '../monetization/prestige';
import { CLASS_COLOR, TROOP_ART, subSvg } from './art';
import { CRY, HYD, costHtml, esc, sprite, uiSprite } from './html';
import * as Dd from '../core/drydock';
import { SUBMARINES, SUB_ABILITY } from '../data/submarines';

export interface FleetUi { view: 'drydock' | 'medbay'; cls: TroopClass }

/** The Medbay batch: the slider's value, clamped to what is damaged right now. */
export const repairCount = (s: GameState, want: number | undefined) => Math.max(0, Math.min(squadSize(s.wounded), Math.floor(want ?? squadSize(s.wounded))));

/** Live strip for a running Drydock or Medbay batch: countdown, bar, free finish, help, Hydro-Accelerator and crystal finish. */
function queueStrip(s: GameState, q: QueueItem | null, label: string, sub: string, idle: string, cls?: TroopClass): string {
  if (!q) return `<div class="fl-strip idle"><span class="fl-strip-ico" aria-hidden="true">⚓</span><div class="grow"><b>${esc(idle)}</b><small>${esc(sub)}</small></div></div>`;
  const left = Math.max(0, q.endAt - s.now), crystals = A.crystalsToFinish(left / 1000);
  const help = q.kind !== 'train' && isMember(s) ? (q.helpRequested ? `<span class="fl-helps">${q.helpsReceived ?? 0}/${A.maxHelps(s)}</span>` : `<button class="btn sm fl-help" data-act="help" data-v="${q.id}">Help</button>`) : '';
  return `<div class="fl-strip">${cls ? subSvg(cls, 'fl-strip-sub') : '<span class="fl-strip-ico run" aria-hidden="true">✚</span>'}
    <div class="grow"><div class="row"><b>${esc(label)}</b><span class="fl-time" data-until="${q.endAt}">${fmtTime(left / 1000)}</span></div>
      <div class="fl-bar"><div data-bar="${q.startAt},${q.endAt}" style="width:${Math.min(100, ((s.now - q.startAt) / Math.max(1, q.endAt - q.startAt)) * 100)}%"></div></div></div>
    <div class="fl-strip-acts">${A.canFreeFinish(s, q) ? `<button class="btn sm glow" data-act="freefinish" data-v="${q.id}">Free</button>` : ''}${help}
      ${q.kind === 'repair' ? `<button class="btn sm dd-accel" data-act="accelerator" data-v="${q.id}" data-min="${Math.max(1, Math.ceil(left / 60_000))}" ${s.acceleratorMinutes ? '' : 'disabled'} title="Spend Hydro-Accelerator minutes on this batch">${HYD} HA</button>` : `<button class="btn sm ghost" data-act="accelerator" data-v="${q.id}" data-min="60" ${s.acceleratorMinutes ? '' : 'disabled'}>−1h</button>`}
      <button class="btn sm fl-crystal" data-act="crystalfinish" data-v="${q.id}" ${s.crystals >= crystals ? '' : 'disabled'} title="Finish now with Crystals">${CRY}${crystals}</button></div></div>`;
}

/** The Drydock's and the Hull-Repair Bay's painted halls behind their headers (Art Batch 24 interiors). */
const HEAD_ROOM: Record<string, string> = { p_barracks: 'drydock', p_dome: 'sickbay' };
const head = (title: string, sub: string, plot: string) => `<header class="fl-head${HEAD_ROOM[plot] ? ' painted-head' : ''}"${HEAD_ROOM[plot] ? ` style="--ph:url('${sprite(`interiors/${HEAD_ROOM[plot]}.webp`)}')"` : ''}>
    <div class="grow"><h2>${title}</h2><p class="sub">${sub}</p></div>
    <button class="btn sm ghost" data-act="fleetupgrade" data-v="${plot}" title="Upgrade this building">▲ Upgrade</button>
    <button class="fl-x" data-act="fleetclose" aria-label="Close">✕</button></header>`;

/** Painted squadron badge; a dented or breached row draws its crack over it in CSS. */
const sqBadge = (sub: string) => `<span class="dd-ico badge" aria-hidden="true"><img src="${uiSprite(`sq_${sub}`)}" alt="" draggable="false"></span>`;

/** Submarine squadrons in the Hull-Repair Bay: one row per class, a refit timer and a Hydro-Accelerator button each, and REPAIR ALL. */
function squadronCard(s: GameState): string {
  const now = s.now;
  const rows = Dd.SUB_CLASSES.map((sub) => {
    const r = Dd.refitOf(s, sub), def = SUBMARINES[sub];
    const ab = SUB_ABILITY[sub], abil = `<small class="dd-ab"><img src="${sprite(`fx/icon_${ab.id}.webp`)}" alt="" draggable="false"><span><b>${esc(ab.name)}</b> · ${esc(ab.text)}</span></small>`;
    if (!r) return `<div class="dd-row ok">${sqBadge(sub)}<span class="grow"><b>${esc(def.name)}</b><small>Ready to sail</small>${abil}</span><span class="dd-state">READY</span></div>`;
    const left = Math.max(0, r.endAt - now), min = Math.ceil(left / 60_000);
    return `<div class="dd-row ${r.damage}">${sqBadge(sub)}<span class="grow"><b>${esc(def.name)}</b><small>${r.damage === 'heavy' ? 'Hull breached' : 'Hull dented'} · ${esc(r.cause)}</small>
        <span class="fl-bar"><span data-bar="${r.startAt},${r.endAt}" style="width:${Math.min(100, ((now - r.startAt) / Math.max(1, r.endAt - r.startAt)) * 100).toFixed(1)}%"></span></span></span>
      <span class="dd-side"><b class="fl-time" data-until="${r.endAt}">${fmtTime(left / 1000)}</b><button class="btn sm dd-accel" data-act="hullaccel" data-v="${esc(r.id)}" ${s.acceleratorMinutes >= 1 ? '' : 'disabled'} title="Spend ${min} min of Hydro-Accelerators">${HYD} ${min}m</button></span></div>`;
  }).join('');
  const need = Dd.repairAllMinutes(s), have = Math.floor(s.acceleratorMinutes);
  const all = need ? `<div class="dd-all"><span class="grow"><b>${HYD} Hydro-Accelerators</b><small>${fmtNum(have)} min held · ${fmtNum(need)} min finishes the whole bay</small></span>
      <button class="btn dd-allbtn" data-act="repairall" ${have >= 1 ? '' : 'disabled'}>USE HYDRO-ACCELERATOR · REPAIR ALL</button></div>` : '';
  return `<section class="fl-card dd-card"><h3 class="dd-h">Submarine Squadrons</h3><p class="dd-note">Each squadron fires its ability in the battles it sails into. A lost battle (or a costly win) sends the squadron that sailed for a refit. It cannot launch new marches until the refit ends.</p>
    <div class="dd-list">${rows}</div>${all}</section>`;
}

/** Stat bar against the strongest class's value. */
const STAT_MAX = { attack: 30, defense: 16, hp: 90, speed: 1.35, cargo: 60 };
function statBar(label: string, v: number, max: number, text: string) {
  return `<div class="fl-stat"><span>${label}</span><div class="fl-sbar"><i style="width:${Math.min(100, (v / max) * 100).toFixed(0)}%"></i></div><b>${text}</b></div>`;
}

export function drydockOverlay(s: GameState, fl: FleetUi, trainCount: Record<string, number>): string {
  const lvl = E.level(s, 'barracks'), tier = E.troopTier(s), max = E.maxTrainBatch(s);
  const q = s.queues.train;
  const cls = fl.cls, t = TROOPS[cls], locked = lvl < t.unlock;
  const n = Math.max(1, Math.min(max, Math.floor(trainCount[cls] ?? 20)));
  const speed = E.researchBonus(s, 'trainSpeed'), prestige = prestigePerks(s).trainSpeedPct, doc = E.covenantBonus(s, 'drydock');
  const mult = tier.costMult;
  const tabs = TROOP_CLASSES.map((c) => {
    const d = TROOPS[c], lk = lvl < d.unlock;
    return `<button class="fl-tab${c === cls ? ' on' : ''}${lk ? ' locked' : ''}" style="--sc:${CLASS_COLOR[c]}" data-act="fleetcls" data-v="${c}" aria-pressed="${c === cls}">
      <img class="fl-tab-art" src="${sprite(TROOP_ART[c])}" alt="" draggable="false"><b>${esc(d.name)}</b><small>${lk ? `🔒 Lv ${d.unlock}` : `${fmtNum(s.troops[c])} ready`}</small></button>`;
  }).join('');
  const qLabel = q ? `${q.amount}× ${TROOPS[q.target as TroopClass]?.name ?? 'troops'}` : '';
  const notes = [speed ? `Trench Engineering −${Math.round((1 - 1 / (1 + speed / 100)) * 100)}%` : 'Trench Engineering: research Torpedo Lathes to cut this', prestige ? `Prestige +${prestige}%` : '', doc ? `Rapid Drydock +${doc}%` : ''].filter(Boolean).join(' · ');
  const strong = t.strongVs ? `Strong vs <b style="color:${CLASS_COLOR[t.strongVs]}">${esc(TROOPS[t.strongVs].short)}</b>` : `+${Math.round((t.siege ?? 0) * 100)}% damage vs <b>Leviathans, Krakens and fortified positions</b>`;
  const busy = !!q;
  return `<div class="fl fl-dock" role="dialog" aria-label="Submarine Drydock">
    ${head('Submarine Drydock', `Lv ${lvl} · Troop Tier ${tier.tier} · batch up to ${max}`, 'p_barracks')}
    ${queueStrip(s, q, qLabel, `Train up to ${max} troops per batch`, 'Drydock idle', q?.target as TroopClass | undefined)}
    <div class="fl-tabs">${tabs}</div>
    <div class="fl-body" data-keep="fleet">
      <section class="fl-card" style="--sc:${CLASS_COLOR[cls]}">
        <div class="fl-hero"><img class="fl-portrait" src="${sprite(TROOP_ART[cls])}" alt="${esc(t.name)}" draggable="false">
          <div class="grow"><h3>${esc(t.name)}</h3><div class="fl-subname">${esc(t.sub)}</div><div class="fl-role">${esc(t.role)}</div><p class="fl-blurb">${esc(t.blurb)}</p><div class="fl-vs">${strong}</div></div></div>
        <div class="fl-stats">
          ${statBar('Attack', t.attack, STAT_MAX.attack, fmtNum(Math.round(t.attack * mult)))}
          ${statBar('Armor', t.defense, STAT_MAX.defense, fmtNum(Math.round(t.defense * mult)))}
          ${statBar('HP', t.hp, STAT_MAX.hp, fmtNum(Math.round(t.hp * mult)))}
          ${statBar('Speed', t.speed, STAT_MAX.speed, `×${t.speed.toFixed(2)}`)}
          ${statBar('Cargo', t.cargo, STAT_MAX.cargo, fmtNum(t.cargo))}
        </div>
        ${locked ? `<div class="fl-lock">🔒 Unlocks at Submarine Drydock Lv ${t.unlock} (now Lv ${lvl})</div>` : `
        <div class="fl-slider"><span>Batch</span><input type="range" min="1" max="${max}" value="${n}" data-input="train" data-v="${cls}" aria-label="Batch size"><b>${n}</b></div>
        <div class="fl-cost">${costHtml(s, E.trainCost(s, cls, n))}<span class="fl-dur">⏱ ${fmtTime(E.trainTime(s, cls, n))}</span></div>
        <div class="fl-note">${esc(notes)}</div>`}
        <button class="btn fl-go${!s.tutorial.done && TUTORIAL[s.tutorial.step]?.target === 'train' && !locked && !busy ? ' tut-target' : ''}" data-act="train" data-v="${cls}" ${locked || busy ? 'disabled' : ''}>${busy ? 'Drydock busy' : `Train ${n} ${esc(t.name)}${n === 1 ? '' : 's'}`}</button>
      </section>
    </div></div>`;
}

export function medbayOverlay(s: GameState, want: number | undefined): string {
  const lvl = E.level(s, 'dome'), cap = E.hospitalCap(s), dmg = squadSize(s.wounded), q = s.queues.repair;
  const inBay = q?.squad ? squadSize(q.squad) : 0;
  const n = repairCount(s, want);
  const batch: Squad = A.repairBatch(s.wounded, n);
  const pct = Math.min(100, ((dmg + inBay) / Math.max(1, cap)) * 100);
  const crystals = n ? A.instantRepairCrystals(s, batch) : 0;
  const rows = TROOP_CLASSES.map((c) => `<div class="mb-row" style="--sc:${CLASS_COLOR[c]}">${subSvg(c, 'mb-sub')}<span class="grow"><b>${esc(TROOPS[c].name)}</b><small>${fmtNum(s.troops[c])} in service</small></span>
      <span class="mb-dmg${s.wounded[c] ? ' on' : ''}">${fmtNum(s.wounded[c])}<small>damaged</small></span><span class="mb-take">${batch[c] ? `+${fmtNum(batch[c])}` : ''}</span></div>`).join('');
  const qLabel = q ? `Repairing ${fmtNum(q.amount)} Unit${q.amount === 1 ? '' : 's'}` : '';
  return `<div class="fl fl-med" role="dialog" aria-label="Drydock and Hull-Repair Bay">
    ${head('Hull-Repair Bay', `Trench Medbay Lv ${lvl} · repair speed +${E.repairSpeedPct(s)}%`, 'p_dome')}
    ${queueStrip(s, q, qLabel, 'Damaged Units wait here; overflow beyond Drydock Capacity is lost', 'Repair bay idle')}
    <div class="fl-body" data-keep="fleet">
      ${squadronCard(s)}
      <section class="fl-card mb-card">
        <h3 class="dd-h">Units</h3>
        <div class="mb-cap"><div class="row"><span>Drydock Capacity</span><b>${fmtNum(dmg + inBay)} / ${fmtNum(cap)}</b></div>
          <div class="fl-bar cap${pct >= 90 ? ' full' : ''}"><div style="width:${pct.toFixed(1)}%"></div></div>
          <small>Each Medbay level adds 160 berths and +3% repair speed, each Magma Core level 40 berths; Hyperbaric Triage research expands it further. Damaged Units beyond capacity sink.</small></div>
        <div class="mb-list">${rows}</div>
        ${dmg ? `<div class="fl-slider"><span>Repair</span><input type="range" min="1" max="${dmg}" value="${Math.max(1, n)}" data-input="repair" aria-label="Units to repair"><b>${n}</b></div>
        <div class="fl-cost">${costHtml(s, E.healCost(s, n))}<span class="fl-dur">⏱ ${fmtTime(E.repairTime(s, batch))}</span></div>
        <div class="fl-acts"><button class="btn fl-go" data-act="repair" ${q || !n ? 'disabled' : ''}>${q ? 'Bay busy' : `Repair ${n}`}</button>
          <button class="btn fl-crystal big" data-act="instantrepair" ${n && s.crystals >= crystals ? '' : 'disabled'}>Instant ${CRY}${crystals}</button></div>`
          : `<div class="mb-empty">No damaged Units. Units damaged in battle come here for repair.</div>`}
      </section>
    </div></div>`;
}
