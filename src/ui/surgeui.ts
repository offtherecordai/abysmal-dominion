/**
 * Benthic Surge on screen: the 20-wave timeline (Apex Mutator and Leviathan Breach waves marked), your Dome against
 * the next wave, the teammates you can reinforce, Containment Caches and the Covenant Sector Chest, and the wave log.
 * Rules in core/systems/covenantSurge.ts.
 */
import * as Su from '../core/systems/covenantSurge';
import type { SurgeEvent } from '../core/systems/state';
import { homePower, totalPower } from '../core/actions';
import { covMembers, inCovenant } from '../core/covenant';
import { fmtNum, fmtTime } from '../core/format';
import type { GameState } from '../core/state';
import { rewardCells } from './common';
import { esc } from './html';

export interface SurgeMemberView { id: string; name: string; power: number; role: string; merits: number; held: number; bypass: boolean; you: boolean; guarded: boolean }
/** Online: the Covenant's live standings from the server (null until loaded, or offline). */
export interface SurgeView { event: SurgeEvent | null; members: SurgeMemberView[]; canCommand: boolean }

export const sysHead = (title: string, sub: string) => `<header class="ex-head"><button class="hs2-back" data-act="xmode" data-v="hub" aria-label="Back">«</button>
  <div class="grow"><h2>${title}</h2><p class="sub">${sub}</p></div></header>`;
const DELAY_LABEL: Record<number, string> = { 0: 'Now', 15: '15 min', 60: '1 h', 180: '3 h', 720: '12 h' };

function timeline(s: GameState): string {
  const su = Su.surge(s), ev = su.event!;
  const next = Su.nextWave(s);
  return `<div class="sg-tl" role="list">${Array.from({ length: Su.WAVES }, (_, i) => {
    const w = i + 1, d = Su.waveDef(ev, w), done = w <= su.settled;
    const cls = ['sg-pip', d.apex ? 'apex' : '', d.leviathan ? 'lev' : '', done ? 'done' : '', w === next ? 'next' : ''].filter(Boolean).join(' ');
    return `<i class="${cls}" role="listitem" title="${esc(d.name)}${d.mutation ? ` · ${esc(d.mutation.name)}` : ''}">${w}</i>`;
  }).join('')}</div>
  <p class="meta sg-legend"><i class="sg-key apex"></i>Apex Mutator <i class="sg-key lev"></i>Leviathan Breach (Citadel)</p>`;
}

function domeCard(s: GameState): string {
  const su = Su.surge(s), ph = Su.phase(s), w = Su.nextWave(s);
  if (ph === 'ended' || !w) return `<div class="fe-card sg-dome"><div class="row"><b>Your Dome</b><span class="meta">${su.held} held · ${su.breached} breached</span></div>
    <p class="meta">The last wave has landed. Citadel: ${su.citadelHeld} held, ${su.citadelFell} fell.</p></div>`;
  const d = Su.waveDef(su.event!, w);
  const def = Math.round(Su.domeDefense(s, w)), atk = Su.wavePower(s, w), ok = def >= atk;
  const pct = Math.max(4, Math.min(100, Math.round((def / Math.max(1, atk)) * 50)));
  return `<div class="fe-card sg-dome${ok ? ' ok' : ' risk'}"><div class="row"><b>Next: ${esc(d.name)}</b><span class="fe-eta" data-until="${d.at}">${fmtTime((d.at - s.now) / 1000)}</span></div>
    ${d.mutation ? `<p class="sg-mut">${esc(d.mutation.name)}: ${esc(d.mutation.text)}</p>` : ''}
    ${d.leviathan && w !== Su.WAVES ? '<p class="meta">This breach strikes the Covenant Citadel, not your Dome.</p>'
      : su.bypass ? '<p class="meta">Two breaches in a row: the waves now pass your Dome by. Reinforce your teammates for double merits.</p>'
      : `<div class="sg-vs"><span>Defense <b>${fmtNum(def)}</b></span><span>Wave <b>${fmtNum(atk)}</b></span></div><div class="bar sg-bar"><div style="width:${pct}%"></div></div>
         <p class="meta">${ok ? 'Holding: +' + Su.waveMerits(w) + ' Defense Merits when it lands' : 'At risk: keep crews home or ask a teammate for a Sentinel'} · home fleet ${fmtNum(homePower(s))}</p>`}
    ${su.incoming.length ? `<p class="meta sg-help">Guarded by ${su.incoming.map((r) => `${esc(r.name)} (${r.sub === 'sentinel' ? 'Sentinel' : 'Rally'}, waves ${r.first}-${r.last})`).join(', ')}</p>` : ''}</div>`;
}

