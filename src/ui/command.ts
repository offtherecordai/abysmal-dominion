/**
 * Fleet command on the Trench Map: the march composer (up to 3 heroes plus a submarine composition),
 * resource node sheets for dredging, and readable combat reports.
 */
import { SURGE_NODE, SURGE_NODE_NAME, isSurgeNode } from '../core/storm';
import { linkCoords } from './coords';
import { nameplateHtml } from './profile';
import { HEROES } from '../data/heroes';
import { RESOURCES } from '../data/resources';
import { TROOPS, TROOP_CLASSES, squadCargo, squadSize, type Squad } from '../data/troops';
import * as A from '../core/actions';
import * as E from '../core/economy';
import { fmtNum, fmtTime } from '../core/format';
import { heroPower, isRecruited } from '../core/heroes';
import { NODE_NAME, NODE_RES, gatherRate, nodeById, nodeMarch, nodeTile, occupantAt, type ResourceNode } from '../core/gather';
import type { CombatReport } from '../core/reports';
import type { GameState } from '../core/state';
import { travelSeconds } from '../core/world';
import { CLASS_COLOR, RARITY_COLOR, heroPortrait, nodeSvg, subSvg, surgeNodeArt } from './art';
import { esc } from './html';
import { chips } from './common';
import { watchable } from './battlestate';
import { hangarHtml, kcFolded, killCamHtml, timelineHtml } from './killcam';

export interface ComposerUi { march: Squad; marchHeroes: string[] }
export interface ComposerOpts {
  act: string; target: string; reason?: string;
  /** Searchlight Charge the launch costs. */
  charge?: number;
  /** Raw one-way travel seconds before speed bonuses (omit to hide travel). */
  travel?: number;
  /** Launch button text. */
  label?: string;
  /** Rally launches need at least one Goliath. */
  rally?: boolean;
  /** Dredging: show the cargo haul and time at the pocket. */
  node?: ResourceNode;
  /** Known power of the defender: adds a forecast line (omit when it is unknown, e.g. an unscouted dome). */
  enemyPower?: number;
}
/**
 * A plain-words forecast from the two power figures. It is a guide, not a promise: the battle itself also turns
 * on class counters. The first band matches core/tick.ts EASY_HUNT_RATIO (no hulls sink).
 */
export function forecast(mine: number, theirs: number): { cls: string; text: string } {
  const k = theirs > 0 ? mine / theirs : 9;
  if (k >= 2) return { cls: 'great', text: 'Overwhelming: an easy win, damaged subs only' };
  if (k >= 1.25) return { cls: 'good', text: 'Favourable: likely win, light losses' };
  if (k >= 0.9) return { cls: 'even', text: 'Even fight: could go either way, heavy losses' };
  return { cls: 'bad', text: 'Outmatched: likely defeat. Add subs or heroes' };
}

/** The squad the sliders ask for, clamped to the subs docked at home. */
export const clampSquad = (s: GameState, q: Partial<Squad>): Squad => {
  const out = { ironclad: 0, rifleman: 0, sapper: 0, rally: 0 } as Squad;
  for (const c of TROOP_CLASSES) out[c] = Math.max(0, Math.min(Math.floor(q[c] ?? 0), s.troops[c] ?? 0));
  return out;
};
/** Picked heroes that are still recruited and in port. */
export const fleetHeroes = (s: GameState, ids: string[]) => ids.filter((id) => isRecruited(s.heroes[id]) && !A.heroBusy(s, id)).slice(0, 3);

