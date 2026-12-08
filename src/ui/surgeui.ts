/**
 * Abyssal Pressure Storm defense on screen (the Events tab, while the Saturday storm window is near or open): the
 * compact header with the wave count, the status bar (Defenses Left, Covenant Points, Personal Points), the start
 * time and the officers' [Schedule] button, the next wave against your Dome, and the Personal and Covenant
 * milestone rows. The reinforce list and the time picker open as sheets. Rules in core/systems/covenantSurge.ts.
 */
import * as Su from '../core/systems/covenantSurge';
import type { SurgeEvent } from '../core/systems/state';
import { totalPower } from '../core/actions';
import { covMembers, inCovenant } from '../core/covenant';
import { fmtNum, fmtTime } from '../core/format';
import type { GameState } from '../core/state';
import { stormOf } from '../core/storm';
import { evHead, tierRow } from './compact';
import { esc, sprite, uiSprite } from './html';

export interface SurgeMemberView { id: string; name: string; power: number; role: string; merits: number; held: number; bypass: boolean; you: boolean; guarded: boolean }
/** Online: the Covenant's live standings from the server (null until loaded, or offline). */
export interface SurgeView { event: SurgeEvent | null; members: SurgeMemberView[]; canCommand: boolean; covPts?: number }

export const SHIELD = '<svg class="st14" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1 2.5 3v4.6c0 3.4 2.4 6.1 5.5 7.4 3.1-1.3 5.5-4 5.5-7.4V3z"/></svg>';
export const TROPHY = '<svg class="st14" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.5h8v1.6h2.5v1.6A3.2 3.2 0 0 1 11.6 8 4 4 0 0 1 9 10.3V12h2.2v2.5H4.8V12H7v-1.7A4 4 0 0 1 4.4 8 3.2 3.2 0 0 1 1.5 4.7V3.1H4zM4 4.6H3a1.8 1.8 0 0 0 1 1.6zm8 0v1.6a1.8 1.8 0 0 0 1-1.6z"/></svg>';
export const USER = '<svg class="st14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="4.8" r="3"/><path d="M2.2 15a5.8 5.8 0 0 1 11.6 0z"/></svg>';
/** The header of a Command Program screen (Depths). */
export const sysHead = (title: string, sub: string) => `<header class="ex-head"><button class="hs2-back" data-act="xmode" data-v="hub" aria-label="Back">«</button>
  <div class="grow"><h2>${title}</h2><p class="sub">${sub}</p></div></header>`;
/** Storm defense: a dome under a pressure front. */
export const STORM_ICON = '<svg class="sd-ico" viewBox="0 0 32 32" aria-hidden="true"><path d="M4 26h24" stroke-width="2"/><path d="M7 26a9 9 0 0 1 18 0" fill="#0b2f52" stroke-width="2"/><path d="M11 26a5 5 0 0 1 10 0" stroke-width="1.5" opacity=".7"/><path d="M3 9c3-2.5 5-2.5 8 0s5 2.5 8 0 5-2.5 8 0" stroke-width="2"/><path d="M6 14c2.5-2 4-2 6.5 0s4 2 6.5 0 4-2 6.5 0" stroke-width="1.6" opacity=".7"/></svg>';
/** Elite Boss Wave: a horned leviathan skull. */
export const ELITE_ICON = '<svg class="sd-ico" viewBox="0 0 32 32" aria-hidden="true"><path d="M6 6c1 5 3 7 6 8M26 6c-1 5-3 7-6 8" stroke-width="2"/><path d="M9 15c0-4 3-6 7-6s7 2 7 6c0 3-1.5 5-3 6v4h-8v-4c-1.5-1-3-3-3-6z" fill="#2e1065" stroke-width="2"/><circle cx="13" cy="16" r="1.6" fill="currentColor"/><circle cx="19" cy="16" r="1.6" fill="currentColor"/><path d="M14 25v-2M18 25v-2" stroke-width="1.5"/></svg>';
/** Abyssal Bastion: the Covenant stronghold, a towered keep on the seabed. */
export const BASTION_ICON = '<svg class="sd-ico" viewBox="0 0 32 32" aria-hidden="true"><path d="M4 28h24" stroke-width="2"/><path d="M7 28V13h4v3h3v-6h4v6h3v-3h4v15" fill="#0b2f52" stroke-width="2"/><path d="M14 28v-5a2 2 0 0 1 4 0v5" stroke-width="1.6"/><path d="M16 10V4l4 1.5L16 7" stroke-width="1.5"/></svg>';
const COLD = '❄', WARM = '♨';
const hhmm = (ms: number) => { const d = new Date(ms); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };

/** Can you lock in the start time? Online the server says; offline the founder can. */
const mayCommand = (s: GameState, view: SurgeView | null, online: boolean) => (online ? !!view?.canCommand : Su.canCommand(s));
const covPts = (s: GameState, view: SurgeView | null, online: boolean) => (online ? Math.max(view?.covPts ?? 0, Su.covPoints(s)) : Su.covPoints(s));

function statusBar(s: GameState, view: SurgeView | null, online: boolean): string {
  const su = Su.surge(s), left = Su.defensesLeft(s);
  return `<div class="sd-stats">
    <span class="sd-st${left ? '' : ' out'}" data-act="tip" data-v="Defenses Left: after two breaches the waves pass your Dome by">${SHIELD}<small>Defenses Left</small><b>${left}/${Su.BYPASS_AFTER}</b></span>
    <span class="sd-st" data-act="tip" data-v="Covenant Points">${TROPHY}<small>Covenant Pts</small><b>${fmtNum(covPts(s, view, online))}</b></span>
    <span class="sd-st" data-act="tip" data-v="Personal Points">${USER}<small>Personal Pts</small><b>${fmtNum(su.merits)}</b></span></div>`;
}

function startRow(s: GameState, view: SurgeView | null, online: boolean): string {
  const ev = Su.surge(s).event!, ph = Su.phase(s);
  if (ph !== 'scheduled') return '';
  const can = mayCommand(s, view, online) && !!ev.auto;
  return `<div class="sd-sched"><span class="grow">Starts in <b data-until="${ev.startAt}">${fmtTime((ev.startAt - s.now) / 1000)}</b><small>${hhmm(ev.startAt)} UTC · ${ev.auto ? 'default' : `set by ${esc(ev.by)}`}</small></span>
    ${can ? '<button class="btn sm glow" data-act="stormsched">SCHEDULE</button>' : ev.auto ? '' : '<span class="tag">LOCKED</span>'}</div>`;
}

function waveCard(s: GameState): string {
  const su = Su.surge(s), ph = Su.phase(s), w = Su.nextWave(s), warm = Su.heatMult(s) >= 1;
  const heat = `<button class="sd-heat${warm ? ' warm' : ''}" data-act="thermal" title="${warm ? 'Heat covers demand: +10% defense' : 'Heat below demand: 85% defense'}">${warm ? WARM : COLD}<b>${warm ? '+10%' : '-15%'}</b></button>`;
  if (ph === 'ended' || !w) return '';
  const d = Su.waveDef(su.event!, w), hitsDome = !d.leviathan || su.top;
  const def = Math.round(Su.domeDefense(s, w)), atk = Su.wavePower(s, w), ok = def >= atk;
  const vs = su.bypass ? '<small>Bypassed: reinforce teammates</small>' : !hitsDome ? `<small class="sd-bas">${BASTION_ICON}Strikes the top Domes and the Abyssal Bastion</small>`
    : `<span class="sd-vs${ok ? ' ok' : ' risk'}">${SHIELD}<b>${fmtNum(def)}</b><i>vs</i><b>${fmtNum(atk)}</b></span>`;
  return `<div class="sd-wave${d.apex ? ' elite' : ''}"><span class="sd-wn${d.apex ? ' elite' : ''}">${d.apex ? ELITE_ICON : w}</span><span class="grow"><b>${esc(d.name)}</b>${d.mutation ? `<small>${esc(d.mutation.name)}</small>` : ''}${vs}</span>
    <b class="sd-eta" data-until="${d.at}">${fmtTime((d.at - s.now) / 1000)}</b>${heat}</div>`;
}

