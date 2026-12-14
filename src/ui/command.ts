/**
 * Fleet command on the Trench Map: the march composer (up to 3 heroes plus a submarine composition),
 * resource node sheets for dredging, and readable combat reports.
 */
import { reportCard } from './mail';
import { SURGE_NODE, SURGE_NODE_NAME, isSurgeNode } from '../core/storm';
import { linkCoords } from './coords';
import { nameplateHtml } from './profile';
import { HEROES } from '../data/heroes';
import { RESOURCES } from '../data/resources';
import { TROOPS, TROOP_CLASSES, squadCargo, squadSize, type Squad } from '../data/troops';
import * as A from '../core/actions';
import * as E from '../core/economy';
import { dredgeLine, fmtNum, fmtTime } from '../core/format';
import { heroPower, isRecruited } from '../core/heroes';
import { NODE_NAME, NODE_RES, gatherRate, nodeById, nodeMarch, nodeTravel, occupantAt, type ResourceNode } from '../core/gather';
import type { CombatReport } from '../core/reports';
import type { GameState } from '../core/state';
import { CLASS_COLOR, RARITY_COLOR, heroPortrait, nodeSvg, subSvg, surgeNodeArt } from './art';
import { O2, esc, sprite } from './html';
import { BIOME_BY_ID, pocketBiome } from '../core/biomes';
import { nodePos } from '../core/mapgeo';
import { chips, marchUnlock } from './common';
import { badgeIcon } from './charter';
import { BADGE_BY_ID, myBadges, type BadgeStat } from '../core/covorder';
import { watchable } from './battlestate';
import { hangarHtml, kcFolded, killCamHtml, timelineHtml } from './killcam';
import { setBonus } from '../core/factions';
import { FACTION_BY_ID } from '../data/factions';
import { debrief } from '../core/debrief';
import { stanceRow } from './stance';