export function marchComposer(s: GameState, ui: ComposerUi, o: ComposerOpts): string {
  const q = clampSquad(s, ui.march), heroes = fleetHeroes(s, ui.marchHeroes);
  const cap = A.marchCapacity(s, heroes, q), n = squadSize(q);
  const roster = HEROES.filter((h) => isRecruited(s.heroes[h.id])).sort((a, b) => heroPower(s.heroes[b.id]!) - heroPower(s.heroes[a.id]!));
  const heroChips = roster.map((h) => {
    const i = heroes.indexOf(h.id), busy = A.heroBusy(s, h.id);
    return `<button class="mc-hero${i >= 0 ? ' on' : ''}${busy ? ' busy' : ''}" style="--rc:${RARITY_COLOR[h.rarity]}" data-act="marchhero" data-v="${h.id}" ${busy ? 'disabled' : ''} title="${esc(h.name)}${busy ? ' · at sea' : ''}">
      ${heroPortrait(h.id, 'mc-img')}<small class="mc-hname">${esc(h.name.replace(/ ".*"/, '').split(' ').filter((w) => !/^(Lord|Lady|Captain|Dr\.?|Sir|Admiral|Commander)$/.test(w))[0] ?? h.name)}</small>${i >= 0 ? `<i class="mc-ord">${i === 0 ? 'Lead' : i + 1}</i>` : ''}${busy ? '<i class="mc-busy">At sea</i>' : ''}</button>`;
  }).join('') || '<span class="meta">No heroes recruited yet</span>';
  const sliders = TROOP_CLASSES.map((c) => `<div class="mc-row" style="--sc:${CLASS_COLOR[c]}">${subSvg(c, 'mc-sub')}<span class="mc-name">${esc(TROOPS[c].short)}</span>
      <input type="range" min="0" max="${s.troops[c]}" value="${q[c]}" data-input="march" data-v="${c}" ${s.troops[c] ? '' : 'disabled'} aria-label="${esc(TROOPS[c].name)}"><b>${fmtNum(q[c])}</b></div>`).join('');
  const travel = o.travel != null ? E.marchTravel(s, o.travel, q, heroes) : null;
  const over = n > cap, noRally = o.rally && q.rally < 1;
  const chargeShort = (o.charge ?? 0) > s.charge;
  const reason = o.reason ?? (n <= 0 ? 'Add some subs to the fleet' : over ? `Over capacity: ${n}/${cap}` : noRally ? 'A Kraken rally needs at least 1 Goliath' : chargeShort ? `Needs ${o.charge} Searchlight Charge` : '');
  let gather = '';
  if (o.node) {
    const plan = A.gatherPlan(s, o.node.id, q, heroes);
    if (plan) gather = `<span><small>Haul</small><b>${fmtNum(plan.amount)} ${RESOURCES[NODE_RES[o.node.kind]].short}</b></span><span><small>Dredging</small><b>${fmtTime(plan.seconds)}</b></span>`;
  }
  const fc = o.enemyPower != null && n > 0 ? forecast(A.fleetPower(s, q, heroes), o.enemyPower) : null;
  return `<div class="mc">
    <div class="mc-heroes"><span class="mc-lbl">Heroes <small>${heroes.length}/3 · the Lead gives full bonuses, the other two give half</small></span><div class="mc-hlist">${heroChips}</div></div>
    <div class="mc-subs">${sliders}</div>
    <div class="mc-sum"><span><small>Fleet</small><b class="${over ? 'bad' : ''}">${fmtNum(n)}/${fmtNum(cap)}</b></span><span><small>Power</small><b>${fmtNum(A.fleetPower(s, q, heroes))}</b></span>
      ${o.node ? gather : `<span><small>Cargo</small><b>${fmtNum(squadCargo(q))}</b></span>`}${travel != null ? `<span><small>Travel</small><b>${fmtTime(travel)}</b></span>` : ''}
      ${o.charge ? `<span><small>Charge</small><b class="${chargeShort ? 'bad' : ''}">⚡${o.charge}</b></span>` : ''}</div>
    <div class="mc-acts"><button class="btn sm ghost" data-act="marchauto" data-v="${o.rally ? 'rally' : ''}">Auto-fill</button>
      <button class="btn mc-go" data-act="${o.act}" data-v="${esc(o.target)}" ${reason ? 'disabled' : ''}>${esc(o.label ?? 'Launch')}</button></div>
    ${fc ? `<div class="mc-fc ${fc.cls}"><small>Forecast</small><span>${fc.text}</span></div>` : ''}
    ${reason ? `<div class="reason">${esc(reason)}</div>` : ''}</div>`;
}

// ---------------- Strata Pockets (saves call them nodes) ----------------
/** Live "Dredging lifted / hold · yield/hr" line, ticked by the map's animation loop (ui/seamap.ts cargoText). */
const liveCargo = (from: number, perMs: number, total: number, now: number) => `<b class="crew-cargo" data-a="${from}" data-r="${perMs}" data-t="${total}">Dredging ${fmtNum(Math.floor(Math.max(0, Math.min(total, (now - from) * perMs))))} / ${fmtNum(total)} · ${fmtNum(Math.round(perMs * 3_600_000))}/hr</b>`;

