/**
 * Incoming Fleet: the card a tap on a hostile submarine (or on its commander's dome) opens on the Trench Map.
 * The attacker, what they are striking, a live countdown to impact, where they sailed from and their fleet, with
 * Inspect Attacker (glide to their Home Dome), Defend (the Defense Response drawer) and, for a held Strata Pocket,
 * Recall Squad.
 */
import { fmtNum } from '../core/format';
import { TARGET_NAME, threats, type Threat } from '../core/sonar';
import type { GameState } from '../core/state';
import { TROOP_CLASSES, TROOPS, squadSize } from '../data/troops';
import { CLASS_COLOR, subSvg } from './art';
import { esc, sprite } from './html';

const who = (t: Threat) => `${t.tag ? `[${t.tag}] ` : ''}${t.name}`;

export function foeFleetModal(s: GameState, id: string): string {
  const t = threats(s).find((x) => x.id === id);
  if (!t) return '<h2>Contact lost</h2><p class="muted">That fleet is gone from the sonar: it struck, turned back, or bounced off a veil.</p>';
  const rally = t.kind === 'rally', target = t.target === 'pocket' ? t.label : TARGET_NAME[t.target];
  const fleet = t.fleet && squadSize(t.fleet) > 0 ? t.fleet : null;
  const subs = fleet ? squadSize(fleet) : t.troops ?? 0;
  const rows = fleet
    ? TROOP_CLASSES.filter((c) => fleet[c] > 0).map((c) => `<div class="ff-row" style="--sc:${CLASS_COLOR[c]}">${subSvg(c, 'ff-sub')}<span>${esc(TROOPS[c].short)}</span><b>${fmtNum(fleet[c])}</b></div>`).join('')
    : `<p class="ff-unk">${subs ? `${fmtNum(subs)} subs` : 'Fleet size unknown'} · classes hidden until it strikes</p>`;
  const holder = t.target === 'pocket' ? s.marches.find((m) => m.gather?.nodeId === t.ref && m.returnAt > s.now) : undefined;
  return `<div class="ff">
    <div class="ff-head${rally ? ' rally' : ''}">
      <img class="ff-dome" src="${sprite('map_dome_rival')}" alt="" draggable="false">
      <div class="ff-id"><small>${rally ? 'COVENANT RALLY' : 'INCOMING FLEET'}</small><h2>${esc(who(t))}</h2>
        <p>${t.power ? `Power ${fmtNum(t.power)} · ` : ''}${subs ? `${fmtNum(subs)} subs` : 'Hostile march'}</p></div>
    </div>
    <div class="ff-grid">
      <div><small>Target</small><b>Your ${esc(target)}</b></div>
      <div class="ff-eta"><small>Impact in</small><b data-until="${t.arriveAt}">--</b></div>
      <div><small>Sailed from</small><b>${t.from ? `X: ${t.from.X} Y: ${t.from.Y}` : 'Shipping lanes'}</b></div>
      <div><small>Heading to</small><b>${t.at ? `X: ${t.at.X} Y: ${t.at.Y}` : esc(target)}</b></div>
    </div>
    <h3 class="ff-h">Fleet composition</h3>
    <div class="ff-fleet">${rows}</div>
    <div class="ff-acts">
      ${t.from ? `<button class="btn ghost" data-act="foeinspect" data-v="${esc(t.id)}"><b>Inspect Attacker</b><small>Go to their Home Dome</small></button>` : ''}
      <button class="btn glow" data-act="foedefend" data-v="${esc(t.id)}"><b>Defend</b><small>${t.target === 'dome' ? 'Ghost Veil · Tether Support' : 'Tether Support'}</small></button>
      ${holder ? `<button class="btn" data-act="recall" data-v="${esc(holder.id)}"><b>Recall Squad</b><small>Sail your dredgers home</small></button>` : ''}
    </div>
  </div>`;
}
