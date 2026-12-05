/**
 * The Sunken Citadel on screen: its status / battle drawer (opened by tapping the Citadel on the Trench Map),
 * the card for a picked spot of seabed (coordinates, depth ring, dome teleport), the Battle Of The Abyss card
 * on the Events tab, and the Lord Abyss title on the commander's profile.
 */
import * as A from '../core/actions';
import {
  BATTLE_DURATION, BATTLE_NAME, BATTLE_PERIOD, CITADEL_NAME, LORD_SHARE, LORD_TITLE, MUSTER, RANK_REWARDS, STAGING_COST_GEMS, TELEPORT_COST_GEMS, TRIBUTE,
  citadelGate, citadelStatus, citadelTile, contender, stagingSpot, standings, teleportCheck, teleportCost, tributeReady,
} from '../core/citadel';
import { inCovenant } from '../core/covenant';
import { fmtClock, fmtNum, fmtTime } from '../core/format';
import { CENTER, GRID, R_CITADEL_CORE, ZONE_BLURB, ZONE_NAME, centerDist, fromCoord, inDeadZone, placeName, tilePos, toCoord, zoneAt } from '../core/mapgeo';
import { COVENANT_PERKS, REALM_PROD_PCT, youAreLordAbyss, yourCovenantReigns } from '../core/reign';
import { DAY, HOUR, type GameState } from '../core/state';
import { homeTile, travelSeconds } from '../core/world';
import { RESOURCES, RESOURCE_IDS } from '../data/resources';
import type { Grant } from '../monetization/catalog';
import { marchComposer, type ComposerUi } from './command';
import { artThumb } from './dome';
import { CRY, esc, sprite } from './html';
import { crownIcon } from './icons';

const until = (s: GameState, at: number) => `<b data-until="${at}">${fmtTime((at - s.now) / 1000)}</b>`;
const tagHtml = (c: { tag: string; color: string }) => `<b class="ct-tag" style="--oc:${c.color}">[${esc(c.tag)}]</b>`;
/** Distance in the same "metres" the map's badges use. */
const metres = (d: number) => `${fmtNum(Math.max(50, Math.round((d * 2) / 50) * 50))}m`;
const PHASE = { peace: 'Sealed', muster: 'Muster', battle: 'Battle live' } as const;

/** Buffs the reign grants, as rows: who has each one right now. */
function buffRows(s: GameState): string {
  const st = citadelStatus(s), r = st.reign, yours = yourCovenantReigns(s);
  const who = r ? (yours ? '<em class="on">Yours</em>' : `<em>${tagHtml({ tag: r.tag, color: contender(s, r.covenant).color })}</em>`) : '<em class="off">Unclaimed</em>';
  const t = citadelTile(s);
  const income = t ? RESOURCE_IDS.filter((k) => t.income[k]).map((k) => `+${fmtNum(t.income[k]!)}/h ${RESOURCES[k].short}`).join(' · ') : '';
  const holder = st.holder ? (st.holder.id === 'player' ? '<em class="on">Yours</em>' : `<em>${tagHtml(st.holder)}</em>`) : '<em class="off">Unclaimed</em>';
  return `<div class="ct-buff"><span class="grow"><b>Abyssal Tithe</b><small>+${REALM_PROD_PCT}% resource production for every commander in the trench while a ${LORD_TITLE} reigns</small></span>${r ? '<em class="on">Active</em>' : '<em class="off">No ruler</em>'}</div>
    <div class="ct-buff"><span class="grow"><b>Citadel Perks</b><small>The whole reigning Covenant: +${COVENANT_PERKS.attack}% fleet attack · +${COVENANT_PERKS.hp}% hull HP · +${COVENANT_PERKS.march}% march speed · +${COVENANT_PERKS.gather}% gathering</small></span>${who}</div>
    <div class="ct-buff"><span class="grow"><b>Citadel Vents</b><small>The Covenant holding the Citadel draws ${income}</small></span>${holder}</div>`;
}
const grantText = (gs: Grant[]) => gs.map((g) => (g.type === 'gems' ? `${g.amount} Crystals` : g.type === 'silverKeys' ? `${g.amount} Silver Key${g.amount === 1 ? '' : 's'}` : g.type === 'speedupMinutes' ? `${g.amount >= 120 ? `${g.amount / 60}h` : `${g.amount}m`} speedups`
  : g.type === 'resources' ? RESOURCE_IDS.filter((k) => g.bag[k]).map((k) => `${fmtNum(g.bag[k]!)} ${RESOURCES[k].short}`).join(', ') : '')).filter(Boolean).join(' · ');