export function nodeDetail(s: GameState, ui: ComposerUi, id: string): string {
  const n = nodeById(s, id); if (!n) return '<div class="card"><p class="meta">That Strata Pocket has drifted out of range.</p></div>';
  const t = nodeTile(s, n), res = NODE_RES[n.kind];
  // Your squad bound for, anchored on, or just leaving this pocket.
  const m = s.marches.find((x) => x.gather?.nodeId === n.id && x.returnAt > s.now) ?? s.marches.find((x) => x.target.type === 'node' && x.target.id === n.id && x.returnAt > s.now);
  const occ = m && s.now >= m.arriveAt ? null : occupantAt(s, n);
  const pct = Math.round((n.amount / Math.max(1, n.max)) * 100), surge = isSurgeNode(s, n);
  const rate = gatherRate(n.level, n.kind) * (1 + E.gatherBonus(s, fleetHeroes(s, ui.marchHeroes)) / 100) * (surge ? 1 + SURGE_NODE.speedPct / 100 : 1);
  const tag = (x: string) => (x ? `[${esc(x)}] ` : '');
  let action = '';
  if (m) {
    const hold = m.holdUntil ?? m.arriveAt, anchored = !!m.gather && s.now >= m.arriveAt && s.now < hold;
    const phase = s.now < m.arriveAt ? (occ?.side === 'rival' ? 'Contest en route' : 'En route') : anchored ? 'Dredging' : 'Returning';
    const until = s.now < m.arriveAt ? m.arriveAt : anchored ? hold : m.returnAt;
    const cargo = anchored && m.gather ? liveCargo(m.arriveAt, m.gather.amount / Math.max(1, hold - m.arriveAt), m.gather.amount, s.now) : `<b>${fmtNum(m.gather?.amount ?? 0)} ${RESOURCES[res].short} in the holds</b>`;
    action = `<div class="nd-run s-you"><div class="row"><span class="nd-owner"><i class="nd-dot"></i>${tag(s.covenant?.id ? s.covenant.tag : '')}${esc(s.commander)} · ${phase}</span><span data-until="${until}">${fmtTime((until - s.now) / 1000)}</span></div>
      <div class="fl-bar"><div data-bar="${m.departAt},${m.returnAt}" style="width:0%"></div></div><small>${cargo} · ${fmtNum(squadSize(m.squad))} submarines</small>
      ${A.canRecall(s, m) ? `<button class="btn nd-recall" data-act="recall" data-v="${esc(m.id)}">Recall Sub</button>` : ''}
      <p class="meta">One squad per Strata Pocket: this one is yours${anchored ? '' : ' while your squad holds the course'}.</p></div>`;
  } else if (occ?.side === 'ally') {
    action = `<div class="nd-run s-ally"><div class="row"><span class="nd-owner"><i class="nd-dot"></i>${tag(occ.tag)}${esc(occ.name)}</span><span>⚔ ${fmtNum(occ.power)}</span></div>
      <small>${liveCargo(occ.from, occ.rate / 1000, Math.min(n.amount, Math.floor(squadCargo(occ.squad))), s.now)}</small>
      <button class="btn nd-blocked" disabled>Occupied by Covenant ally</button>
      <p class="meta">A member of your Covenant is dredging here. It frees up when they lift anchor <b data-until="${occ.until}">${fmtTime((occ.until - s.now) / 1000)}</b>.</p></div>`;
  } else if (occ) {
    action = `<div class="nd-run s-rival"><div class="row"><span class="nd-owner"><i class="nd-dot"></i>${tag(occ.tag)}${esc(occ.name)} · Rival occupant</span><span>⚔ ${fmtNum(occ.power)}</span></div>
      <small>${liveCargo(occ.from, occ.rate / 1000, Math.min(n.amount, Math.floor(squadCargo(occ.squad))), s.now)}</small>
      <p class="meta">Contest the pocket: your squad fights theirs when it arrives. Win and they retreat with their cargo while you take over; lose and your squad sails home empty.</p></div>
      ${n.amount > 0 ? marchComposer(s, ui, { act: 'gather', target: n.id, travel: t ? travelSeconds(s.world, t) : 0, label: 'Contest / Attack', node: n, enemyPower: occ.power }) : ''}`;
  } else if (n.amount > 0) {
    action = marchComposer(s, ui, { act: 'gather', target: n.id, travel: t ? travelSeconds(s.world, t) : 0, label: 'Dredge', node: n });
  }
  return `<div class="nd k-${n.kind}">
    <div class="nd-head"><span class="nd-art">${surge ? surgeNodeArt(n.kind as 'gas' | 'kelp') : nodeSvg(n.kind)}</span><div class="grow"><h3>${surge ? SURGE_NODE_NAME[n.kind as 'gas' | 'kelp'] : esc(NODE_NAME[n.kind])}</h3><div class="meta">Lv ${n.level} · ${esc(RESOURCES[res].name)}${surge ? ` · +${SURGE_NODE.yieldPct}% yield` : ''} · ${fmtNum(Math.round(rate * 3600))}/hr</div></div></div>
    <div class="nd-fill"><div class="row"><span>${n.amount > 0 ? 'Reserves' : `Refills in <b data-until="${n.respawnAt}">${fmtTime((n.respawnAt - s.now) / 1000)}</b>`}</span><b>${fmtNum(n.amount)} / ${fmtNum(n.max)}</b></div><div class="fl-bar"><div style="width:${pct}%"></div></div></div>
    <p class="meta">No Searchlight Charge. Divers carry the most cargo; Deep Harvest doctrine, Dredge Hydraulics and hero dredging skills speed it up.${n.kind === 'ore' && n.level >= 4 ? ' Lv 4+ Ore Strata Pockets also yield Abyssal Alloy.' : ''}</p>
    ${action}</div>`;
}