function track(s: GameState): string {
  const su = Su.surge(s), next = Su.nextWave(s);
  return `<div class="sg-tl" role="list">${Array.from({ length: Su.WAVES }, (_, i) => {
    const w = i + 1, d = Su.waveDef(su.event!, w), done = w <= su.settled;
    return `<i class="${['sg-pip', d.apex ? 'apex' : '', done ? 'done' : '', w === next ? 'next' : ''].filter(Boolean).join(' ')}" role="listitem" title="${esc(d.name)}">${w}</i>`;
  }).join('')}</div>`;
}

function milestones(s: GameState, view: SurgeView | null, online: boolean): string {
  const group = (kind: Su.MilestoneKind, icon: string, label: string, pts: number) => `<div class="ms-h sd-mh">${icon}<b>${label}</b><small>${fmtNum(pts)}</small></div>
    <div class="crows">${Su.milestoneTiers(kind).map((need, i) => {
      const claimed = Su.milestoneClaimed(s, kind, i), ready = !claimed && pts >= need;
      return tierRow(fmtNum(need), (pts / need) * 100, Su.milestoneReward(kind, i), claimed ? 'claimed' : ready ? 'ready' : 'locked', 'surgemilestone', `data-v="${kind}" data-i="${i}"`);
    }).join('')}</div>`;
  return group('p', USER, 'Personal', Su.surge(s).merits) + group('c', TROPHY, 'Covenant', covPts(s, view, online));
}

/** After the last wave: how your Dome and the Bastion fared, and where you placed in the Covenant. */
function results(s: GameState, view: SurgeView | null, online: boolean): string {
  const su = Su.surge(s);
  const list = mates(s, view, online), rank = list.findIndex((m) => m.you) + 1;
  return `<div class="sd-res"><b class="sd-res-t">Storm defense over</b>
    <div class="sd-res-g">
      <span>${SHIELD}<b>${su.held}</b><small>Held</small></span>
      <span>${ELITE_ICON}<b>${su.breached}</b><small>Breached</small></span>
      <span>${BASTION_ICON}<b>${su.citadelHeld}/${Su.ELITE_WAVES.length}</b><small>Bastion</small></span>
      <span>${TROPHY}<b>${rank ? `#${rank}` : '—'}</b><small>of ${list.length}</small></span>
    </div></div>`;
}

/** The Events-tab view of the storm defense, and its sticky CLAIM ALL footer. */
export function stormDefenseView(s: GameState, view: SurgeView | null, online: boolean, until: number): { body: string; footer: string } {
  const su = Su.surge(s), ph = Su.phase(s), ev = su.event;
  const live = ph === 'live', w = Su.nextWave(s);
  const wave = `Wave ${Math.max(1, w || Su.WAVES)}/${Su.WAVES}`;
  const head = evHead({ title: 'ABYSSAL PRESSURE STORM', live, tag: live ? 'LIVE' : ph === 'ended' ? 'ENDED' : 'SOON',
    until: ev ? (live ? Su.eventEnd(ev) : ph === 'scheduled' ? ev.startAt : until) : until, now: s.now, label: live ? `<b class="sd-wv">${wave}</b> · Ends in` : ph === 'scheduled' ? 'Starts in' : 'Window ends', info: 'storm',
    icon: STORM_ICON, bg: sprite('ev/storm') });
  if (!inCovenant(s) && !s.pact) return { body: `${head}<div class="sd-join"><p>${SHIELD} Covenant defense: 20 waves, every member's Dome.</p><button class="btn glow" data-act="tab" data-v="covenant">FIND A COVENANT</button></div>`, footer: '' };
  if (!ev) return { body: `${head}<p class="meta sd-wait">The defense appears a day before the storm.</p>`, footer: '' };
  const left = Su.dispatchesLeft(s), canSend = (ph === 'live' || ph === 'scheduled') && left > 0;
  const acts = `<div class="ev-acts sd-acts"><button class="btn${canSend ? ' glow' : ' ghost'}" data-act="stormhelp" ${ph === 'ended' ? 'disabled' : ''}>REINFORCE ${left}/${Su.MAX_DISPATCHES}</button>
    <button class="btn ghost sd-cells" data-act="storm" title="Storm front and Core Overdrive"><img src="${uiSprite('cons_core_fuel_cell')}" alt="" draggable="false">${stormOf(s).fuelCells}</button></div>`;
  const n = Su.claimableCount(s);
  const footer = n ? `<button class="btn glow claim-all" data-act="surgeclaimall">CLAIM ALL · ${n}</button>` : '';
  const over = ph === 'ended' || (ph === 'live' && !w);
  return { body: `${head}${over ? results(s, view, online) : statusBar(s, view, online)}${startRow(s, view, online)}${ph === 'live' && w ? track(s) : ''}${waveCard(s)}${over ? '' : acts}${milestones(s, view, online)}`, footer };
}