/** Stage your dome on the Dead Zone: the teleport offer shown in the drawer. */
function stagingHtml(s: GameState): string {
  const hp = tilePos(homeTile(s.world)), hc = toCoord(hp.x, hp.y);
  if (inDeadZone(hp.x, hp.y)) return `<div class="ct-stage on"><span class="grow"><b>Your dome is staged on the Dead Zone</b><small>(${hc.X}, ${hc.Y}) · ${metres(centerDist(hp.x, hp.y))} from the gates. Your rallies reach the Citadel first.</small></span><button class="btn sm ghost" data-act="jumphome">View</button></div>`;
  const spot = stagingSpot(s), chk = spot ? teleportCheck(s, spot.X, spot.Y) : { ok: false, reason: 'The Dead Zone perimeter is full' };
  return `<div class="ct-stage"><span class="grow"><b>Stage on the Dead Zone</b><small>Teleport your dome to the flat seabed round the Citadel${spot ? ` at (${spot.X}, ${spot.Y})` : ''}: short marches for sieges and rallies. The inner core ring blocks teleports.</small>
      ${chk.ok ? '' : `<small class="ct-why">${esc(chk.reason ?? '')}</small>`}</span>
    <button class="btn sm" data-act="teleport" data-v="${spot ? `${spot.X},${spot.Y}` : ''}" ${chk.ok ? '' : 'disabled'}>Teleport · ${CRY}${STAGING_COST_GEMS}</button></div>`;
}