/** The Strata Pockets panel: every pocket, nearest first, with who holds it. */
export function nodeList(s: GameState): string {
  const nodes = [...(s.gather?.nodes ?? [])].map((n) => ({ n, d: (() => { const t = nodeTile(s, n); return t ? travelSeconds(s.world, t) : 0; })() })).sort((a, b) => a.d - b.d);
  return `<div class="nl">${nodes.map(({ n, d }) => {
    const m = nodeMarch(s, n), occ = m ? null : occupantAt(s, n);
    const tag = m ? '<span class="nl-tag s-you">Dredging</span>' : occ?.side === 'ally' ? '<span class="nl-tag s-ally">Covenant ally</span>' : occ ? `<span class="nl-tag s-rival">[${esc(occ.tag)}] Occupied</span>` : '';
    return `<button class="nl-row k-${n.kind}${n.amount <= 0 ? ' drained' : ''}" data-act="locatenode" data-v="${n.id}"><span class="nl-art">${nodeSvg(n.kind)}</span>
      <span class="grow"><b>Lv ${n.level} ${esc(NODE_NAME[n.kind])}</b><small>${n.amount > 0 ? `${fmtNum(n.amount)} ${RESOURCES[NODE_RES[n.kind]].short}` : 'Drained'} · ${fmtTime(E.marchTravel(s, d))} away</small></span>
      ${tag}</button>`;
  }).join('')}</div>`;
}