function mates(s: GameState, view: SurgeView | null, online: boolean): { id: string; name: string; power: number; merits: number; bypass: boolean; guarded: boolean; you: boolean }[] {
  if (online) return (view?.members ?? []).map((m) => ({ ...m }));
  const su = Su.surge(s), next = Su.nextWave(s) || 1;
  const posted = new Set(su.reinforce.filter((r) => r.to >= next).map((r) => r.target));
  const merits = new Map(Su.rosterMerits(s).map((r) => [r.id, r.merits]));
  return [{ id: 'you', name: s.commander, power: totalPower(s), merits: su.merits, bypass: su.bypass, guarded: false, you: true },
    ...covMembers(s, totalPower(s)).map((m) => ({ id: m.id, name: m.name, power: m.power, merits: merits.get(m.id) ?? 0, bypass: false, guarded: posted.has(m.id), you: false }))]
    .sort((a, b) => b.merits - a.merits || b.power - a.power);
}

function reinforcePanel(s: GameState, view: SurgeView | null, online: boolean): string {
  const left = Su.dispatchesLeft(s), live = Su.phase(s) === 'live' || Su.phase(s) === 'scheduled';
  const rows = mates(s, view, online).slice(0, 30).map((m, i) => `<div class="sg-mate${m.you ? ' you' : ''}"><span class="sg-rank">${i + 1}</span>
    <span class="grow"><b>${esc(m.name)}</b><small>${fmtNum(m.power)} power${m.bypass ? ' · bypassed' : ''}</small></span><span class="sg-merits">${fmtNum(m.merits)}</span>
    ${m.you ? '<span class="meta">You</span>' : m.guarded ? '<span class="sg-guard">Guarding</span>' : live && left > 0
      ? `<span class="sg-send"><button class="btn sm" data-act="surgehelp" data-v="${esc(m.id)}|sentinel" title="Sentinel: ${Math.round(Su.SUB_SHARE.sentinel * 100)}% of your home fleet">Sentinel</button><button class="btn sm ghost" data-act="surgehelp" data-v="${esc(m.id)}|rally" title="Rally: ${Math.round(Su.SUB_SHARE.rally * 100)}% of your home fleet">Rally</button></span>` : ''}</div>`).join('');
  return `<h3 class="fe-h">Reinforce teammates · ${left} of ${Su.MAX_DISPATCHES} submarines free</h3>
    <p class="meta">A posted submarine guards a teammate's Dome for ${Su.POST_WAVES} waves and earns 2× Defense Merits each wave.</p>
    <div class="sg-mates">${rows || '<p class="meta">Loading your Covenant…</p>'}</div>`;
}