/** The status / battle drawer for The Sunken Citadel. */
export function citadelDrawer(s: GameState, ui: ComposerUi): string {
  const t = citadelTile(s); if (!t) return '';
  const st = citadelStatus(s), w = st.window, r = st.reign, c = s.citadel;
  const gate = citadelGate(s), yoursHolds = t.owner === 'player';
  const holder = st.holder ? `<b>${tagHtml(st.holder)} ${esc(st.holder.name)}</b><em>${st.holder.id === 'player' ? 'Your Covenant holds the gates' : `Led by ${esc(st.holder.leader)}`}</em>` : '<b class="none">Citadel Wardens</b><em>No Covenant holds it yet</em>';
  const lord = r ? `<b class="ct-lord">${crownIcon}${esc(r.lord)}</b><em>${tagHtml({ tag: r.tag, color: contender(s, r.covenant).color })} ${esc(r.name)}${r.you ? ' · that is you' : ''}</em>` : `<b class="none">The throne is empty</b><em>Win the ${BATTLE_NAME} to be crowned</em>`;
  const clock = st.phase === 'battle' ? `<small>${BATTLE_NAME} ends in</small>${until(s, w.endAt)}<em>Longest total occupation wins</em>`
    : `<small>Next ${BATTLE_NAME}</small>${until(s, w.startAt)}<em>${st.phase === 'muster' ? 'Muster: Covenants are staging now' : `Muster opens ${fmtTime((w.startAt - MUSTER - s.now) / 1000)} from now`}</em>`;

  let fight = '';
  if (st.phase === 'battle') {
    const rows = standings(s), top = Math.max(1, rows[0]?.held ?? 1);
    fight = `<h4 class="ct-h">Occupation standings <span>total time held</span></h4><div class="ct-rank">${rows.map((x, i) => `<div class="ct-row${x.c.id === 'player' ? ' you' : ''}${x.holding ? ' hold' : ''}" style="--oc:${x.c.color}">
        <i class="ct-n">${i + 1}</i><span class="grow"><b>${tagHtml(x.c)} ${esc(x.c.name)}</b><span class="ct-bar"><i style="width:${Math.round((x.held / top) * 100)}%"></i></span></span>
        <span class="ct-held">${fmtClock(x.held / 1000)}${x.holding ? '<em>Holding</em>' : ''}</span></div>`).join('')}</div>
      <div class="card mt ct-rally">${marchComposer(s, ui, { act: 'attacktile', target: t.id, reason: gate.ok ? undefined : gate.reason, charge: A.ASSAULT_CHARGE, travel: travelSeconds(s.world, t), label: yoursHolds ? '⚓ Reinforce the Garrison' : '⚔ Rally Assault' })}
        <p class="meta">${inCovenant(s) ? (yoursHolds ? 'Half of the fleet joins the garrison; rivals storm the gates about every 10 minutes.' : 'A Citadel assault is a Covenant rally: members sail with your fleet.') : `Only Covenants fight for the Citadel.`}</p>
        ${inCovenant(s) ? '' : '<button class="btn sm" data-act="tab" data-v="covenant">Join a Covenant</button>'}</div>`;
  } else {
    fight = `<p class="ct-sealed">The gates are sealed until the ${BATTLE_NAME}. ${st.phase === 'muster' ? 'Covenants are teleporting their domes onto the Dead Zone: stage yours now.' : 'When the Muster opens, Covenants teleport their domes onto the Dead Zone to stage.'}</p>`;
  }
  const last = c?.last ? `<p class="ct-last">Last battle: your Covenant placed <b>#${c.last.rank}</b> of ${c.last.of}, holding the Citadel for <b>${fmtClock(c.last.held / 1000)}</b>.</p>` : '';
  const tribute = yourCovenantReigns(s)
    ? `<div class="ct-buff trib"><span class="grow"><b>Daily Citadel Tribute</b><small>${grantText(TRIBUTE)}${youAreLordAbyss(s) ? ` · crown's share: ${grantText(LORD_SHARE)}` : ''}</small></span><button class="btn sm${tributeReady(s) ? ' glow' : ''}" data-act="tribute" ${tributeReady(s) ? '' : 'disabled'}>${tributeReady(s) ? 'Claim' : 'Claimed'}</button></div>`
    : `<div class="ct-buff"><span class="grow"><b>Daily Citadel Tribute</b><small>Every member of the reigning Covenant, daily: ${grantText(TRIBUTE)}. ${LORD_TITLE} also takes ${grantText(LORD_SHARE)}.</small></span><em class="off">Reign to claim</em></div>`;
  const hall = c?.history.length ? `<h4 class="ct-h">Hall of ${LORD_TITLE}</h4><ol class="ct-hall">${c.history.slice(0, 5).map((h) => `<li><i>${crownIcon}</i><b>${esc(h.lord)}</b><span>[${esc(h.tag)}] ${esc(h.name)}</span><em>Battle ${h.cycle + 1}</em></li>`).join('')}</ol>` : '';

  return `<div class="cit ph-${st.phase}">
    <div class="ct-hero" style="background-image:url(${sprite('citadel_banner.jpg')})"><span class="ct-phase">${PHASE[st.phase]}</span><h3>${CITADEL_NAME}</h3><small>(${GRID / 2}, ${GRID / 2}) · ${ZONE_NAME.core} · Dead Zone</small></div>
    <div class="ct-stat"><div><small>Controlling Covenant</small>${holder}</div><div><small>Reigning ${LORD_TITLE}</small>${lord}</div><div class="ct-clock">${clock}</div></div>
    ${fight}${last}
    ${stagingHtml(s)}
    <h4 class="ct-h">Reign buffs <span>until the next battle</span></h4><div class="ct-buffs">${buffRows(s)}${tribute}</div>
    <h4 class="ct-h">${BATTLE_NAME} <span>every ${Math.round(BATTLE_PERIOD / DAY)} days · ${Math.round(BATTLE_DURATION / HOUR)} hours</span></h4>
    <ol class="ct-rules"><li>Covenants rally on the Citadel. A winning rally occupies it and posts a garrison.</li><li>While a Covenant occupies it, its occupation clock runs. Rivals storm the gates to take it back.</li>
      <li>When the battle ends, the Covenant with the longest total occupation wins, and its leader is crowned <b>${LORD_TITLE}</b>.</li><li>Rewards by place: ${RANK_REWARDS.map((g, i) => `<b>#${i + 1}</b> ${grantText(g)}`).join(' · ')}.</li></ol>
    ${hall}</div>`;
}

/** A picked spot of open seabed: its coordinates and ring, and a dome teleport. */
export function spotCard(s: GameState, X: number, Y: number): string {
  const p = fromCoord(X, Y), place = placeName(p.x, p.y), zone = zoneAt(p.x, p.y), hp = tilePos(homeTile(s.world));
  const core = centerDist(p.x, p.y) < R_CITADEL_CORE, dead = !core && inDeadZone(p.x, p.y);
  const blurb = core ? `The Citadel's inner ring. Teleports are blocked here: land on the Dead Zone round it.` : dead ? `Flat, barren seabed round ${CITADEL_NAME}, kept clear so Covenants can stage sieges and rallies.` : ZONE_BLURB[zone];
  const chk = teleportCheck(s, X, Y), cost = teleportCost(X, Y);
  return `<div class="card spot-card z-${core ? 'lock' : dead ? 'dead' : zone}"><h3><i class="sc-ret" aria-hidden="true"></i>(${X}, ${Y}) <span>${esc(place)}</span></h3><p class="meta">${blurb}</p>
    <dl class="kv"><dt>Depth ring</dt><dd>${ZONE_NAME[zone]}</dd><dt>From your dome</dt><dd>${metres(Math.hypot(p.x - hp.x, p.y - hp.y))}</dd><dt>To the Citadel</dt><dd>${metres(Math.hypot(p.x - CENTER, p.y - CENTER))}</dd></dl>
    <button class="btn" data-act="teleport" data-v="${X},${Y}" ${chk.ok ? '' : 'disabled'}>Teleport Dome here · ${CRY}${fmtNum(cost)}</button>
    <p class="meta${chk.ok ? '' : ' ct-why'}">${chk.ok ? (dead ? `Staging jump: ${STAGING_COST_GEMS} Crystals on the Dead Zone (${fmtNum(TELEPORT_COST_GEMS)} elsewhere).` : 'Your dome and its monsters move with you; raiders lose track of it.') : esc(chk.reason ?? '')}</p></div>`;
}