// ---------------- Combat reports ----------------
const KIND_ICON: Record<string, string> = { hunt: '🎯', rally: '🐙', assault: '⚔', intel: '📡', sublevel: '🧭', raid: '🗡', bounty: '🎯', crucible: '🏟', gather: '⛏', defense: '⚓' };
const ago = (s: GameState, at: number) => { const m = Math.floor((s.now - at) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`; };

export function reportsList(s: GameState): string {
  const rs = s.reports ?? [];
  return `<div class="rp"><h2>Combat Reports</h2><p class="sub">Your last ${rs.length} battles. Damaged subs dock at the Trench Medbay for repair.</p>
    <div class="rp-list">${rs.map((r) => `<button class="rp-row ${r.won ? 'win' : 'loss'}${r.read ? '' : ' unread'}" data-act="reportview" data-v="${r.id}">
      <span class="rp-ico" aria-hidden="true">${KIND_ICON[r.kind] ?? '⚔'}</span><span class="grow"><b>${esc(r.title)}</b><small>${r.won ? 'Victory' : 'Defeat'} · ${ago(s, r.at)}${squadSize(r.damaged) ? ` · ${fmtNum(squadSize(r.damaged))} damaged` : ''}${squadSize(r.lost) ? ` · ${fmtNum(squadSize(r.lost))} lost` : ''}</small></span>
      <span class="rp-res">${r.won ? 'WIN' : 'LOSS'}</span></button>`).join('') || '<p class="meta">No battles yet. Hunt a Leviathan or push the Sub-Levels.</p>'}</div></div>`;
}

/**
 * The Battle Log for one battle: the verdict, the Kill Cam with its fleet status and target gauge, the Hangar Bay, the
 * Tactical Timeline (tap a row to replay it), then the ledger of both fleets and the spoils.
 */
export function reportView(s: GameState, r: CombatReport): string {
  const b = r.battle;
  const fleetRow = (label: string, start: Squad, end: Squad, dmg?: Squad, lost?: Squad) => TROOP_CLASSES.filter((c) => (start[c] ?? 0) > 0).map((c) => `<tr style="--sc:${CLASS_COLOR[c]}"><td>${subSvg(c, 'rv-sub')}<span>${esc(TROOPS[c].short)}</span></td><td>${fmtNum(start[c])}</td><td>${fmtNum(end[c] ?? 0)}</td>${dmg ? `<td class="dm">${dmg[c] ? fmtNum(dmg[c]) : '–'}</td><td class="ls">${lost?.[c] ? fmtNum(lost[c]) : '–'}</td>` : `<td class="ls">${fmtNum(Math.max(0, start[c] - (end[c] ?? 0)))}</td><td></td>`}</tr>`).join('') || `<tr><td colspan="5" class="meta">${label}: none</td></tr>`;
  // Simulated battles (Sub-Level Push, Crucible) cost nothing: subs knocked out in the fight all return, so the row says so.
  const simRow = TROOP_CLASSES.filter((c) => (b.attackerStart[c] ?? 0) > 0).map((c) => `<tr style="--sc:${CLASS_COLOR[c]}"><td>${subSvg(c, 'rv-sub')}<span>${esc(TROOPS[c].short)}</span></td><td>${fmtNum(b.attackerStart[c])}</td><td class="dm">${fmtNum(Math.max(0, b.attackerStart[c] - (b.attackerEnd[c] ?? 0)))}</td><td>${fmtNum(b.attackerStart[c])}</td><td class="ls">0</td></tr>`).join('');
  const dmgN = squadSize(r.damaged), lostN = squadSize(r.lost);
  const watch = watchable(r) ? `<button class="kc-watch" data-act="watchbattle" data-v="${r.id}">▶ Full battle</button>` : '';
  const ledger = kcFolded('ledger');
  return `<div class="rv ${r.won ? 'win' : 'loss'}">
    <div class="rv-herald"><em>Battle Log</em><b>${r.won ? 'VICTORY' : 'DEFEAT'}</b><span>${linkCoords(r.title)}</span>${nameplateHtml(s, 'rv-plate')}<small>${ago(s, r.at)} · ${b.rounds.length} rounds${r.allies ? ` · ${r.allies} Covenant allies` : ''}</small></div>
    ${killCamHtml(r, watch)}
    ${hangarHtml(r)}
    ${timelineHtml(r)}
    <div class="rv-note">${r.noLosses ? 'Sub-Level battles are simulations: no troops are lost.' : dmgN || lostN ? `${dmgN ? `<b>${fmtNum(dmgN)}</b> wounded troops are at the Trench Medbay for repair. ` : ''}${lostN ? `<b>${fmtNum(lostN)}</b> lost (Medbay full or the line broke).` : ''} ${dmgN ? '<button class="btn sm" data-act="openmedbay">Open Medbay</button>' : ''}` : 'No troops wounded.'}</div>
    <section class="kc-sec${ledger ? ' shut' : ''}"><button class="kc-sech" data-act="kcfold" data-v="ledger" aria-expanded="${!ledger}"><b>Fleet Ledger</b><small>${fmtNum(b.attackerPower)} vs ${fmtNum(b.defenderPower)} power</small><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
      ${ledger ? '' : `<div class="rv-power"><span><small>Your fleet</small><b>${fmtNum(b.attackerPower)}</b></span><i>vs</i><span><small>Enemy</small><b>${fmtNum(b.defenderPower)}</b></span></div>
      <table class="rv-table"><thead>${r.noLosses ? '<tr><th>Your troops</th><th>Sent</th><th>Downed</th><th>Back</th><th>Lost</th></tr>' : '<tr><th>Your troops</th><th>Sent</th><th>Afloat</th><th>Damaged</th><th>Lost</th></tr>'}</thead><tbody>${r.noLosses ? simRow : fleetRow('Your troops', b.attackerStart, b.attackerEnd, r.damaged, r.lost)}</tbody></table>
      <table class="rv-table enemy"><thead><tr><th>Enemy</th><th>Start</th><th>Left</th><th>Lost</th><th></th></tr></thead><tbody>${fleetRow('Enemy', b.defenderStart, b.defenderEnd)}</tbody></table>`}</section>
    ${r.loot.length ? `<h3>Spoils</h3>${chips(r.loot)}` : ''}
    <button class="linkbtn mt" data-act="reports">‹ All reports</button></div>`;
}