/** The time picker: whole hours inside the storm window (and "Now"), for the Commander or an officer. */
export function stormSchedModal(s: GameState): string {
  const r = Su.scheduleRange(s.now);
  const opts: number[] = [];
  if (r.from <= r.to && s.now >= r.slot.startAt) opts.push(s.now);
  for (let t = Math.ceil(r.from / 3_600_000) * 3_600_000; t <= r.to; t += 3_600_000) if (t > s.now + 60_000) opts.push(t);
  const def = Su.surge(s).event?.startAt;
  return `<div class="info-sheet sd-pick"><h2>Schedule the storm defense</h2><p class="meta">Locks in once for the whole Covenant. 20 waves, 40 minutes.</p>
    <div class="sd-times">${opts.map((t) => `<button class="btn sm${t === def ? ' glow' : ' ghost'}" data-act="surgestart" data-v="${t}">${t === s.now ? 'NOW' : `${hhmm(t)}`}</button>`).join('') || '<p class="meta">The window has closed.</p>'}</div>
    <p class="meta">Times in UTC.</p></div>`;
}

function mates(s: GameState, view: SurgeView | null, online: boolean) {
  if (online) return (view?.members ?? []).map((m) => ({ ...m }));
  const su = Su.surge(s), next = Su.nextWave(s) || 1;
  const posted = new Set(su.reinforce.filter((r) => r.to >= next).map((r) => r.target));
  const merits = new Map(Su.rosterMerits(s).map((r) => [r.id, r.merits]));
  return [{ id: 'you', name: s.commander, power: totalPower(s), merits: su.merits, bypass: su.bypass, guarded: false, you: true },
    ...covMembers(s, totalPower(s)).map((m) => ({ id: m.id, name: m.name, power: m.power, merits: merits.get(m.id) ?? 0, bypass: false, guarded: posted.has(m.id), you: false }))]
    .sort((a, b) => b.merits - a.merits || b.power - a.power);
}

/** Reinforce a teammate: one row per member with Sentinel / Rally buttons. */
export function stormHelpModal(s: GameState, view: SurgeView | null, online: boolean): string {
  const left = Su.dispatchesLeft(s), ph = Su.phase(s), open = ph === 'live' || ph === 'scheduled';
  const rows = mates(s, view, online).slice(0, 30).map((m, i) => `<div class="sg-mate${m.you ? ' you' : ''}"><span class="sg-rank">${i + 1}</span>
    <span class="grow"><b>${esc(m.name)}</b><small>${fmtNum(m.power)}${m.bypass ? ' · bypassed' : ''}</small></span><span class="sg-merits">${fmtNum(m.merits)}</span>
    ${m.you ? '<span class="meta">You</span>' : m.guarded ? '<span class="sg-guard">✓</span>' : open && left > 0
      ? `<span class="sg-send"><button class="btn sm" data-act="surgehelp" data-v="${esc(m.id)}|sentinel" title="Sentinel: ${Math.round(Su.SUB_SHARE.sentinel * 100)}% of your home fleet">Sentinel</button><button class="btn sm ghost" data-act="surgehelp" data-v="${esc(m.id)}|rally" title="Rally: ${Math.round(Su.SUB_SHARE.rally * 100)}% of your home fleet">Rally</button></span>` : ''}</div>`).join('');
  return `<div class="info-sheet sd-help"><h2>Reinforce · ${left}/${Su.MAX_DISPATCHES}</h2><p class="meta">A submarine guards a teammate's Dome for ${Su.POST_WAVES} waves: 2× points each wave.</p>
    <div class="sg-mates">${rows || '<p class="meta">Loading your Covenant…</p>'}</div></div>`;
}