/** The Battle Of The Abyss on the Events tab. */
export function battleCard(s: GameState): string {
  const st = citadelStatus(s), w = st.window, r = st.reign;
  const lead = st.phase === 'battle' ? standings(s)[0] : undefined;
  return `<div class="tile-card event ct-event${st.phase === 'battle' ? ' live' : ''}" style="background-image:linear-gradient(180deg, #07122be6, #07122bf7), url(${sprite('citadel_banner.jpg')})">
    <h4>${BATTLE_NAME} <span class="tag${st.phase === 'battle' ? ' live' : ''}">${st.phase === 'battle' ? 'LIVE' : st.phase === 'muster' ? 'MUSTER' : 'MONTHLY'}</span></h4>
    <div class="meta">Server-wide PvP. Covenants rally, attack and defend ${CITADEL_NAME} at (${GRID / 2}, ${GRID / 2}); the longest total occupation wins and its leader is crowned ${LORD_TITLE}.</div>
    <div class="meta">${st.phase === 'battle' ? `Ends in ${until(s, w.endAt)}${lead && lead.held > 0 ? ` · leading: <b>[${esc(lead.c.tag)}]</b> ${fmtClock(lead.held / 1000)}` : ''}` : `Starts in ${until(s, w.startAt)}${st.phase === 'muster' ? ' · Covenants are staging on the Dead Zone' : ''}`}</div>
    <div class="meta ct-ev-lord">${r ? `${crownIcon}<b>${LORD_TITLE}</b> ${esc(r.lord)} · [${esc(r.tag)}] ${esc(r.name)}` : `No ${LORD_TITLE} reigns yet`}</div>
    <button class="btn sm${st.phase === 'peace' ? ' ghost' : ' glow'}" data-act="gocitadel">${st.phase === 'battle' ? '⚔ To the Citadel' : 'View the Citadel'}</button></div>`;
}

/** The commander's title line: Lord Abyss, or sworn to the reigning one. Empty when your Covenant does not reign. */
export function lordTitleHtml(s: GameState): string {
  const r = s.citadel?.reign;
  if (!r || r.covenant !== 'player') return '';
  return youAreLordAbyss(s) ? `<span class="lord-title">${crownIcon}${LORD_TITLE}</span>` : `<span class="lord-title sworn">${crownIcon}Sworn to ${LORD_TITLE} ${esc(r.lord)}</span>`;
}

/** Commander profile card (top of Settings): name, title, Covenant, power, and the reign's perks when they apply. */
export function profileCard(s: GameState): string {
  const c = inCovenant(s) ? contender(s, 'player') : null, title = lordTitleHtml(s), hp = tilePos(homeTile(s.world)), hc = toCoord(hp.x, hp.y);
  return `<div class="prof${youAreLordAbyss(s) ? ' lord' : ''}"><span class="prof-ava" style="${artThumb('p_obelisk')}" aria-hidden="true">${youAreLordAbyss(s) ? `<i>${crownIcon}</i>` : ''}</span>
    <div class="grow"><b class="prof-name">${esc(s.commander)}</b>${title}
      <small>${c ? `${tagHtml(c)} ${esc(c.name)}` : 'No Covenant'} · Power ${fmtNum(A.totalPower(s))}</small><small>Dome at (${hc.X}, ${hc.Y}) · ${esc(placeName(hp.x, hp.y))}</small>
      ${yourCovenantReigns(s) ? `<small class="prof-perk">Citadel Perks: +${COVENANT_PERKS.attack}% attack · +${COVENANT_PERKS.hp}% hull · +${COVENANT_PERKS.march}% march · +${COVENANT_PERKS.gather}% gathering</small>` : ''}</div></div>`;
}

/** Shown on the Covenant screen while yours reigns. */
export function reignStrip(s: GameState): string {
  const r = s.citadel?.reign, w = citadelStatus(s).window;
  if (!r || r.covenant !== 'player') return '';
  return `<button class="cv-reign" data-act="gocitadel">${crownIcon}<span class="grow"><b>${r.you ? `You are ${LORD_TITLE}` : `${LORD_TITLE} ${esc(r.lord)} leads your Covenant`}</b><small>Citadel Perks and the daily tribute until the next ${BATTLE_NAME} · ${fmtTime((w.startAt - s.now) / 1000)}</small></span>${tributeReady(s) ? '<em>Tribute ready</em>' : ''}</button>`;
}