export interface ComposerUi { march: Squad; marchHeroes: string[] }
export interface ComposerOpts {
  act: string; target: string; reason?: string;
  /** Oxygen (O₂) the launch costs. */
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

/** −/+ step for a troop row: about a twentieth of what is docked, so a few taps cover the range. */
export const troopStep = (avail: number) => Math.max(1, Math.ceil(avail / 20));
/**
 * Equalize: the same number of each class (as far as each class allows), up to the fleet capacity.
 * Water-fills, so a class that runs out passes its share on to the others.
 */
export function equalSquad(s: GameState, cap: number, rallyNeed = 0): Squad {
  const out = { ironclad: 0, rifleman: 0, sapper: 0, rally: 0 } as Squad;
  let room = Math.max(0, cap);
  if (rallyNeed && s.troops.rally > 0) { out.rally = Math.min(rallyNeed, room); room -= out.rally; }
  let open = TROOP_CLASSES.filter((c) => s.troops[c] - out[c] > 0);
  while (room > 0 && open.length) {
    const share = Math.max(1, Math.floor(room / open.length));
    for (const c of open) { const add = Math.min(share, s.troops[c] - out[c], room); out[c] += add; room -= add; if (room <= 0) break; }
    open = open.filter((c) => s.troops[c] - out[c] > 0);
  }
  return out;
}
/** Badge stats that matter for a dispatch: dredging runs care about haul speed, everything else about the fight. */
const dispatchStats = (o: ComposerOpts): BadgeStat[] => (o.node && o.enemyPower == null ? ['march', 'dredge'] : o.rally ? ['march', 'attack', 'rally'] : ['march', 'attack']);
/** Your own active badges for this dispatch. Badges are Covenant business: you only ever see your own here. */
function badgePill(s: GameState, o: ComposerOpts): string {
  const stats = dispatchStats(o), mine = myBadges(s).filter((b) => stats.includes(BADGE_BY_ID[b].stat));
  if (!mine.length) return '';
  const tip = mine.map((b) => `${BADGE_BY_ID[b].name}: +${BADGE_BY_ID[b].pct}% ${BADGE_BY_ID[b].label}`).join(' · ');
  return `<span class="mc-badges" title="${esc(tip)}" aria-label="${esc(tip)}">${mine.map((b) => `${badgeIcon(b)}<b>+${BADGE_BY_ID[b].pct}%</b>`).join('')}</span>`;
}
const shortName = (name: string) => name.replace(/ ".*"/, '').split(' ').filter((w) => !/^(Lord|Lady|Captain|Dr\.?|Sir|Admiral|Commander)$/.test(w))[0] ?? name;

export function marchComposer(s: GameState, ui: ComposerUi, o: ComposerOpts): string {
  const q = clampSquad(s, ui.march), heroes = fleetHeroes(s, ui.marchHeroes);
  const cap = A.marchCapacity(s, heroes, q), n = squadSize(q);
  const roster = HEROES.filter((h) => isRecruited(s.heroes[h.id])).sort((a, b) => Number(!!s.favHeroes?.includes(b.id)) - Number(!!s.favHeroes?.includes(a.id)) || heroPower(s.heroes[b.id]!) - heroPower(s.heroes[a.id]!));
  // Three big slots, Lead first. Tap a filled slot to send that hero back to the bench.
  const slots = [0, 1, 2].map((i) => {
    const id = heroes[i], h = id ? HEROES.find((x) => x.id === id) : undefined;
    if (!h) return `<div class="mc-slot empty${i === 0 ? ' lead' : ''}"><span>+</span><small>${i === 0 ? 'Lead' : `Hero ${i + 1}`}</small></div>`;
    return `<button class="mc-slot${i === 0 ? ' lead' : ''}" style="--rc:${RARITY_COLOR[h.rarity]}" data-act="marchhero" data-v="${h.id}" title="${esc(h.name)}">
      ${heroPortrait(h.id, 'mc-simg')}<i class="mc-ord">${i === 0 ? 'Lead' : i + 1}</i><small class="mc-sname">${esc(shortName(h.name))}</small><em class="mc-x" aria-hidden="true">×</em></button>`;
  }).join('');
  const bench = roster.filter((h) => !heroes.includes(h.id)).map((h) => {
    const busy = A.heroBusy(s, h.id);
    return `<button class="mc-hero${busy ? ' busy' : ''}" style="--rc:${RARITY_COLOR[h.rarity]}" data-act="marchhero" data-v="${h.id}" ${busy || heroes.length >= 3 ? 'disabled' : ''} title="${esc(h.name)}${busy ? ' · at sea' : ''}">
      ${heroPortrait(h.id, 'mc-img')}<small class="mc-hname">${esc(shortName(h.name))}</small>${busy ? '<i class="mc-busy">At sea</i>' : ''}</button>`;
  }).join('');
  const rows = TROOP_CLASSES.map((c) => {
    const avail = s.troops[c], st = troopStep(avail), off = avail ? '' : ' disabled';
    return `<div class="mc-row" style="--sc:${CLASS_COLOR[c]}">${subSvg(c, 'mc-sub')}
      <div class="mc-rmid"><div class="mc-rtop"><span class="mc-name">${esc(TROOPS[c].short)}</span><span class="mc-cnt"><b>${fmtNum(q[c])}</b>/${fmtNum(avail)}</span></div>
        <input type="range" min="0" max="${avail}" value="${q[c]}" data-input="march" data-v="${c}"${off} aria-label="${esc(TROOPS[c].name)}"></div>
      <button class="mc-step" data-act="marchstep" data-v="${c}" data-p="-${st}" aria-label="Fewer ${esc(TROOPS[c].name)}"${q[c] > 0 ? '' : ' disabled'}>−</button>
      <button class="mc-step" data-act="marchstep" data-v="${c}" data-p="${st}" aria-label="More ${esc(TROOPS[c].name)}"${q[c] < avail ? '' : ' disabled'}>+</button></div>`;
  }).join('');
  const travel = o.travel != null ? E.marchTravel(s, o.travel, q, heroes) : null;
  const over = n > cap, noRally = o.rally && q.rally < 1;
  const chargeShort = (o.charge ?? 0) > s.charge;
  // March queues: active / open, and where to unlock more once they are all busy.
  const mSlots = A.marchSlots(s), mOut = A.marchesOut(s), qFull = mOut >= mSlots;
  const reason = o.reason ?? (qFull ? `All ${mSlots} march queues are busy` : n <= 0 ? 'Add some subs' : over ? `Over capacity: ${n}/${cap}` : noRally ? 'Needs at least 1 Goliath' : chargeShort ? `Needs ${o.charge} O₂` : '');
  let gather = '';
  if (o.node) {
    const plan = A.gatherPlan(s, o.node.id, q, heroes);
    if (plan) gather = `<span><small>Haul</small><b>${fmtNum(plan.amount)} ${RESOURCES[NODE_RES[o.node.kind]].short}</b></span><span><small>Dredging</small><b>${fmtTime(plan.seconds)}</b></span>`;
  }
  const power = A.fleetPower(s, q, heroes);
  const fc = o.enemyPower != null && n > 0 ? forecast(power, o.enemyPower) : null;
  const rally = o.rally ? 'rally' : '';
  const fs = setBonus(heroes), fsd = fs.faction ? FACTION_BY_ID[fs.faction] : null;
  const setLine = fsd ? `<div class="mc-set" style="--fc:${fsd.color}">${fsd.icon} <b>${esc(fsd.name.replace('The ', ''))} ${fs.size >= 3 ? 'full set' : 'set'}</b> ${[fs.attack && `+${fs.attack}% attack`, fs.defense && `+${fs.defense}% defence`, fs.hp && `+${fs.hp}% hull`, fs.march && `+${fs.march}% march`, fs.dredge && `+${fs.dredge}% Dredging`].filter(Boolean).join(' · ')}</div>` : '';
  return `<div class="mc">
    <div class="mc-slots">${slots}</div>${setLine}
    ${bench ? `<div class="mc-hlist">${bench}</div>` : roster.length ? '' : '<span class="meta">No heroes recruited yet</span>'}
    <div class="mc-presets"><button class="btn sm ghost" data-act="marchclear">Clear</button><button class="btn sm ghost" data-act="marchauto" data-v="${rally}">Auto-Fill</button><button class="btn sm ghost" data-act="marchequal" data-v="${rally}">Equalize</button></div>
    <div class="mc-forms">${[0, 1, 2].map((i) => { const f = s.formations?.[i]; return `<span class="mc-form${f ? ' set' : ''}"><button class="btn sm ghost" data-act="formload" data-v="${i}" ${f ? '' : 'disabled'} title="${f ? `${f.heroes.length} heroes · ${fmtNum(squadSize(f.squad))} subs` : 'Empty'}">F${i + 1}${f ? ` · ${fmtNum(squadSize(f.squad))}` : ''}</button><button class="mc-fsave" data-act="formsave" data-v="${i}" aria-label="Save this fleet as formation ${i + 1}">💾</button></span>`; }).join('')}</div>
    <div class="mc-subs">${rows}</div>
    <div class="mc-sum"><span><small>Queues</small><b class="${qFull ? 'bad' : ''}">${mOut}/${mSlots}</b></span><span><small>Fleet</small><b class="${over ? 'bad' : ''}">${fmtNum(n)}/${fmtNum(cap)}</b></span><span><small>Power</small><b>${fmtNum(power)}</b></span>
      ${o.node ? gather : `<span><small>Cargo</small><b>${fmtNum(squadCargo(q))}</b></span>`}
      ${o.charge ? `<span><small>O₂</small><b class="${chargeShort ? 'bad' : ''}">${O2}${o.charge}</b></span>` : ''}</div>
    ${fc ? `<div class="mc-fc ${fc.cls}"><small>Forecast</small><span>${fc.text}</span></div>` : ''}
    ${stanceRow(s, 'attack', true)}
    <div class="mc-acts"><button class="btn mc-go" data-act="${o.act}" data-v="${esc(o.target)}" ${reason ? 'disabled' : ''}><b>${esc(o.label ?? 'Launch')}</b>${travel != null ? `<small>⏱ ${fmtTime(travel)}</small>` : ''}</button>${badgePill(s, o)}</div>
    ${reason ? `<div class="reason">${esc(reason)}</div>` : ''}${qFull ? marchUnlock(s, mOut, mSlots, 'mc-unlock') : ''}</div>`;
}

// ---------------- Strata Pockets (saves call them nodes) ----------------
/** Live "Dredging lifted / hold · yield/hr" line, ticked by the map's animation loop (ui/seamap.ts cargoText). */
const liveCargo = (from: number, perMs: number, total: number, now: number) => `<b class="crew-cargo" data-a="${from}" data-r="${perMs}" data-t="${total}">${dredgeLine(from, perMs, total, now)}</b>`;

export function nodeDetail(s: GameState, ui: ComposerUi, id: string): string {
  const n = nodeById(s, id); if (!n) return '<div class="card"><p class="meta">That Strata Pocket has drifted out of range.</p></div>';
  const res = NODE_RES[n.kind];
  // Your squad bound for, anchored on, or just leaving this pocket.
  const m = s.marches.find((x) => x.gather?.nodeId === n.id && x.returnAt > s.now) ?? s.marches.find((x) => x.target.type === 'node' && x.target.id === n.id && x.returnAt > s.now);
  const occ = m && s.now >= m.arriveAt ? null : occupantAt(s, n);
  const pct = Math.round((n.amount / Math.max(1, n.max)) * 100), surge = isSurgeNode(s, n);
  const at = nodePos(s.world, n), biome = !surge && at ? pocketBiome(n.kind, at.x, at.y) : null;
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
</div>`;
  } else if (occ?.side === 'ally') {
    action = `<div class="nd-run s-ally"><div class="row"><span class="nd-owner"><i class="nd-dot"></i>${tag(occ.tag)}${esc(occ.name)}</span><span>⚔ ${fmtNum(occ.power)}</span></div>
      <small>${liveCargo(occ.from, occ.rate / 1000, Math.min(n.amount, Math.floor(squadCargo(occ.squad))), s.now)}</small>
      <button class="btn nd-blocked" disabled>Occupied by Covenant ally</button>
      <div class="nd-note">Frees up in <b data-until="${occ.until}">${fmtTime((occ.until - s.now) / 1000)}</b></div></div>`;
  } else if (occ) {
    action = `<div class="nd-run s-rival"><div class="row"><span class="nd-owner"><i class="nd-dot"></i><i class="npc-tag">NPC</i>${tag(occ.tag)}${esc(occ.name)} · Rival occupant</span><span>⚔ ${fmtNum(occ.power)}</span></div>
      <small>${liveCargo(occ.from, occ.rate / 1000, Math.min(n.amount, Math.floor(squadCargo(occ.squad))), s.now)}</small>
      <div class="nd-note">Win the fight on arrival to take the pocket.</div></div>
      ${n.amount > 0 ? marchComposer(s, ui, { act: 'gather', target: n.id, travel: nodeTravel(s, n), label: 'Contest / Attack', node: n, enemyPower: occ.power }) : ''}`;
  } else if (n.amount > 0) {
    action = marchComposer(s, ui, { act: 'gather', target: n.id, travel: nodeTravel(s, n), label: 'Dredge', node: n });
  }
  return `<div class="nd k-${n.kind}">
    <div class="nd-head"><span class="nd-art">${surge ? surgeNodeArt(n.kind as 'gas' | 'kelp') : biome ? `<img class="node-svg node-art" src="${sprite(`biomes/${biome}_node.webp`)}" alt="" draggable="false">` : nodeSvg(n.kind)}</span><div class="grow"><h3>${surge ? SURGE_NODE_NAME[n.kind as 'gas' | 'kelp'] : biome ? esc(BIOME_BY_ID[biome].nodeName) : esc(NODE_NAME[n.kind])}</h3><div class="meta">Lv ${n.level} · ${esc(RESOURCES[res].name)}${biome ? ` · ${esc(BIOME_BY_ID[biome].name)}` : ''}${surge ? ` · +${SURGE_NODE.yieldPct}% yield` : ''} · ${fmtNum(Math.round(rate * 3600))}/hr · Free</div></div></div>
    <div class="nd-fill"><div class="row"><span>${n.amount > 0 ? 'Reserves' : `Refills in <b data-until="${n.respawnAt}">${fmtTime((n.respawnAt - s.now) / 1000)}</b>`}</span><b>${fmtNum(n.amount)} / ${fmtNum(n.max)}</b></div><div class="fl-bar"><div style="width:${pct}%"></div></div></div>
    ${n.kind === 'ore' && n.level >= 4 ? '<div class="nd-note">+ Abyssal Alloy</div>' : ''}
    ${action}</div>`;
}

/** The Strata Pockets panel: every pocket, nearest first, with who holds it. */
export function nodeList(s: GameState): string {
  const nodes = [...(s.gather?.nodes ?? [])].map((n) => ({ n, d: nodeTravel(s, n) })).sort((a, b) => a.d - b.d);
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
/** Why it went that way, and what to change (core/debrief.ts). */
function debriefHtml(r: CombatReport): string {
  const d = debrief(r.battle, { fortified: r.kind === 'assault' || r.kind === 'rally' });
  return `<section class="rv-debrief ${r.won ? 'win' : 'loss'}"><b>${esc(d.verdict)}</b>
    <ul>${d.reasons.map((x) => `<li class="${x.good ? 'up' : 'down'}">${esc(x.text)}</li>`).join('')}</ul>
    ${d.tips.length ? `<div class="rv-tips">${d.tips.map((t) => `<p>💡 ${esc(t)}</p>`).join('')}</div>` : ''}
    <div class="rv-stats">${d.stats.map((x) => `<span><small>${esc(x.label)}</small><b>${esc(x.value)}</b></span>`).join('')}</div></section>`;
}
export function reportView(s: GameState, r: CombatReport): string {
  const b = r.battle;
  const fleetRow = (label: string, start: Squad, end: Squad, dmg?: Squad, lost?: Squad) => TROOP_CLASSES.filter((c) => (start[c] ?? 0) > 0).map((c) => `<tr style="--sc:${CLASS_COLOR[c]}"><td>${subSvg(c, 'rv-sub')}<span>${esc(TROOPS[c].short)}</span></td><td>${fmtNum(start[c])}</td><td>${fmtNum(end[c] ?? 0)}</td>${dmg ? `<td class="dm">${dmg[c] ? fmtNum(dmg[c]) : '–'}</td><td class="ls">${lost?.[c] ? fmtNum(lost[c]) : '–'}</td>` : `<td class="ls">${fmtNum(Math.max(0, start[c] - (end[c] ?? 0)))}</td><td></td>`}</tr>`).join('') || `<tr><td colspan="5" class="meta">${label}: none</td></tr>`;
  // Simulated battles (Sub-Level Push, Crucible) cost nothing: subs knocked out in the fight all return, so the row says so.
  const simRow = TROOP_CLASSES.filter((c) => (b.attackerStart[c] ?? 0) > 0).map((c) => `<tr style="--sc:${CLASS_COLOR[c]}"><td>${subSvg(c, 'rv-sub')}<span>${esc(TROOPS[c].short)}</span></td><td>${fmtNum(b.attackerStart[c])}</td><td class="dm">${fmtNum(Math.max(0, b.attackerStart[c] - (b.attackerEnd[c] ?? 0)))}</td><td>${fmtNum(b.attackerStart[c])}</td><td class="ls">0</td></tr>`).join('');
  const dmgN = squadSize(r.damaged), lostN = squadSize(r.lost);
  const watch = watchable(r) ? `<button class="kc-watch" data-act="watchbattle" data-v="${r.id}">▶ Full battle</button>` : '';
  const ledger = kcFolded('ledger');
  return `<div class="rv ${r.won ? 'win' : 'loss'}">
    ${reportCard(s, r)}
    <div class="rv-herald"><em>Battle Log</em><b>${r.won ? 'VICTORY' : 'DEFEAT'}</b><span>${linkCoords(r.title)}</span>${nameplateHtml(s, 'rv-plate')}<small>${ago(s, r.at)} · ${b.rounds.length} rounds${r.allies ? ` · ${r.allies} Covenant allies` : ''}</small></div>
    ${killCamHtml(r, watch)}
    ${debriefHtml(r)}
    ${hangarHtml(r)}
    ${timelineHtml(r)}
    <div class="rv-note">${r.noLosses ? 'Sub-Level battles are simulations: no troops are lost.' : dmgN || lostN ? `${dmgN ? `<b>${fmtNum(dmgN)}</b> wounded troops are at the Trench Medbay for repair. ` : ''}${lostN ? `<b>${fmtNum(lostN)}</b> lost (Medbay full or the line broke).` : ''} ${dmgN ? '<button class="btn sm" data-act="openmedbay">Open Medbay</button>' : ''}` : 'No troops wounded.'}</div>
    <section class="kc-sec${ledger ? ' shut' : ''}"><button class="kc-sech" data-act="kcfold" data-v="ledger" aria-expanded="${!ledger}"><b>Fleet Ledger</b><small>${fmtNum(b.attackerPower)} vs ${fmtNum(b.defenderPower)} power</small><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
      ${ledger ? '' : `<div class="rv-power"><span><small>Your fleet</small><b>${fmtNum(b.attackerPower)}</b></span><i>vs</i><span><small>Enemy</small><b>${fmtNum(b.defenderPower)}</b></span></div>
      <table class="rv-table"><thead>${r.noLosses ? '<tr><th>Your troops</th><th>Sent</th><th>Downed</th><th>Back</th><th>Lost</th></tr>' : '<tr><th>Your troops</th><th>Sent</th><th>Afloat</th><th>Damaged</th><th>Lost</th></tr>'}</thead><tbody>${r.noLosses ? simRow : fleetRow('Your troops', b.attackerStart, b.attackerEnd, r.damaged, r.lost)}</tbody></table>
      <table class="rv-table enemy"><thead><tr><th>Enemy</th><th>Start</th><th>Left</th><th>Lost</th><th></th></tr></thead><tbody>${fleetRow('Enemy', b.defenderStart, b.defenderEnd)}</tbody></table>`}</section>
    ${r.loot.length ? `<h3>Spoils</h3>${chips(r.loot)}` : ''}
    <button class="linkbtn mt" data-act="mail" data-v="battle">‹ All reports</button></div>`;
}