function rewards(s: GameState): string {
  const su = Su.surge(s);
  const caches = Su.CACHE_TIERS.map((need, t) => {
    const got = su.caches.includes(t), can = !got && su.merits >= need;
    return `<div class="sg-cache${got ? ' got' : can ? ' ready' : ''}"><b>Containment Cache ${['I', 'II', 'III', 'IV'][t]}</b><small>${fmtNum(need)} Merits</small>
      ${got ? '<span class="meta">Claimed</span>' : `<button class="btn sm${can ? ' glow' : ''}" data-act="surgecache" data-v="${t}" ${can ? '' : 'disabled'}>Claim</button>`}</div>`;
  }).join('');
  const ended = Su.phase(s) === 'ended' && su.settled >= Su.WAVES;
  return `<h3 class="fe-h">Rewards</h3><div class="sg-caches">${caches}</div>
    <div class="fe-card sg-chest"><div class="row"><b>Covenant Sector Chest · Tier ${Su.chestTier(s)}</b>${su.chest ? '<span class="meta">Opened</span>' : `<button class="btn sm${ended ? ' glow' : ''}" data-act="surgechest" ${ended ? '' : 'disabled'}>Open</button>`}</div>
      ${rewardCells(Su.chestReward(s))}<p class="meta">Each Citadel stand raises the tier for the whole Covenant.</p></div>`;
}

function schedulePanel(s: GameState, view: SurgeView | null, online: boolean): string {
  const can = online ? !!view?.canCommand : true;
  const note = online ? (can ? 'As Commander or officer you can call the Surge.' : 'Only the Commander or an officer can call the Surge.')
    : Su.canCommand(s) ? 'You founded this Covenant: call the Surge when your crews are home.' : 'Your officers will answer a request and set the Surge at least 15 minutes out.';
  return `<div class="fe-card sg-sched"><div class="row"><b>Call a Benthic Surge</b><span class="meta">one a day</span></div>
    <p class="meta">20 waves, one every 2 minutes, over 45 minutes. ${note}</p>
    <div class="sg-delays">${Su.SCHEDULE_DELAYS.map((d) => `<button class="btn sm${d === 0 ? ' glow' : ' ghost'}" data-act="surgestart" data-v="${d}" ${can ? '' : 'disabled'}>${DELAY_LABEL[d]}</button>`).join('')}</div></div>`;
}

export function surgeScreen(s: GameState, view: SurgeView | null, online: boolean): string {
  if (!inCovenant(s) && !s.pact) return `<section class="ex-screen sg-screen">${sysHead('Benthic Surge', 'Covenant wave defense')}<div class="ex-body sg-body">
    <div class="fe-card"><p>The Surge is a Covenant event: teammates hold the line together against 20 waves of mutating raiders.</p><button class="btn glow" data-act="tab" data-v="covenant">Find a Covenant</button></div></div></section>`;
  const su = Su.surge(s), ph = Su.phase(s);
  let top = '';
  if (ph === 'none' || ph === 'ended') top = schedulePanel(s, view, online);
  if (ph === 'scheduled') top = `<div class="fe-card sg-sched"><div class="row"><b>Surge incoming</b><span class="fe-eta" data-until="${su.event!.startAt}">${fmtTime((su.event!.startAt - s.now) / 1000)}</span></div>
    <p class="meta">Called by ${esc(su.event!.by)}. The fissures open in ${fmtTime((su.event!.startAt - s.now) / 1000)}: bring your crews home and post submarines on teammates' Domes.</p></div>`;
  const live = su.event ? `<div class="fe-card sg-head"><div class="row"><b>${ph === 'ended' ? 'Surge over' : 'Wave ' + Math.max(1, Su.nextWave(s)) + ' of ' + Su.WAVES}</b><span class="sg-total">${fmtNum(su.merits)} <small>Merits</small></span></div>${timeline(s)}</div>${domeCard(s)}` : '';
  const log = su.log.length ? `<h3 class="fe-h">Wave log</h3><div class="sg-log">${su.log.slice(0, 12).map((l) => `<p class="${l.good ? 'good' : 'bad'}"><b>${l.wave}</b>${esc(l.text)}</p>`).join('')}</div>` : '';
  return `<section class="ex-screen sg-screen">${sysHead('Benthic Surge', ph === 'live' ? 'The fissures are open' : ph === 'scheduled' ? 'Waves on the way' : 'Covenant wave defense')}
    <div class="ex-body sg-body">${top}${live}${su.event ? reinforcePanel(s, view, online) + rewards(s) : ''}${log}</div></section>`;
}
